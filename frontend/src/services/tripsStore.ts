// Saves, loads and shares trips without the operator being able to read them.
//
// - Private trips live in the signed-in user's own Google Drive appDataFolder
//   (driveSync.ts). There is no AppMyTrip database of trips.
// - A shared trip is encrypted in the browser (shareCrypto.ts); only the
//   ciphertext is stored (sharedTripsFirestore.ts) and the key travels in the
//   link's #fragment. Share links are read-only.
// - The share's id, key and owner token are kept in the trip's own Drive
//   record, so only the owner can re-publish or unpublish it, from any device.
import type { TripData } from "../api";
import { type AppDesign, DEFAULT_APP_DESIGN, normalizeAppDesign } from "./appDesign";
import { clearDraft } from "./draftStore";
import type { DriveRecord, DriveSync, DriveUser } from "./driveSync";
import { withoutMoney } from "./tripMoney";
import { ensureStartWeekday, normalizeTripForLoad } from "./normalizeTrip";
import {
  decryptJson,
  encryptJson,
  generateOwnerToken,
  generateShareKey,
  sha256Hex,
  toBase64Url,
} from "./shareCrypto";
import { driveClient } from "./driveClient";
import { firestoreSharedTrips, type SharedTripsBackend } from "./sharedTripsFirestore";
import { buildShareUrl } from "./shareLink";

const TRIPS = "trips";
const SHARE_ID_BYTES = 16;
/** Which account the work left on this device belongs to (see claimDeviceData). */
const DEVICE_OWNER_KEY = "appmytrip_device_owner_v1";
/** base64url of SHARE_ID_BYTES / 32-byte keys and tokens. */
const SHARE_ID_PATTERN = /^[A-Za-z0-9_-]{22}$/;
const SECRET_PATTERN = /^[A-Za-z0-9_-]{43}$/;
/** Tokens whose write to Firestore may have landed; capped so a long failure streak can't grow a record forever. */
const MAX_PENDING_TOKENS = 10;

export type CloudSession = DriveUser;

/**
 * Which point in the builder a trip was saved at — shown next to its name in
 * "My trips" so multiple saves of the same work-in-progress are distinguishable.
 * "final" means it was saved from the finished/shared app view.
 */
export type TripStage = "step1" | "step2" | "step3" | "step4" | "final";

export interface CloudTripSummary {
  id: string;
  name: string;
  modifiedTime: string;
  stage: TripStage | null;
}

export interface SharedTripMeta {
  expiresAt: string | null;
}

/** Secrets of a published share, stored only in the owner's Drive. */
interface ShareSecrets {
  id: string;
  key: string;
  ownerToken: string;
  /**
   * New tokens recorded before each Firestore update and dropped only once it
   * succeeded and the new token was promoted. Any of them may be the one the
   * stored hash belongs to, so none is ever discarded unconfirmed.
   */
  pendingTokens: string[];
  /** Token of the share's edit link, or null when it has none. Lives only here and in edit links. */
  editToken: string | null;
  /** Hash of the content the owner last published; null for shares made before it was kept. */
  contentHash: string | null;
  /** `iv` of that publish. Another one on the live share means an edit-link holder saved since. */
  publishedIv: string | null;
}

interface StoredTrip {
  id: string;
  title: string;
  stage: TripStage | null;
  updatedAt: string;
  trip: TripData;
  appDesign: AppDesign;
  share: ShareSecrets | null;
}

const TRIP_STAGES: readonly TripStage[] = ["step1", "step2", "step3", "step4", "final"];

const isObject = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

const isSecret = (value: unknown): value is string =>
  typeof value === "string" && SECRET_PATTERN.test(value);

function parseShare(value: unknown): ShareSecrets | null {
  if (!isObject(value)) return null;
  const { id, key, ownerToken, pendingTokens, editToken, contentHash, publishedIv } = value;
  if (
    typeof id !== "string" ||
    !SHARE_ID_PATTERN.test(id) ||
    !isSecret(key) ||
    !isSecret(ownerToken)
  ) {
    return null;
  }
  return {
    id,
    key,
    ownerToken,
    pendingTokens: Array.isArray(pendingTokens) ? pendingTokens.filter(isSecret) : [],
    editToken: isSecret(editToken) ? editToken : null,
    contentHash: typeof contentHash === "string" ? contentHash : null,
    publishedIv: typeof publishedIv === "string" ? publishedIv : null,
  };
}

/** Drive content is external input: anything malformed is dropped, never trusted. */
function parseStoredTrip(record: DriveRecord): StoredTrip | null {
  if (!isObject(record.trip) || !Array.isArray(record.trip.days)) return null;
  return {
    id: record.id,
    title: typeof record.title === "string" ? record.title : "",
    stage: TRIP_STAGES.includes(record.stage as TripStage) ? (record.stage as TripStage) : null,
    updatedAt: typeof record.updatedAt === "string" ? record.updatedAt : new Date(0).toISOString(),
    trip: normalizeTripForLoad(record.trip as unknown as TripData),
    appDesign: normalizeAppDesign(record.appDesign as Partial<AppDesign> | undefined),
    share: parseShare(record.share),
  };
}

function sameContent(stored: StoredTrip, trip: TripData, appDesign: AppDesign): boolean {
  return JSON.stringify([stored.trip, stored.appDesign]) === JSON.stringify([trip, appDesign]);
}

function toRecord(stored: StoredTrip): DriveRecord {
  return { ...stored };
}

export class TripNotFoundError extends Error {
  constructor() {
    super("Trip not found.");
    this.name = "TripNotFoundError";
  }
}

/**
 * The saved trip is not the one this tab last loaded or saved: it was changed
 * or deleted elsewhere, so saving over it would lose that change.
 */
export class TripConflictError extends Error {
  constructor(readonly reason: "changed" | "deleted") {
    super(`The saved trip was ${reason} elsewhere.`);
    this.name = "TripConflictError";
  }
}

export class SharedTripUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SharedTripUnavailableError";
  }
}

/** Someone changed the shared trip through its edit link; publishing would undo that. */
export class SharedTripEditedError extends Error {
  constructor(readonly link: string) {
    super("The shared trip was changed through its edit link.");
    this.name = "SharedTripEditedError";
  }
}

/** The payload a share link decrypts to. */
interface SharedPayload {
  trip: TripData;
  appDesign: AppDesign;
}

/** Normalized first, so a trip hashes the same before and after a trip through Drive. */
function hashContent(stored: StoredTrip): Promise<string> {
  const trip = withoutMoney(normalizeTripForLoad(stored.trip));
  return sha256Hex(JSON.stringify([trip, normalizeAppDesign(stored.appDesign)]));
}

function browserStorage(): Storage | null {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function createTripsStore({
  drive,
  shares,
  now = () => new Date(),
  newId = () => crypto.randomUUID(),
  onSignOut = clearDraft,
  storage = browserStorage(),
}: {
  drive: DriveSync;
  shares: SharedTripsBackend;
  now?: () => Date;
  newId?: () => string;
  /** Cross-account safety: work left on this device must not be shown to the next account. */
  onSignOut?: () => void;
  storage?: Pick<Storage, "getItem" | "setItem"> | null;
}) {
  /** The `updatedAt` of each trip as this tab last loaded or saved it. */
  const knownVersions = new Map<string, string>();

  /** Trips whose share link shows an older version than the one saved. */
  const outdatedShares = new Set<string>();
  const shareListeners = new Set<() => void>();

  function setShareOutdated(tripId: string, isOutdated: boolean): void {
    if (outdatedShares.has(tripId) === isOutdated) return;
    if (isOutdated) outdatedShares.add(tripId);
    else outdatedShares.delete(tripId);
    shareListeners.forEach((listener) => listener());
  }

  async function compareWithShare(stored: StoredTrip): Promise<void> {
    const published = stored.share?.contentHash ?? null;
    setShareOutdated(stored.id, published !== null && published !== (await hashContent(stored)));
  }

  // Every write reads the trip's record and writes it back whole. Run side by
  // side, an autosave could write back a record without the share secrets that
  // a publish had just added, leaving a live link nobody can turn off.
  let writes: Promise<unknown> = Promise.resolve();
  function oneAtATime<T>(task: () => Promise<T>): Promise<T> {
    const result = writes.then(task);
    writes = result.catch(() => undefined);
    return result;
  }

  async function loadStoredTrips(): Promise<StoredTrip[]> {
    const { items } = await drive.loadAll(TRIPS);
    return items.flatMap((record) => {
      const parsed = parseStoredTrip(record);
      return parsed ? [parsed] : [];
    });
  }

  async function loadStoredTrip(tripId: string): Promise<StoredTrip> {
    const found = (await loadStoredTrips()).find((t) => t.id === tripId);
    if (!found) throw new TripNotFoundError();
    return found;
  }

  async function publish(stored: StoredTrip, expiresAt: Date | null): Promise<ShareSecrets> {
    const existing = stored.share;
    const key = existing?.key ?? generateShareKey();
    const payload: SharedPayload = { trip: withoutMoney(stored.trip), appDesign: stored.appDesign };
    const encrypted = await encryptJson(payload, key);
    const published = { contentHash: await hashContent(stored), publishedIv: encrypted.iv };
    if (!existing) {
      const share: ShareSecrets = {
        id: toBase64Url(crypto.getRandomValues(new Uint8Array(SHARE_ID_BYTES))),
        key,
        ownerToken: generateOwnerToken(),
        pendingTokens: [],
        editToken: null,
        ...published,
      };
      // Secrets reach Drive before the share exists, so a published link is never orphaned.
      await drive.upsert(TRIPS, toRecord({ ...stored, share }));
      await shares.create(share.id, {
        ...encrypted,
        ownerTokenHash: await sha256Hex(share.ownerToken),
        editTokenHash: null,
        expiresAt,
        revoked: false,
      });
      setShareOutdated(stored.id, false);
      return share;
    }
    const share = await ownerUpdate(
      stored,
      existing,
      { ...encrypted, expiresAt, editToken: existing.editToken },
      published,
    );
    setShareOutdated(stored.id, false);
    return share;
  }

  /**
   * Every owner write to an existing share: rotates the owner token and sets
   * the content, expiry and edit link. The next token is recorded in Drive
   * first, next to every earlier unconfirmed one, so if the Firestore write or
   * the Drive write after it fails, the owner still holds whichever token the
   * stored hash belongs to.
   */
  async function ownerUpdate(
    stored: StoredTrip,
    share: ShareSecrets,
    data: { ciphertext: string; iv: string; expiresAt: Date | null; editToken: string | null },
    /** Set when the owner's own content is what goes live. */
    published?: Pick<ShareSecrets, "contentHash" | "publishedIv">,
  ): Promise<ShareSecrets> {
    const next = generateOwnerToken();
    const pendingTokens = [...share.pendingTokens, next].slice(-MAX_PENDING_TOKENS);
    await drive.upsert(TRIPS, toRecord({ ...stored, share: { ...share, pendingTokens } }));
    await updateWithAnyToken(share, next, {
      ciphertext: data.ciphertext,
      iv: data.iv,
      ownerTokenHash: await sha256Hex(next),
      editTokenHash: data.editToken ? await sha256Hex(data.editToken) : null,
      expiresAt: data.expiresAt,
      revoked: false,
    });
    const updated: ShareSecrets = {
      ...share,
      ...published,
      ownerToken: next,
      pendingTokens: [],
      editToken: data.editToken,
    };
    await drive.upsert(TRIPS, toRecord({ ...stored, share: updated }));
    return updated;
  }

  /** Sets or removes the edit link, keeping the share's current content and expiry. */
  async function setEditToken(tripId: string, editToken: string | null): Promise<ShareSecrets> {
    const stored = await loadStoredTrip(tripId);
    if (!stored.share) throw new Error("Share the trip before creating an edit link.");
    // Keep what is live now, which may include edits made through the link.
    const current = await shares.get(stored.share.id);
    if (!current) {
      throw new SharedTripUnavailableError("This shared trip link has expired or was removed.");
    }
    return ownerUpdate(stored, stored.share, {
      ciphertext: current.ciphertext,
      iv: current.iv,
      expiresAt: current.expiresAt,
      editToken,
    });
  }

  async function updateWithAnyToken(
    share: ShareSecrets,
    next: string,
    data: Omit<Parameters<SharedTripsBackend["update"]>[1], "proof">,
  ): Promise<void> {
    const candidates = [share.ownerToken, ...share.pendingTokens].filter((t) => t !== next);
    let lastError: unknown = null;
    for (const proof of candidates) {
      try {
        await shares.update(share.id, { ...data, proof });
        return;
      } catch (err) {
        lastError = err;
      }
    }
    // A share whose first publish never reached Firestore has no document yet;
    // creating it is allowed only while it does not exist, so this cannot
    // take over someone else's share.
    try {
      await shares.create(share.id, data);
    } catch {
      throw lastError ?? new Error("No owner token for this share.");
    }
  }

  /**
   * Revokes the share and gives it an expiry so the TTL policy deletes it. A
   * share that is already unreadable (removed by TTL, expired, or revoked)
   * counts as unpublished: otherwise an expired link would block deleting its
   * trip, and with it "Delete all my data".
   */
  async function unpublish(stored: StoredTrip): Promise<void> {
    if (!stored.share) return;
    const next = generateOwnerToken();
    try {
      await updateWithAnyToken(stored.share, next, {
        ciphertext: "",
        iv: "",
        ownerTokenHash: await sha256Hex(next),
        editTokenHash: null,
        expiresAt: now(),
        revoked: true,
      });
    } catch (err) {
      if ((await shares.get(stored.share.id)) !== null) throw err;
    }
  }

  return {
    isConfigured: () => drive.isCloudConfigured(),
    getCurrentSession: (): CloudSession | null => drive.currentUser(),
    onAuthChange: (callback: (user: CloudSession | null) => void) => drive.onAuthChange(callback),
    signInWithGoogle: (): Promise<CloudSession> => drive.signIn(),

    /**
     * Call when an account connects. Returns true when the work left on this
     * device (the builder draft) belonged to a different account: it has been
     * cleared, and the caller must reset its in-memory trip too, so account A's
     * trip is never saved into account B's Drive on a shared device.
     */
    claimDeviceData(uid: string): boolean {
      const previous = storage?.getItem(DEVICE_OWNER_KEY) ?? null;
      try {
        storage?.setItem(DEVICE_OWNER_KEY, uid);
      } catch {
        // Storage blocked: nothing persists on this device to leak anyway.
      }
      if (previous === null || previous === uid) return false;
      onSignOut();
      return true;
    },

    async signOutOfGoogle(): Promise<void> {
      await drive.signOut();
      onSignOut();
    },

    async listTrips(): Promise<CloudTripSummary[]> {
      return (await loadStoredTrips())
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .map((t) => ({
          id: t.id,
          name: t.title || "Untitled trip",
          modifiedTime: t.updatedAt,
          stage: t.stage,
        }));
    },

    /**
     * Creates a trip, or overwrites the one with `tripId`, keeping its share secrets.
     * Drive has no conditional write, so a change landing between the check and
     * the upload can still be missed; the window is one request wide.
     *
     * Throws:
     *   TripConflictError: the saved trip is not the version this tab last loaded or saved.
     */
    async saveTrip(
      trip: TripData,
      options?: { appDesign?: AppDesign; tripId?: string; stage?: TripStage },
    ): Promise<string> {
      const uid = drive.currentUser()?.uid;
      return oneAtATime(async () => {
        const id = options?.tripId ?? newId();
        const tripToSave = ensureStartWeekday(trip);
        const appDesign = options?.appDesign ?? DEFAULT_APP_DESIGN;
        const existing = options?.tripId
          ? (await loadStoredTrips()).find((t) => t.id === id)
          : undefined;
        // The save may have waited its turn while another account signed in.
        if (drive.currentUser()?.uid !== uid) throw new Error("The account changed before saving.");
        if (options?.tripId && !existing) throw new TripConflictError("deleted");
        if (
          existing &&
          existing.updatedAt !== knownVersions.get(id) &&
          !sameContent(existing, tripToSave, appDesign)
        ) {
          throw new TripConflictError("changed");
        }
        const updatedAt = now().toISOString();
        const saved: StoredTrip = {
          id,
          title: tripToSave.title,
          stage: options?.stage ?? existing?.stage ?? null,
          updatedAt,
          trip: tripToSave,
          appDesign,
          share: existing?.share ?? null,
        };
        await drive.upsert(TRIPS, toRecord(saved));
        knownVersions.set(id, updatedAt);
        await compareWithShare(saved);
        return id;
      });
    },

    async loadTrip(tripId: string): Promise<{ trip: TripData; appDesign: AppDesign }> {
      const stored = await loadStoredTrip(tripId);
      knownVersions.set(tripId, stored.updatedAt);
      await compareWithShare(stored);
      return { trip: stored.trip, appDesign: stored.appDesign };
    },

    /** The version this tab last loaded or saved, for keeping next to a local draft. */
    knownVersion: (tripId: string): string | null => knownVersions.get(tripId) ?? null,

    /** Continues from a local draft that was based on `version` of the saved trip. */
    resumeFromVersion(tripId: string, version: string): void {
      knownVersions.set(tripId, version);
    },

    /** Unpublishes the trip's share link first, so deleting never leaves a live link behind. */
    deleteTrip: (tripId: string): Promise<void> =>
      oneAtATime(async () => {
        const stored = (await loadStoredTrips()).find((t) => t.id === tripId);
        if (stored) await unpublish(stored);
        await drive.remove(TRIPS, tripId);
        knownVersions.delete(tripId);
        setShareOutdated(tripId, false);
      }),

    /**
     * Encrypts the saved trip, publishes the ciphertext and returns its link.
     * Re-sharing keeps the same link (same id and key) with fresh content and
     * expiry. `expiresInDays` omitted or 0 means no expiry.
     */
    async shareTrip(
      tripId: string,
      trip: TripData,
      appDesign?: AppDesign,
      expiresInDays?: number,
    ): Promise<string> {
      if (!shares.isConfigured()) throw new Error("Trip sharing is not configured.");
      return oneAtATime(async () => {
        const stored = await loadStoredTrip(tripId);
        const current: StoredTrip = {
          ...stored,
          trip: ensureStartWeekday(trip),
          appDesign: appDesign ?? stored.appDesign,
        };
        const expiresAt = expiresInDays
          ? new Date(now().getTime() + expiresInDays * 86_400_000)
          : null;
        const share = await publish(current, expiresAt);
        return buildShareUrl(share.id, share.key);
      });
    },

    /** True when the trip saved or loaded here has moved on from what its share link shows. */
    isShareOutdated: (tripId: string): boolean => outdatedShares.has(tripId),

    subscribeToShares(listener: () => void): () => void {
      shareListeners.add(listener);
      return () => shareListeners.delete(listener);
    },

    /**
     * Publishes the saved trip to its existing link, keeping the link's expiry.
     *
     * Throws:
     *   SharedTripEditedError: an edit-link holder changed the shared trip since,
     *     and `replaceEdits` is not set.
     *   SharedTripUnavailableError: the link expired or was removed.
     */
    updateShare: (tripId: string, options?: { replaceEdits: boolean }): Promise<void> =>
      oneAtATime(async () => {
        const stored = await loadStoredTrip(tripId);
        const live = stored.share && (await shares.get(stored.share.id));
        if (!stored.share || !live) {
          throw new SharedTripUnavailableError("This shared trip link has expired or was removed.");
        }
        if (live.iv !== stored.share.publishedIv && !options?.replaceEdits) {
          throw new SharedTripEditedError(buildShareUrl(stored.share.id, stored.share.key));
        }
        await publish(stored, live.expiresAt);
      }),

    /** The trip's current share link, or null if it was never published. */
    async shareLinkFor(tripId: string): Promise<string | null> {
      const stored = await loadStoredTrip(tripId);
      return stored.share ? buildShareUrl(stored.share.id, stored.share.key) : null;
    },

    /** The trip's edit link, or null if it has none. */
    async editLinkFor(tripId: string): Promise<string | null> {
      const { share } = await loadStoredTrip(tripId);
      return share?.editToken ? buildShareUrl(share.id, share.key, share.editToken) : null;
    },

    /**
     * Creates the trip's edit link (or returns the existing one). Anyone who
     * holds it can change the shared trip; the view link stays read-only.
     */
    createEditLink: (tripId: string): Promise<string> =>
      oneAtATime(async () => {
        const { share: existing } = await loadStoredTrip(tripId);
        if (existing?.editToken) {
          return buildShareUrl(existing.id, existing.key, existing.editToken);
        }
        const share = await setEditToken(tripId, generateOwnerToken());
        return buildShareUrl(share.id, share.key, share.editToken ?? undefined);
      }),

    /** Turns the edit link off: every copy of it stops being able to save. */
    disableEditLink: (tripId: string): Promise<void> =>
      oneAtATime(async () => {
        const { share } = await loadStoredTrip(tripId);
        if (!share?.editToken) return;
        await setEditToken(tripId, null);
      }),

    /** Saves a trip through an edit link. No sign-in: the link's key and edit token are the access. */
    async saveSharedEdit(
      shareId: string,
      key: string,
      editToken: string,
      trip: TripData,
      appDesign: AppDesign,
    ): Promise<void> {
      if (!SHARE_ID_PATTERN.test(shareId) || !isSecret(key) || !isSecret(editToken)) {
        throw new SharedTripUnavailableError("This edit link is not valid.");
      }
      const payload: SharedPayload = { trip: withoutMoney(ensureStartWeekday(trip)), appDesign };
      const encrypted = await encryptJson(payload, key);
      const nonce = toBase64Url(crypto.getRandomValues(new Uint8Array(SHARE_ID_BYTES)));
      await shares.saveEdit(shareId, { ...encrypted, editToken, nonce });
    },

    unpublishTrip: (tripId: string): Promise<void> =>
      oneAtATime(async () => {
        const stored = await loadStoredTrip(tripId);
        await unpublish(stored);
        await drive.upsert(TRIPS, toRecord({ ...stored, share: null }));
        setShareOutdated(tripId, false);
      }),

    /** Unpublishes every share, then deletes all Drive data and revokes access. */
    deleteAllMyData: (): Promise<void> =>
      oneAtATime(async () => {
        for (const stored of await loadStoredTrips()) await unpublish(stored);
        await drive.deleteAllSyncedData();
        knownVersions.clear();
        onSignOut();
      }),

    /** Opens a share link. No sign-in: the key from the link's #fragment decrypts it. */
    async loadSharedTrip(
      shareId: string,
      key: string,
    ): Promise<{ trip: TripData; appDesign: AppDesign; meta: SharedTripMeta }> {
      if (!SHARE_ID_PATTERN.test(shareId)) {
        throw new SharedTripUnavailableError("This shared trip link is not valid.");
      }
      const doc = await shares.get(shareId);
      if (!doc) {
        throw new SharedTripUnavailableError("This shared trip link has expired or was removed.");
      }
      const payload = await decryptJson(doc, key);
      if (!isObject(payload) || !isObject(payload.trip) || !Array.isArray(payload.trip.days)) {
        throw new SharedTripUnavailableError("This shared trip could not be read.");
      }
      return {
        trip: normalizeTripForLoad(payload.trip as unknown as TripData),
        appDesign: normalizeAppDesign(payload.appDesign as Partial<AppDesign> | undefined),
        meta: { expiresAt: doc.expiresAt ? doc.expiresAt.toISOString() : null },
      };
    },
  };
}

const store = createTripsStore({ drive: driveClient, shares: firestoreSharedTrips });

export const {
  isConfigured,
  getCurrentSession,
  onAuthChange,
  signInWithGoogle,
  signOutOfGoogle,
  claimDeviceData,
  listTrips,
  saveTrip,
  loadTrip,
  knownVersion,
  resumeFromVersion,
  deleteTrip,
  shareTrip,
  isShareOutdated,
  subscribeToShares,
  updateShare,
  shareLinkFor,
  editLinkFor,
  createEditLink,
  disableEditLink,
  saveSharedEdit,
  unpublishTrip,
  deleteAllMyData,
  loadSharedTrip,
} = store;

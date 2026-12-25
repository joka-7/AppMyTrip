import { useState, useSyncExternalStore } from "react";
import { Link2 } from "lucide-react";
import { useBackToClose } from "../hooks/useBackToClose";
import { useI18n } from "../i18n/useI18n";
import {
  isShareOutdated,
  SharedTripEditedError,
  subscribeToShares,
  updateShare,
} from "../services/tripsStore";
import ChoiceDialog from "./ChoiceDialog";

/** Offers to bring a trip's share link up to date once the saved trip has moved on from it. */
export default function ShareUpdateNotice({ tripId }: { tripId: string }) {
  const { t } = useI18n();
  const isOutdated = useSyncExternalStore(subscribeToShares, () => isShareOutdated(tripId));
  const [status, setStatus] = useState<"idle" | "updating" | "failed">("idle");
  const [editedLink, setEditedLink] = useState<string | null>(null);
  const closeQuestion = () => setEditedLink(null);
  useBackToClose(editedLink !== null, closeQuestion);

  const update = async (options?: { replaceEdits: boolean }) => {
    setStatus("updating");
    try {
      await updateShare(tripId, options);
      closeQuestion();
      setStatus("idle");
    } catch (err) {
      if (err instanceof SharedTripEditedError) {
        setEditedLink(err.link);
        setStatus("idle");
        return;
      }
      console.error(err);
      setStatus("failed");
    }
  };

  if (!isOutdated) return null;

  return (
    <div className="flex items-center gap-1.5 text-xs text-ink-muted">
      <Link2 size={14} aria-hidden className="shrink-0" />
      <span role="status">
        {status === "failed" ? t("shareUpdate.failed") : t("shareUpdate.outdated")}
      </span>
      <button
        type="button"
        onClick={() => void update()}
        disabled={status === "updating"}
        className="min-h-8 px-2 font-medium text-primary underline hover:text-primary-dark disabled:opacity-60"
      >
        {status === "updating" ? t("shareUpdate.updating") : t("shareUpdate.update")}
      </button>
      {editedLink && (
        <ChoiceDialog
          title={t("shareUpdate.editedTitle")}
          message={t("shareUpdate.editedMessage")}
          error={status === "failed" ? t("shareUpdate.failed") : null}
          isBusy={status === "updating"}
          onCancel={closeQuestion}
          choices={[
            {
              label: t("shareUpdate.openShared"),
              onChoose: () => window.open(editedLink, "_blank", "noopener"),
              isPrimary: true,
            },
            {
              label: t("shareUpdate.replace"),
              onChoose: () => void update({ replaceEdits: true }),
            },
            { label: t("common.cancel"), onChoose: closeQuestion },
          ]}
        />
      )}
    </div>
  );
}

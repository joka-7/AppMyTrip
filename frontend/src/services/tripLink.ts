// A link another app opens the builder with, `…/#trip=1&text=…`, carrying a
// message about a trip. The text sits in the #fragment, which browsers never
// send to a server. It only fills the text box of step 1: nothing is analysed,
// saved or replaced until the user asks for it.

/** Hebrew takes six characters a letter in a URL; this is room for a long message. */
const MAX_HASH_LENGTH = 40_000;
export const MAX_LINKED_TEXT_LENGTH = 8_000;

/** Control characters other than line breaks and tabs, and invisible ones that reorder text. */
const UNSAFE_CHARS =
  // eslint-disable-next-line no-control-regex -- finding control characters is the point
  /[\u0000-\u0008\u000B-\u001F\u007F\u200B\u202A-\u202E\u2060\u2066-\u2069\uFEFF]/g;

/** The text of a valid version-1 trip link, or null for anything else. */
export function parseTripLink(hash: string): string | null {
  if (!hash.startsWith("#") || hash.length > MAX_HASH_LENGTH) return null;
  const params = new URLSearchParams(hash.slice(1));
  if (params.get("trip") !== "1") return null;
  const text = (params.get("text") ?? "")
    .replace(/\r\n?/g, "\n")
    .replace(UNSAFE_CHARS, "")
    .trim()
    .slice(0, MAX_LINKED_TEXT_LENGTH);
  return text || null;
}

import { AlertTriangle, Check, CloudOff, Loader2 } from "lucide-react";
import { useI18n } from "../i18n/useI18n";
import type { SaveStatus } from "../hooks/useTripSaving";

/** Says whether the trip on screen is in the user's Drive, with the way out when it is not. */
export default function SaveStatusBadge({
  status,
  onRetry,
  onResolveConflict,
}: {
  status: SaveStatus | null;
  onRetry: () => void;
  onResolveConflict: () => void;
}) {
  const { t } = useI18n();
  if (!status) return null;

  const isProblem = status === "signedOut" || status === "failed" || status === "conflict";
  const Icon = isProblem
    ? AlertTriangle
    : status === "saved"
      ? Check
      : status === "local"
        ? CloudOff
        : Loader2;
  const action =
    status === "failed"
      ? { label: t("notice.retry"), run: onRetry }
      : status === "conflict"
        ? { label: t("saving.resolve"), run: onResolveConflict }
        : null;

  return (
    <div
      className={`flex items-center gap-1.5 text-xs ${isProblem ? "text-amber-800" : "text-ink-muted"}`}
    >
      <Icon
        size={14}
        aria-hidden
        className={`shrink-0 ${status === "saving" ? "animate-spin" : ""}`}
      />
      <span role="status">{t(`saving.${status}`)}</span>
      {action && (
        <button
          type="button"
          onClick={action.run}
          className="min-h-8 px-2 font-medium underline hover:text-amber-900"
        >
          {action.label}
        </button>
      )}
    </div>
  );
}

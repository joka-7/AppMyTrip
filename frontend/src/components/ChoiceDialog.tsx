import { useEffect, useId, useRef, type KeyboardEvent } from "react";

export interface DialogChoice {
  label: string;
  onChoose: () => void;
  isPrimary?: boolean;
}

/**
 * Modal question above everything else on screen. Mount it to open it. Focus
 * moves in and stays until it closes; Escape counts as `onCancel`. The parent
 * wires the back button with `useBackToClose`.
 */
export default function ChoiceDialog({
  title,
  message,
  error,
  choices,
  onCancel,
  isBusy = false,
}: {
  title: string;
  message: string;
  error?: string | null;
  choices: readonly DialogChoice[];
  onCancel: () => void;
  isBusy?: boolean;
}) {
  const titleId = useId();
  const messageId = useId();
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    panelRef.current?.focus();
    return () => previouslyFocused?.focus();
  }, []);

  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      event.stopPropagation();
      onCancel();
      return;
    }
    if (event.key !== "Tab") return;
    const buttons = [...(panelRef.current?.querySelectorAll("button") ?? [])];
    const first = buttons[0];
    const last = buttons[buttons.length - 1];
    const active = document.activeElement;
    if (event.shiftKey && (active === first || active === panelRef.current)) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first?.focus();
    }
  };

  return (
    <div className="no-print fixed inset-0 z-[60] bg-black/50 flex items-center justify-center p-4">
      <div
        ref={panelRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={messageId}
        tabIndex={-1}
        onKeyDown={handleKeyDown}
        className="w-full max-w-sm bg-white rounded-2xl shadow-2xl p-5 flex flex-col gap-3 text-start focus:outline-none"
      >
        <h2 id={titleId} className="text-lg font-bold text-ink">
          {title}
        </h2>
        <p id={messageId} className="text-sm text-ink-muted">
          {message}
        </p>
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}
        <div className="flex flex-col gap-2 mt-1">
          {choices.map((choice) => (
            <button
              key={choice.label}
              type="button"
              onClick={choice.onChoose}
              disabled={isBusy}
              className={`min-h-11 px-4 py-2 rounded-lg text-sm font-medium disabled:opacity-60 ${
                choice.isPrimary
                  ? "bg-primary hover:bg-primary-dark text-white"
                  : "bg-surface-container hover:bg-surface-container-high text-ink"
              }`}
            >
              {choice.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

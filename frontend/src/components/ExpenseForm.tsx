import { useState } from "react";
import type { Expense, ExpenseCategory, Traveler } from "../api";
import { useI18n } from "../i18n/useI18n";
import { newActivityId } from "../services/id";
import { EXPENSE_CATEGORIES, EXPENSE_CATEGORY_LABEL_KEYS } from "../services/tripMoney";

const FIELD = "w-full min-w-0 border border-outline/40 rounded-lg p-2 text-sm bg-white";
const LABEL = "flex flex-col gap-1 text-xs text-ink-muted min-w-0";

export type ExpenseDefaults = Pick<Expense, "currency" | "category" | "dayNum" | "paidBy">;

/** Adds an expense, or edits `expense`. Only the amount is required. */
export default function ExpenseForm({
  expense,
  defaults,
  currencies,
  dayNums,
  travelers,
  onSave,
  onCancel,
}: {
  expense?: Expense;
  defaults: ExpenseDefaults;
  currencies: readonly string[];
  dayNums: readonly number[];
  travelers: readonly Traveler[];
  onSave: (expense: Expense) => void;
  onCancel: () => void;
}) {
  const { t } = useI18n();
  const [draft, setDraft] = useState(() => ({
    ...defaults,
    title: "",
    sharedBy: [] as string[],
    ...expense,
    amount: expense ? String(expense.amount) : "",
  }));
  const amount = Number(draft.amount);
  const isValid = draft.amount.trim() !== "" && Number.isFinite(amount) && amount > 0;
  const sharers =
    draft.sharedBy.length > 0 ? draft.sharedBy : travelers.map((traveler) => traveler.id);

  const toggleSharer = (id: string) => {
    const next = sharers.includes(id) ? sharers.filter((s) => s !== id) : [...sharers, id];
    // Someone has to share it; everyone is stored as "no one in particular".
    if (next.length === 0) return;
    setDraft((d) => ({ ...d, sharedBy: next.length === travelers.length ? [] : next }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValid) return;
    onSave({
      id: expense?.id ?? newActivityId(),
      title: draft.title.trim(),
      amount,
      currency: draft.currency,
      category: draft.category,
      dayNum: draft.dayNum,
      paidBy: draft.paidBy,
      sharedBy: draft.sharedBy,
    });
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-col gap-3 bg-white p-4 rounded-xl shadow-card border border-outline/20"
    >
      <div className="flex gap-2">
        <label className={`${LABEL} flex-1`}>
          {t("money.amount")}
          <input
            type="number"
            inputMode="decimal"
            min="0"
            step="any"
            autoFocus
            value={draft.amount}
            onChange={(e) => setDraft((d) => ({ ...d, amount: e.target.value }))}
            className={`${FIELD} text-lg font-bold`}
          />
        </label>
        <label className={`${LABEL} w-24`}>
          {t("money.currency")}
          <select
            value={draft.currency}
            onChange={(e) => setDraft((d) => ({ ...d, currency: e.target.value }))}
            className={`${FIELD} text-lg`}
          >
            {currencies.map((currency) => (
              <option key={currency} value={currency}>
                {currency}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className={LABEL}>
        {t("money.title")}
        <input
          type="text"
          value={draft.title}
          onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))}
          placeholder={t("money.titlePlaceholder")}
          className={FIELD}
        />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className={LABEL}>
          {t("money.category")}
          <select
            value={draft.category}
            onChange={(e) =>
              setDraft((d) => ({ ...d, category: e.target.value as ExpenseCategory }))
            }
            className={FIELD}
          >
            {EXPENSE_CATEGORIES.map((category) => (
              <option key={category} value={category}>
                {t(EXPENSE_CATEGORY_LABEL_KEYS[category])}
              </option>
            ))}
          </select>
        </label>
        <label className={LABEL}>
          {t("money.day")}
          <select
            value={draft.dayNum ?? ""}
            onChange={(e) =>
              setDraft((d) => ({ ...d, dayNum: e.target.value ? Number(e.target.value) : null }))
            }
            className={FIELD}
          >
            <option value="">{t("money.noDay")}</option>
            {dayNums.map((num) => (
              <option key={num} value={num}>
                {t("appFrame.day", { num })}
              </option>
            ))}
          </select>
        </label>
      </div>
      {travelers.length > 1 && (
        <>
          <label className={LABEL}>
            {t("money.paidBy")}
            <select
              value={draft.paidBy ?? ""}
              onChange={(e) => setDraft((d) => ({ ...d, paidBy: e.target.value || null }))}
              className={FIELD}
            >
              <option value="">{t("money.noPayer")}</option>
              {travelers.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <fieldset className="flex flex-wrap gap-x-4 gap-y-2 text-sm text-ink">
            <legend className="text-xs text-ink-muted mb-1">{t("money.sharedBy")}</legend>
            {travelers.map(({ id, name }) => (
              <label key={id} className="flex items-center gap-1.5 py-1">
                <input
                  type="checkbox"
                  checked={sharers.includes(id)}
                  onChange={() => toggleSharer(id)}
                  className="w-4 h-4"
                />
                {name}
              </label>
            ))}
          </fieldset>
        </>
      )}
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={!isValid}
          className="flex-1 bg-primary hover:bg-primary-dark disabled:opacity-50 text-white text-sm font-medium py-2.5 rounded-lg"
        >
          {t("common.save")}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="bg-surface-container hover:bg-surface-container-high text-ink-muted text-sm px-4 py-2.5 rounded-lg"
        >
          {t("common.cancel")}
        </button>
      </div>
    </form>
  );
}

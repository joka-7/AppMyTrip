import { useState } from "react";
import { ArrowRight, Pencil, Plus, Trash2 } from "lucide-react";
import type { Expense, TripData, TripMoney } from "../api";
import { useI18n } from "../i18n/useI18n";
import { CURRENCIES } from "../services/appDesign";
import { currentTripDayNum } from "../services/icsExport";
import {
  EMPTY_MONEY,
  EXPENSE_CATEGORY_LABEL_KEYS,
  amountInTripCurrency,
  currenciesWithoutRate,
  formatMoney,
  settleUp,
  spendingTotals,
} from "../services/tripMoney";
import ExpenseForm from "./ExpenseForm";
import { PositiveNumberInput, RatesEditor, TravelersEditor } from "./MoneySettings";

export interface MoneyActions {
  onUpdate: (update: (money: TripMoney) => TripMoney) => void;
  /** Separate from `onUpdate` so it can be undone. */
  onDeleteExpense: (expenseId: string) => void;
}

const CARD = "bg-white p-4 rounded-xl shadow-card border border-outline/20";

/** Actual spending: quick entry, budget, what each category cost, and who owes whom. */
export default function MoneyPanel({
  tripData,
  currency,
  actions,
}: {
  tripData: TripData;
  currency: string;
  actions: MoneyActions;
}) {
  const { t, lang, dir } = useI18n();
  /** "new", an expense's id, or null when no form is open. */
  const [openForm, setOpenForm] = useState<string | null>(null);

  const money = tripData.money ?? EMPTY_MONEY;
  const { expenses, travelers, budget } = money;
  const format = (value: number, inCurrency = currency) => formatMoney(value, inCurrency, lang);
  const planned = tripData.days
    .flatMap((day) => day.activities)
    .reduce((sum, act) => sum + (act.price ?? 0), 0);
  const { total, byCategory } = spendingTotals(money, currency);
  const uncounted = currenciesWithoutRate(money, currency);
  const transfers = settleUp(money, currency);
  const foreignCurrencies = [...new Set(expenses.map((e) => e.currency))].filter(
    (used) => used !== currency,
  );
  const currencies = [...new Set([currency, ...CURRENCIES, ...foreignCurrencies])];
  const left = budget === null ? null : budget - total;
  const nameOf = (id: string | null) => travelers.find((traveler) => traveler.id === id)?.name;

  const lastExpense = expenses[expenses.length - 1];
  const formProps = {
    defaults: {
      currency: lastExpense?.currency ?? currency,
      category: "food" as const,
      dayNum: currentTripDayNum(tripData, new Date()),
      paidBy: lastExpense?.paidBy ?? null,
    },
    currencies,
    dayNums: tripData.days.map((day) => day.dayNum),
    travelers,
    onSave: (saved: Expense) => {
      actions.onUpdate((current) => ({
        ...current,
        expenses: current.expenses.some((e) => e.id === saved.id)
          ? current.expenses.map((e) => (e.id === saved.id ? saved : e))
          : [...current.expenses, saved],
      }));
      setOpenForm(null);
    },
    onCancel: () => setOpenForm(null),
  };

  const describe = (expense: Expense) =>
    [
      expense.title && t(EXPENSE_CATEGORY_LABEL_KEYS[expense.category]),
      expense.dayNum !== null && t("appFrame.day", { num: expense.dayNum }),
      nameOf(expense.paidBy) && t("money.paidByName", { name: nameOf(expense.paidBy)! }),
    ]
      .filter(Boolean)
      .join(" · ");

  return (
    <div className="space-y-4">
      {openForm === "new" ? (
        <ExpenseForm {...formProps} />
      ) : (
        <button
          type="button"
          onClick={() => setOpenForm("new")}
          className="w-full flex items-center justify-center gap-2 bg-primary hover:bg-primary-dark text-white font-semibold py-3 rounded-xl shadow-card"
        >
          <Plus size={18} />
          {t("money.addExpense")}
        </button>
      )}

      <section className={CARD}>
        <dl className="grid grid-cols-3 gap-2 text-center">
          <div>
            <dt className="text-xs text-ink-muted">{t("money.spent")}</dt>
            <dd className="font-bold text-ink">{format(total)}</dd>
          </div>
          <div>
            <dt className="text-xs text-ink-muted">{t("money.planned")}</dt>
            <dd className="font-bold text-ink">{format(planned)}</dd>
          </div>
          <div>
            <dt className="text-xs text-ink-muted">
              {left !== null && left < 0 ? t("money.over") : t("money.left")}
            </dt>
            <dd className={`font-bold ${left !== null && left < 0 ? "text-red-700" : "text-ink"}`}>
              {left === null ? "—" : format(Math.abs(left))}
            </dd>
          </div>
        </dl>
        {budget !== null && (
          <div className="h-2 mt-3 rounded-full bg-surface-container overflow-hidden" aria-hidden>
            <div
              className={`h-full ${total > budget ? "bg-red-600" : "bg-emerald-500"}`}
              style={{ width: `${Math.min(100, (total / budget) * 100)}%` }}
            />
          </div>
        )}
        <label className="flex items-center gap-2 mt-3 text-sm text-ink-muted">
          {t("money.budget")}
          <PositiveNumberInput
            value={budget}
            onChange={(value) => actions.onUpdate((current) => ({ ...current, budget: value }))}
            className="w-32 border border-outline/40 rounded-lg p-2 text-sm text-ink"
          />
          {currency}
        </label>
        {uncounted.length > 0 && (
          <p role="status" className="mt-3 text-xs text-amber-800 bg-amber-50 rounded-lg p-2">
            {t("money.uncounted", { currencies: uncounted.join(", ") })}
          </p>
        )}
      </section>

      {foreignCurrencies.length > 0 && (
        <RatesEditor
          money={money}
          currency={currency}
          foreignCurrencies={foreignCurrencies}
          onUpdate={actions.onUpdate}
        />
      )}

      {byCategory.length > 0 && (
        <section className={CARD}>
          <h4 className="font-bold text-ink text-sm mb-3">{t("price.byCategory")}</h4>
          <ul className="space-y-2">
            {byCategory.map(({ category, total: spent }) => (
              <li key={category} className="text-sm">
                <div className="flex justify-between gap-2">
                  <span className="text-ink-muted">{t(EXPENSE_CATEGORY_LABEL_KEYS[category])}</span>
                  <span className="font-semibold text-ink">{format(spent)}</span>
                </div>
                <div className="h-1.5 mt-1 rounded-full bg-surface-container" aria-hidden>
                  <div
                    className="h-full rounded-full bg-primary"
                    style={{ width: `${(spent / total) * 100}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {expenses.length > 0 && (
        <section className={CARD}>
          <h4 className="font-bold text-ink text-sm mb-1">{t("money.expenses")}</h4>
          <ul className="divide-y divide-outline/20">
            {[...expenses].reverse().map((expense) => {
              const name = expense.title || t(EXPENSE_CATEGORY_LABEL_KEYS[expense.category]);
              const converted = amountInTripCurrency(expense, money, currency);
              if (openForm === expense.id) {
                return (
                  <li key={expense.id} className="py-2">
                    <ExpenseForm {...formProps} expense={expense} />
                  </li>
                );
              }
              return (
                <li key={expense.id} className="flex items-center gap-1 py-2">
                  <div className="flex-1 min-w-0">
                    <div className="text-sm text-ink truncate">{name}</div>
                    <div className="text-xs text-ink-muted truncate">{describe(expense)}</div>
                  </div>
                  <div className="text-end shrink-0">
                    <div className="text-sm font-semibold text-ink">
                      {format(expense.amount, expense.currency)}
                    </div>
                    {expense.currency !== currency && converted !== null && (
                      <div className="text-xs text-ink-muted">{format(converted)}</div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setOpenForm(expense.id)}
                    aria-label={t("money.editExpense", { name })}
                    className="p-2.5 text-ink-muted hover:text-primary"
                  >
                    <Pencil size={14} />
                  </button>
                  <button
                    type="button"
                    onClick={() => actions.onDeleteExpense(expense.id)}
                    aria-label={t("money.deleteExpense", { name })}
                    className="p-2.5 -me-2.5 text-red-500 hover:text-red-700"
                  >
                    <Trash2 size={14} />
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {travelers.length > 1 && expenses.length > 0 && (
        <section className={CARD}>
          <h4 className="font-bold text-ink text-sm mb-2">{t("money.settleUp")}</h4>
          {transfers.length === 0 ? (
            <p className="text-sm text-ink-muted">{t("money.settled")}</p>
          ) : (
            <ul className="space-y-2">
              {transfers.map(({ from, to, amount }) => (
                <li
                  key={`${from.id}-${to.id}`}
                  className="flex items-center justify-between gap-2 text-sm"
                >
                  <span className="flex items-center gap-2 min-w-0 text-ink">
                    <span className="truncate">{from.name}</span>
                    <ArrowRight
                      size={14}
                      role="img"
                      aria-label={t("money.paysTo")}
                      className={`shrink-0 text-ink-muted ${dir === "rtl" ? "rotate-180" : ""}`}
                    />
                    <span className="truncate">{to.name}</span>
                  </span>
                  <span className="font-semibold text-ink shrink-0">{format(amount)}</span>
                </li>
              ))}
            </ul>
          )}
          {expenses.some((expense) => expense.paidBy === null) && (
            <p className="mt-2 text-xs text-ink-muted">{t("money.noPayerNote")}</p>
          )}
        </section>
      )}

      <TravelersEditor money={money} onUpdate={actions.onUpdate} />
      <p className="text-xs text-ink-muted text-center">{t("money.private")}</p>
    </div>
  );
}

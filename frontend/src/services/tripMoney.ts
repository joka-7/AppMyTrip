// Actual spending on a trip: totals in the trip's currency, what's left of the
// budget, and who owes whom.
import type { Expense, ExpenseCategory, Traveler, TripData, TripMoney } from "../api";
import type { Lang } from "../i18n/store";
import type { TranslationKey } from "../i18n/useI18n";
import { ACTIVITY_TYPE_LABEL_KEYS } from "./activityTypes";

export const EMPTY_MONEY: TripMoney = {
  expenses: [],
  travelers: [],
  budget: null,
  rates: {},
  ratesCurrency: null,
};

export const EXPENSE_CATEGORIES: readonly ExpenseCategory[] = [
  "food",
  "transport",
  "lodging",
  "attraction",
  "shopping",
  "other",
];

export const EXPENSE_CATEGORY_LABEL_KEYS: Record<ExpenseCategory, TranslationKey> = {
  ...ACTIVITY_TYPE_LABEL_KEYS,
  shopping: "money.shopping",
  other: "money.other",
};

const NUMBER_LOCALE: Record<Lang, string> = { he: "he-IL", en: "en-US", fr: "fr-FR" };

export function formatMoney(value: number, currency: string, lang: Lang): string {
  const number = value.toLocaleString(NUMBER_LOCALE[lang], { maximumFractionDigits: 2 });
  return `${number} ${currency}`;
}

export interface Transfer {
  from: Traveler;
  to: Traveler;
  amount: number;
}

const roundToCents = (amount: number) => Math.round(amount * 100) / 100;

/** The entered rates, or none when they were entered for another trip currency. */
export function ratesFor(money: TripMoney, tripCurrency: string): Record<string, number> {
  return money.ratesCurrency === tripCurrency ? money.rates : {};
}

/** The expense in the trip's currency, or null while its currency has no rate. */
export function amountInTripCurrency(
  expense: Expense,
  money: TripMoney,
  tripCurrency: string,
): number | null {
  if (expense.currency === tripCurrency) return expense.amount;
  const rate = ratesFor(money, tripCurrency)[expense.currency];
  return rate ? expense.amount * rate : null;
}

/** Currencies used by expenses that can't be counted until a rate is entered. */
export function currenciesWithoutRate(money: TripMoney, tripCurrency: string): string[] {
  const missing = money.expenses
    .filter((expense) => amountInTripCurrency(expense, money, tripCurrency) === null)
    .map((expense) => expense.currency);
  return [...new Set(missing)];
}

/** Totals in the trip's currency; expenses without a rate are left out (see currenciesWithoutRate). */
export function spendingTotals(
  money: TripMoney,
  tripCurrency: string,
): { total: number; byCategory: { category: ExpenseCategory; total: number }[] } {
  const totalOf = (expenses: Expense[]) =>
    roundToCents(
      expenses.reduce(
        (sum, expense) => sum + (amountInTripCurrency(expense, money, tripCurrency) ?? 0),
        0,
      ),
    );
  return {
    total: totalOf(money.expenses),
    byCategory: EXPENSE_CATEGORIES.map((category) => ({
      category,
      total: totalOf(money.expenses.filter((expense) => expense.category === category)),
    })).filter(({ total }) => total > 0),
  };
}

/**
 * The payments that settle everyone up, biggest debts first. Counts only
 * expenses with a named payer and a known rate.
 */
export function settleUp(money: TripMoney, tripCurrency: string): Transfer[] {
  const cents = new Map(money.travelers.map((traveler) => [traveler.id, 0]));
  const add = (id: string, amount: number) => cents.set(id, (cents.get(id) ?? 0) + amount);

  for (const expense of money.expenses) {
    const amount = amountInTripCurrency(expense, money, tripCurrency);
    if (amount === null || expense.paidBy === null || !cents.has(expense.paidBy)) continue;
    const named = expense.sharedBy.filter((id) => cents.has(id));
    const sharers = named.length > 0 ? named : money.travelers.map((traveler) => traveler.id);
    const total = Math.round(amount * 100);
    const share = Math.floor(total / sharers.length);
    const leftover = total - share * sharers.length;
    add(expense.paidBy, total);
    // The odd cents go to the first sharers, so the shares always add up.
    sharers.forEach((id, index) => add(id, -share - (index < leftover ? 1 : 0)));
  }

  const balances = money.travelers.map((person) => ({ person, cents: cents.get(person.id) ?? 0 }));
  const creditors = balances.filter((b) => b.cents > 0).sort((a, b) => b.cents - a.cents);
  const debtors = balances.filter((b) => b.cents < 0).sort((a, b) => a.cents - b.cents);
  const transfers: Transfer[] = [];
  let [creditor, debtor] = [creditors.shift(), debtors.shift()];
  while (creditor && debtor) {
    const paid = Math.min(creditor.cents, -debtor.cents);
    transfers.push({ from: debtor.person, to: creditor.person, amount: paid / 100 });
    creditor = { ...creditor, cents: creditor.cents - paid };
    debtor = { ...debtor, cents: debtor.cents + paid };
    if (creditor.cents === 0) creditor = creditors.shift();
    if (debtor.cents === 0) debtor = debtors.shift();
  }
  return transfers;
}

/** True when an expense names the traveler, so removing them would change who owes what. */
export function isTravelerInUse(money: TripMoney, travelerId: string): boolean {
  return money.expenses.some(
    ({ paidBy, sharedBy }) => paidBy === travelerId || sharedBy.includes(travelerId),
  );
}

/** The trip without its private spending, for anything that leaves the user's own storage. */
export function withoutMoney(trip: TripData): TripData {
  if (!trip.money) return trip;
  const publicTrip = { ...trip };
  delete publicTrip.money;
  return publicTrip;
}

/** An AI reply never carries the spending, so an edited trip gets it back from the original. */
export function keepMoney(before: TripData, after: TripData): TripData {
  return before.money ? { ...after, money: before.money } : withoutMoney(after);
}

import { describe, expect, it } from "vitest";
import type { Expense, TripData, TripMoney } from "../api";
import {
  EMPTY_MONEY,
  amountInTripCurrency,
  currenciesWithoutRate,
  isTravelerInUse,
  keepMoney,
  settleUp,
  spendingTotals,
  withoutMoney,
} from "./tripMoney";

const expense = (over: Partial<Expense> = {}): Expense => ({
  id: "e",
  title: "",
  amount: 90,
  currency: "₪",
  category: "food",
  dayNum: null,
  paidBy: null,
  sharedBy: [],
  ...over,
});
const [ANA, BEN, CAL] = ["Ana", "Ben", "Cal"].map((name) => ({ id: name[0], name }));
const money = (over: Partial<TripMoney> = {}): TripMoney => ({
  ...EMPTY_MONEY,
  travelers: [ANA, BEN, CAL],
  rates: { "€": 4 },
  ratesCurrency: "₪",
  ...over,
});

describe("amountInTripCurrency", () => {
  it.each([
    ["the trip's own currency", "₪", "₪", 90],
    ["a currency with a rate", "€", "₪", 360],
    ["a currency without a rate", "$", "₪", null],
    ["a rate entered for another trip currency", "€", "£", null],
  ])("handles %s", (_name, currency, tripCurrency, expected) => {
    expect(amountInTripCurrency(expense({ currency }), money(), tripCurrency)).toBe(expected);
  });
});

describe("spendingTotals", () => {
  it("adds up by category in the trip's currency and names what it left out", () => {
    const spent = money({
      expenses: [
        expense(),
        expense({ currency: "€", amount: 10, category: "transport" }),
        expense({ currency: "$" }),
        expense({ currency: "$" }),
      ],
    });
    expect(spendingTotals(spent, "₪")).toEqual({
      total: 130,
      byCategory: [
        { category: "food", total: 90 },
        { category: "transport", total: 40 },
      ],
    });
    expect(currenciesWithoutRate(spent, "₪")).toEqual(["$"]);
  });
});

describe("settleUp", () => {
  it.each([
    [
      "one person paid for everyone",
      [expense({ paidBy: "A" })],
      [
        [BEN, ANA, 30],
        [CAL, ANA, 30],
      ],
    ],
    ["only some shared it", [expense({ paidBy: "A", sharedBy: ["A", "B"] })], [[BEN, ANA, 45]]],
    [
      "debts cancel out",
      [
        expense({ paidBy: "A", sharedBy: ["A", "B"] }),
        expense({ paidBy: "B", sharedBy: ["A", "B"] }),
      ],
      [],
    ],
    [
      "a sum that doesn't divide evenly",
      [expense({ amount: 100, paidBy: "A" })],
      [
        [BEN, ANA, 33.33],
        [CAL, ANA, 33.33],
      ],
    ],
    ["nobody was named as the payer", [expense()], []],
  ])("when %s", (_name, expenses, expected) => {
    const transfers = settleUp(money({ expenses }), "₪");
    expect(transfers.map(({ from, to, amount }) => [from, to, amount])).toEqual(expected);
  });
});

describe("isTravelerInUse", () => {
  it("is true for a payer or a sharer", () => {
    const spent = money({ expenses: [expense({ paidBy: "A", sharedBy: ["B"] })] });
    expect(["A", "B", "C"].map((id) => isTravelerInUse(spent, id))).toEqual([true, true, false]);
  });
});

describe("keepMoney and withoutMoney", () => {
  const trip: TripData = { title: "T", dates: "", days: [] };

  it("strips the spending, and restores it after an AI edit", () => {
    const spent = { ...trip, money: money() };
    expect(withoutMoney(spent)).toEqual(trip);
    expect(keepMoney(spent, { ...trip, title: "New" })).toEqual({ ...spent, title: "New" });
  });

  it("ignores spending the AI made up", () => {
    expect(keepMoney(trip, { ...trip, money: money() })).toEqual(trip);
  });
});

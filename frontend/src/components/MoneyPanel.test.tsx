import { useState } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Expense, TripData } from "../api";
import { EMPTY_MONEY } from "../services/tripMoney";
import MoneyPanel from "./MoneyPanel";

const expense = (over: Partial<Expense>): Expense => ({
  id: "e1",
  title: "",
  amount: 100,
  currency: "₪",
  category: "food",
  dayNum: null,
  paidBy: null,
  sharedBy: [],
  ...over,
});

function setup(money: Partial<TripData["money"]> = {}) {
  const onDeleteExpense = vi.fn();
  function Host() {
    const [trip, setTrip] = useState<TripData>({
      title: "Rome",
      dates: "",
      days: [{ dayNum: 1, activities: [] }],
      money: { ...EMPTY_MONEY, ...money },
    });
    return (
      <MoneyPanel
        tripData={trip}
        currency="₪"
        actions={{
          onUpdate: (update) => setTrip((prev) => ({ ...prev, money: update(prev.money!) })),
          onDeleteExpense,
        }}
      />
    );
  }
  render(<Host />);
  return { onDeleteExpense };
}

const valueOf = (term: string) => screen.getByText(term).nextElementSibling;

describe("MoneyPanel", () => {
  it("adds an expense from just an amount, and shows what's left of the budget", () => {
    setup();
    fireEvent.change(screen.getByLabelText(/תקציב לטיול/), { target: { value: "150" } });
    fireEvent.click(screen.getByRole("button", { name: "הוספת הוצאה" }));
    expect(screen.getByRole("button", { name: "שמירה" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("סכום"), { target: { value: "40" } });
    fireEvent.click(screen.getByRole("button", { name: "שמירה" }));

    expect(valueOf("הוצאתם")).toHaveTextContent("40 ₪");
    expect(valueOf("נשאר")).toHaveTextContent("110 ₪");
  });

  it("says when the budget is exceeded", () => {
    setup({ budget: 60, expenses: [expense({})] });
    expect(valueOf("חריגה")).toHaveTextContent("40 ₪");
  });

  it("leaves a foreign expense out, visibly, until its rate is typed in", () => {
    setup({ expenses: [expense({ currency: "€", amount: 10 })] });
    expect(valueOf("הוצאתם")).toHaveTextContent("0 ₪");
    expect(screen.getByRole("status")).toHaveTextContent("€");

    const rate = screen.getByLabelText("שער € ל-₪");
    fireEvent.change(rate, { target: { value: "0" } });
    fireEvent.change(rate, { target: { value: "0.5" } });
    expect(rate).toHaveValue(0.5);
    expect(valueOf("הוצאתם")).toHaveTextContent("5 ₪");
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("splits an expense between travelers and shows who pays whom", () => {
    setup({ expenses: [expense({ title: "Dinner" })] });
    for (const name of ["Ana", "Ben"]) {
      fireEvent.change(screen.getByLabelText("שם"), { target: { value: name } });
      fireEvent.click(screen.getByRole("button", { name: "הוספה" }));
    }
    fireEvent.click(screen.getByRole("button", { name: "עריכת ההוצאה: Dinner" }));
    fireEvent.change(screen.getByLabelText("מי שילם?"), {
      target: { value: (screen.getByRole("option", { name: "Ana" }) as HTMLOptionElement).value },
    });
    fireEvent.click(screen.getByRole("button", { name: "שמירה" }));

    const settle = screen.getByRole("heading", { name: "מי מעביר למי" }).parentElement!;
    expect(within(settle).getByRole("listitem")).toHaveTextContent(/Ben.*Ana.*50 ₪/);
    // Removing a payer would silently change who owes what.
    expect(screen.queryByRole("button", { name: "הסרת Ana" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "הסרת Ben" })).toBeInTheDocument();
  });

  it("asks for the expense to be deleted", () => {
    const { onDeleteExpense } = setup({ expenses: [expense({ title: "Dinner" })] });
    fireEvent.click(screen.getByRole("button", { name: "מחיקת ההוצאה: Dinner" }));
    expect(onDeleteExpense).toHaveBeenCalledWith("e1");
  });
});

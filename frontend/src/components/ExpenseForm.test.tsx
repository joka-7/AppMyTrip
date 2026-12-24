import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import ExpenseForm from "./ExpenseForm";

describe("ExpenseForm", () => {
  it("shares between everyone by default, and never between no one", () => {
    const onSave = vi.fn();
    render(
      <ExpenseForm
        defaults={{ currency: "₪", category: "food", dayNum: 2, paidBy: null }}
        currencies={["₪", "€"]}
        dayNums={[1, 2]}
        travelers={[
          { id: "a", name: "Ana" },
          { id: "b", name: "Ben" },
        ]}
        onSave={onSave}
        onCancel={vi.fn()}
      />,
    );
    const save = () => fireEvent.click(screen.getByRole("button", { name: "שמירה" }));
    fireEvent.change(screen.getByLabelText("סכום"), { target: { value: "12.5" } });
    save();
    expect(onSave).toHaveBeenLastCalledWith(
      expect.objectContaining({ amount: 12.5, dayNum: 2, sharedBy: [] }),
    );

    fireEvent.click(screen.getByLabelText("Ana"));
    fireEvent.click(screen.getByLabelText("Ben"));
    save();
    expect(onSave).toHaveBeenLastCalledWith(expect.objectContaining({ sharedBy: ["b"] }));
  });

  it("refuses a zero or negative amount", () => {
    render(
      <ExpenseForm
        defaults={{ currency: "₪", category: "food", dayNum: null, paidBy: null }}
        currencies={["₪"]}
        dayNums={[]}
        travelers={[]}
        onSave={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    for (const value of ["0", "-5"]) {
      fireEvent.change(screen.getByLabelText("סכום"), { target: { value } });
      expect(screen.getByRole("button", { name: "שמירה" })).toBeDisabled();
    }
  });
});

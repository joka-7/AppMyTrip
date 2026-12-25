import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import ChoiceDialog from "./ChoiceDialog";

function setup(overrides: Partial<Parameters<typeof ChoiceDialog>[0]> = {}) {
  const onKeep = vi.fn();
  const onCancel = vi.fn();
  const view = render(
    <ChoiceDialog
      title="Replace?"
      message="Changes will be lost."
      choices={[
        { label: "Keep", onChoose: onKeep, isPrimary: true },
        { label: "Replace", onChoose: vi.fn() },
      ]}
      onCancel={onCancel}
      {...overrides}
    />,
  );
  return { ...view, onKeep, onCancel, dialog: screen.getByRole("alertdialog") };
}

describe("ChoiceDialog", () => {
  it("is announced with its title and message, and reports the choice", () => {
    const { dialog, onKeep } = setup();
    expect(dialog).toHaveAccessibleName("Replace?");
    expect(dialog).toHaveAccessibleDescription("Changes will be lost.");
    fireEvent.click(screen.getByRole("button", { name: "Keep" }));
    expect(onKeep).toHaveBeenCalledTimes(1);
  });

  it("takes focus, keeps Tab inside, and gives focus back when it closes", () => {
    const outside = document.body.appendChild(document.createElement("button"));
    outside.focus();
    const { dialog, unmount } = setup();
    expect(dialog).toHaveFocus();
    fireEvent.keyDown(dialog, { key: "Tab", shiftKey: true });
    expect(screen.getByRole("button", { name: "Replace" })).toHaveFocus();
    fireEvent.keyDown(screen.getByRole("button", { name: "Replace" }), { key: "Tab" });
    expect(screen.getByRole("button", { name: "Keep" })).toHaveFocus();
    unmount();
    expect(outside).toHaveFocus();
    outside.remove();
  });

  it("cancels on Escape", () => {
    const { dialog, onCancel } = setup();
    fireEvent.keyDown(dialog, { key: "Escape" });
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("shows an error and blocks the choices while busy", () => {
    setup({ error: "Did not work", isBusy: true });
    expect(screen.getByRole("alert")).toHaveTextContent("Did not work");
    expect(screen.getByRole("button", { name: "Keep" })).toBeDisabled();
  });
});

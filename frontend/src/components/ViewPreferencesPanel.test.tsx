import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { type AppTab, DEFAULT_APP_DESIGN } from "../services/appDesign";
import { preferencesFrom } from "../services/viewPreferences";
import ViewPreferencesPanel from "./ViewPreferencesPanel";

function renderPanel(hiddenTabs: AppTab[] = []) {
  const onChange = vi.fn();
  render(
    <ViewPreferencesPanel
      design={{
        ...DEFAULT_APP_DESIGN,
        visibleTabs: { ...DEFAULT_APP_DESIGN.visibleTabs, chat: false },
      }}
      preferences={{ ...preferencesFrom(DEFAULT_APP_DESIGN), hiddenTabs }}
      onChange={onChange}
      onReset={vi.fn()}
    />,
  );
  return onChange;
}

describe("ViewPreferencesPanel", () => {
  it("offers only the screens the trip has, and keeps the last one on", () => {
    renderPanel(["checklist", "map", "price"]);
    expect(screen.queryByRole("checkbox", { name: "צ'אט AI" })).not.toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: 'לו"ז' })).toBeDisabled();
  });

  it("moves a screen past the one shown before it", () => {
    const onChange = renderPanel();
    const [first, second] = DEFAULT_APP_DESIGN.tabOrder;
    fireEvent.click(screen.getByRole("button", { name: "הזזת מה לוקחים קדימה" }));
    expect(onChange.mock.calls[0]?.[0].tabOrder.slice(0, 2)).toEqual([second, first]);
  });
});

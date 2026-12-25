import { beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_APP_DESIGN, DEFAULT_TAB_ORDER } from "./appDesign";
import {
  applyViewPreferences,
  loadViewPreferences,
  preferencesFrom,
  saveViewPreferences,
} from "./viewPreferences";

const preferences = preferencesFrom(DEFAULT_APP_DESIGN);

describe("applyViewPreferences", () => {
  it("hides tabs but never shows one the trip's owner left out", () => {
    const design = {
      ...DEFAULT_APP_DESIGN,
      visibleTabs: { ...DEFAULT_APP_DESIGN.visibleTabs, chat: false },
    };
    const { visibleTabs } = applyViewPreferences(design, { ...preferences, hiddenTabs: ["price"] });
    expect(visibleTabs).toMatchObject({ price: false, chat: false, map: true });
  });

  it("falls back to the trip's tabs when the choice would leave none", () => {
    const design = {
      ...DEFAULT_APP_DESIGN,
      visibleTabs: { itinerary: false, checklist: false, map: true, price: false, chat: false },
    };
    expect(
      applyViewPreferences(design, { ...preferences, hiddenTabs: ["map"] }).visibleTabs.map,
    ).toBe(true);
  });
});

describe("saveViewPreferences / loadViewPreferences", () => {
  beforeEach(() => localStorage.clear());

  it("remembers the choice until it is reset", () => {
    const chosen = { ...preferences, hiddenTabs: ["chat" as const], defaultTab: "map" as const };
    saveViewPreferences(chosen);
    expect(loadViewPreferences()).toEqual(chosen);
    saveViewPreferences(null);
    expect(loadViewPreferences()).toBeNull();
  });

  it.each([
    ["not JSON", "{", null],
    [
      "unknown values",
      '{"hiddenTabs":["x","map"],"tabOrder":5,"defaultTab":"x","density":"toString"}',
      {
        hiddenTabs: ["map"],
        tabOrder: DEFAULT_TAB_ORDER,
        defaultTab: "itinerary",
        density: "comfortable",
      },
    ],
  ])("survives saved data that is %s", (_name, saved, expected) => {
    localStorage.setItem("appmytrip.viewPreferences", saved);
    expect(loadViewPreferences()).toEqual(expected);
  });
});

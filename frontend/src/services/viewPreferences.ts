import {
  type AppDensity,
  type AppDesign,
  type AppTab,
  DEFAULT_TAB_ORDER,
  DENSITY_CLASSES,
  normalizeTabOrder,
} from "./appDesign";

/** How one person likes to see every trip on this device, over the trip's own design. */
export interface ViewPreferences {
  hiddenTabs: AppTab[];
  tabOrder: AppTab[];
  defaultTab: AppTab;
  density: AppDensity;
}

const STORAGE_KEY = "appmytrip.viewPreferences";

const isTab = (value: unknown): value is AppTab =>
  (DEFAULT_TAB_ORDER as readonly unknown[]).includes(value);

export function preferencesFrom(design: AppDesign): ViewPreferences {
  return {
    hiddenTabs: [],
    tabOrder: design.tabOrder,
    defaultTab: design.defaultTab,
    density: design.density,
  };
}

/** Hides, orders and sizes, but never brings back a tab the trip's owner left out. */
export function applyViewPreferences(design: AppDesign, preferences: ViewPreferences): AppDesign {
  const visibleTabs = { ...design.visibleTabs };
  for (const tab of preferences.hiddenTabs) visibleTabs[tab] = false;
  const hasTabs = Object.values(visibleTabs).some(Boolean);
  return {
    ...design,
    visibleTabs: hasTabs ? visibleTabs : design.visibleTabs,
    tabOrder: preferences.tabOrder,
    defaultTab: preferences.defaultTab,
    density: preferences.density,
  };
}

/** Null when nothing usable was saved. */
export function loadViewPreferences(): ViewPreferences | null {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
    if (!saved || typeof saved !== "object") return null;
    const { hiddenTabs, tabOrder, defaultTab, density } = saved as Record<string, unknown>;
    return {
      hiddenTabs: Array.isArray(hiddenTabs) ? hiddenTabs.filter(isTab) : [],
      tabOrder: normalizeTabOrder(Array.isArray(tabOrder) ? tabOrder.filter(isTab) : null),
      defaultTab: isTab(defaultTab) ? defaultTab : "itinerary",
      density: Object.keys(DENSITY_CLASSES).includes(String(density))
        ? (density as AppDensity)
        : "comfortable",
    };
  } catch {
    return null;
  }
}

export function saveViewPreferences(preferences: ViewPreferences | null): void {
  try {
    if (preferences) localStorage.setItem(STORAGE_KEY, JSON.stringify(preferences));
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Blocked storage: the choice still holds until the page is closed.
  }
}

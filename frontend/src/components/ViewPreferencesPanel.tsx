import { ChevronDown, ChevronUp } from "lucide-react";
import { useI18n, type TranslationKey } from "../i18n/useI18n";
import type { AppDensity, AppDesign, AppTab } from "../services/appDesign";
import type { ViewPreferences } from "../services/viewPreferences";

const TAB_LABEL_KEYS: Record<AppTab, TranslationKey> = {
  itinerary: "appFrame.tab.itinerary",
  checklist: "appFrame.tab.checklist",
  map: "appFrame.tab.map",
  price: "appFrame.tab.price",
  chat: "appFrame.tab.chat",
};

const DENSITY_LABEL_KEYS: Record<AppDensity, TranslationKey> = {
  compact: "step4.density.compact",
  comfortable: "step4.density.comfortable",
  spacious: "step4.density.spacious",
};

const SELECT = "border border-outline/40 rounded-lg p-1.5 text-sm bg-white text-ink";
const MOVE_BUTTON = "p-2 text-ink-muted hover:text-primary disabled:opacity-30";

/** Lets each person choose which screens they see, in what order, and how large the text is. */
export default function ViewPreferencesPanel({
  design,
  preferences,
  onChange,
  onReset,
}: {
  /** The trip's own design: only the tabs it shows can be chosen from. */
  design: AppDesign;
  preferences: ViewPreferences;
  onChange: (preferences: ViewPreferences) => void;
  onReset: () => void;
}) {
  const { t } = useI18n();
  const tabs = preferences.tabOrder.filter((tab) => design.visibleTabs[tab]);
  const shownTabs = tabs.filter((tab) => !preferences.hiddenTabs.includes(tab));

  const toggleTab = (tab: AppTab) =>
    onChange({
      ...preferences,
      hiddenTabs: preferences.hiddenTabs.includes(tab)
        ? preferences.hiddenTabs.filter((hidden) => hidden !== tab)
        : [...preferences.hiddenTabs, tab],
    });

  const swapTabs = (first: AppTab, second: AppTab | undefined) => {
    if (!second) return;
    const swapped = { [first]: second, [second]: first } as Partial<Record<AppTab, AppTab>>;
    onChange({
      ...preferences,
      tabOrder: preferences.tabOrder.map((tab) => swapped[tab] ?? tab),
    });
  };

  return (
    <section
      aria-label={t("view.heading")}
      className="no-print shrink-0 max-h-80 overflow-y-auto bg-surface-container border-b border-outline/40 px-3 py-3 space-y-3"
    >
      <p className="text-xs text-ink-muted">{t("view.hint")}</p>
      <ul className="space-y-1">
        {tabs.map((tab, index) => {
          const isShown = shownTabs.includes(tab);
          const name = t(TAB_LABEL_KEYS[tab]);
          return (
            <li key={tab} className="flex items-center gap-1 bg-white rounded-lg ps-3 pe-1">
              <label className="flex flex-1 items-center gap-2 py-2 text-sm text-ink">
                <input
                  type="checkbox"
                  checked={isShown}
                  // The last screen has to stay.
                  disabled={isShown && shownTabs.length === 1}
                  onChange={() => toggleTab(tab)}
                  className="w-4 h-4 accent-primary"
                />
                {name}
              </label>
              <button
                type="button"
                onClick={() => swapTabs(tab, tabs[index - 1])}
                disabled={index === 0}
                aria-label={t("view.moveEarlier", { name })}
                className={MOVE_BUTTON}
              >
                <ChevronUp size={16} />
              </button>
              <button
                type="button"
                onClick={() => swapTabs(tab, tabs[index + 1])}
                disabled={index === tabs.length - 1}
                aria-label={t("view.moveLater", { name })}
                className={MOVE_BUTTON}
              >
                <ChevronDown size={16} />
              </button>
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-ink-muted">
        <label className="flex items-center gap-2">
          {t("view.opensOn")}
          <select
            value={shownTabs.includes(preferences.defaultTab) ? preferences.defaultTab : ""}
            onChange={(e) => onChange({ ...preferences, defaultTab: e.target.value as AppTab })}
            className={SELECT}
          >
            {!shownTabs.includes(preferences.defaultTab) && <option value="" disabled />}
            {shownTabs.map((tab) => (
              <option key={tab} value={tab}>
                {t(TAB_LABEL_KEYS[tab])}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2">
          {t("step4.densityLabel")}
          <select
            value={preferences.density}
            onChange={(e) => onChange({ ...preferences, density: e.target.value as AppDensity })}
            className={SELECT}
          >
            {(Object.keys(DENSITY_LABEL_KEYS) as AppDensity[]).map((density) => (
              <option key={density} value={density}>
                {t(DENSITY_LABEL_KEYS[density])}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          onClick={onReset}
          className="ms-auto py-1.5 font-semibold text-primary hover:text-primary-dark"
        >
          {t("view.reset")}
        </button>
      </div>
    </section>
  );
}

import type { TranslationKey } from "../i18n/useI18n";

interface PackingTemplate {
  id: string;
  labelKey: TranslationKey;
  /** One translation holding every item, separated by "|". */
  itemsKey: TranslationKey;
}

export const PACKING_TEMPLATES: readonly PackingTemplate[] = [
  { id: "abroad", labelKey: "packing.abroad", itemsKey: "packing.abroadItems" },
  { id: "beach", labelKey: "packing.beach", itemsKey: "packing.beachItems" },
  { id: "hike", labelKey: "packing.hike", itemsKey: "packing.hikeItems" },
  { id: "winter", labelKey: "packing.winter", itemsKey: "packing.winterItems" },
  { id: "camping", labelKey: "packing.camping", itemsKey: "packing.campingItems" },
  { id: "kids", labelKey: "packing.kids", itemsKey: "packing.kidsItems" },
];

const normalized = (text: string) => text.trim().toLowerCase();

/** The items of a "|"-separated list that aren't on the checklist yet. */
export function missingItems(items: string, existing: readonly { text: string }[]): string[] {
  const taken = new Set(existing.map(({ text }) => normalized(text)));
  return items.split("|").filter((item) => !taken.has(normalized(item)));
}

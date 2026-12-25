import { describe, expect, it } from "vitest";
import { en } from "../i18n/translations/en";
import { fr } from "../i18n/translations/fr";
import { he } from "../i18n/translations/he";
import { missingItems, PACKING_TEMPLATES } from "./packingTemplates";

describe("missingItems", () => {
  it("skips what is already on the list, however it was typed", () => {
    expect(missingItems("Hat|Water|Towel", [{ text: " water " }])).toEqual(["Hat", "Towel"]);
  });
});

describe("PACKING_TEMPLATES", () => {
  it.each(PACKING_TEMPLATES)("lists as many $id items in every language", ({ itemsKey }) => {
    const counts = [he, en, fr].map((texts) => texts[itemsKey].split("|").length);
    expect(new Set(counts).size).toBe(1);
  });
});

import { describe, expect, it } from "vitest";
import type { TripData } from "../api";
import { restoreAfterAi, tripForAi } from "./privateTripData";
import { EMPTY_MONEY } from "./tripMoney";

const trip: TripData = {
  title: "Rome",
  dates: "",
  checklist: [{ id: "tent", text: "Tent", bringer: "Dana" }],
  days: [
    { dayNum: 1, activities: [], checklist: [{ id: "water", text: "Water", bringer: "Yoav" }] },
  ],
  money: { ...EMPTY_MONEY, budget: 987654 },
};

describe("tripForAi", () => {
  it("leaves out spending and people's names", () => {
    expect(JSON.stringify(tripForAi(trip))).not.toMatch(/Dana|Yoav|987654/);
    expect(tripForAi(trip).checklist).toEqual([{ id: "tent", text: "Tent" }]);
  });
});

describe("restoreAfterAi", () => {
  it("puts names and spending back next to what the AI changed", () => {
    const reply = {
      ...tripForAi(trip),
      checklist: [
        { id: "tent", text: "Big tent" },
        { id: "new", text: "Rope" },
      ],
      days: [{ dayNum: 1, activities: [], checklist: [{ id: "other", text: "Water" }] }],
    };
    expect(restoreAfterAi(trip, reply)).toEqual({
      ...trip,
      checklist: [
        { id: "tent", text: "Big tent", bringer: "Dana" },
        { id: "new", text: "Rope" },
      ],
      days: [
        {
          dayNum: 1,
          activities: [],
          checklist: [{ id: "other", text: "Water", bringer: "Yoav" }],
        },
      ],
    });
  });
});

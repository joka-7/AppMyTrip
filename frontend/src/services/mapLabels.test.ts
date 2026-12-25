import { describe, expect, it } from "vitest";
import { labelsThatFit } from "./mapLabels";

describe("labelsThatFit", () => {
  it("names spots that are apart and drops a name that would cover an earlier one", () => {
    const spots = [
      { x: 0, y: 0, text: "Colosseum" },
      { x: 20, y: 5, text: "Forum" },
      { x: 20, y: 60, text: "Palatine Hill" },
      { x: 400, y: 0, text: "Vatican" },
    ];
    expect([...labelsThatFit(spots)]).toEqual([0, 2, 3]);
  });
});

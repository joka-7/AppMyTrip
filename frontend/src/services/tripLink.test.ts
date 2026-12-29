import { describe, expect, it } from "vitest";
import { MAX_LINKED_TEXT_LENGTH, parseTripLink } from "./tripLink";

const link = (fields: Record<string, string>): string => `#${new URLSearchParams(fields)}`;

describe("parseTripLink", () => {
  it("returns the message with its line breaks", () => {
    expect(parseTripLink(link({ trip: "1", text: " טסים ללונדון\r\nמלון בסוהו & ארוחה " }))).toBe(
      "טסים ללונדון\nמלון בסוהו & ארוחה",
    );
  });

  it("removes characters that hide or reorder text", () => {
    expect(parseTripLink(link({ trip: "1", text: "a\u202Eb\u0000c" }))).toBe("abc");
  });

  it("cuts a message that is too long", () => {
    expect(parseTripLink(link({ trip: "1", text: "x".repeat(20_000) }))).toHaveLength(
      MAX_LINKED_TEXT_LENGTH,
    );
  });

  it.each([
    ["no hash", ""],
    ["a shared trip's key", "#k=abc&e=def"],
    ["another version", link({ trip: "2", text: "a" })],
    ["no text", link({ trip: "1", text: "  " })],
    ["a hash far beyond any message", link({ trip: "1", text: "x".repeat(50_000) })],
  ])("ignores %s", (_, hash) => {
    expect(parseTripLink(hash)).toBeNull();
  });
});

/** Dark enough for white text on top, and apart from their neighbours. */
const DAY_COLORS = [
  "#1d4ed8",
  "#b91c1c",
  "#047857",
  "#7e22ce",
  "#b45309",
  "#0e7490",
  "#be185d",
  "#4d7c0f",
] as const;

/** The map colour of a day; repeats once a trip is longer than the palette. */
export const dayColor = (dayNum: number): string =>
  DAY_COLORS[(dayNum - 1) % DAY_COLORS.length] ?? DAY_COLORS[0];

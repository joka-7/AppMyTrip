export interface LabelSpot {
  /** Pixel position of the pin; labels are centred under it. */
  x: number;
  y: number;
  text: string;
}

const MAX_LABEL_WIDTH = 150;
const LABEL_HEIGHT = 26;

const labelWidth = (text: string) => Math.min(MAX_LABEL_WIDTH, text.length * 8 + 14);

/** Indexes of the spots whose names fit without covering one another; earlier spots win. */
export function labelsThatFit(spots: readonly LabelSpot[]): Set<number> {
  const placed: { x: number; y: number; width: number }[] = [];
  const fitting = new Set<number>();
  spots.forEach(({ x, y, text }, index) => {
    const width = labelWidth(text);
    const isFree = placed.every(
      (other) =>
        Math.abs(other.x - x) >= (other.width + width) / 2 || Math.abs(other.y - y) >= LABEL_HEIGHT,
    );
    if (!isFree) return;
    placed.push({ x, y, width });
    fitting.add(index);
  });
  return fitting;
}

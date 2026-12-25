// What the owner writes about people and money is not the AI's business: it is
// stripped from every prompt and put back into the trip the AI returns.
import type { ChecklistItem, TripData } from "../api";
import { keepMoney, withoutMoney } from "./tripMoney";

function mapChecklists(
  trip: TripData,
  update: (items: ChecklistItem[]) => ChecklistItem[],
): TripData {
  return {
    ...trip,
    ...(trip.checklist && { checklist: update(trip.checklist) }),
    days: trip.days.map((day) =>
      day.checklist ? { ...day, checklist: update(day.checklist) } : day,
    ),
  };
}

/** The trip as the AI may see it. */
export function tripForAi(trip: TripData): TripData {
  return mapChecklists(withoutMoney(trip), (items) => items.map(({ id, text }) => ({ id, text })));
}

/** Puts back into the AI's version of a trip what `tripForAi` left out. */
export function restoreAfterAi(before: TripData, after: TripData): TripData {
  const items = [before.checklist, ...before.days.map((day) => day.checklist)].flatMap(
    (list) => list ?? [],
  );
  // By text too: an AI reply can come back without the original ids.
  const bringers = new Map(
    items.flatMap(({ id, text, bringer }) => [
      [text, bringer],
      [id, bringer],
    ]),
  );
  return mapChecklists(keepMoney(before, after), (list) =>
    list.map((item) => {
      const bringer = bringers.get(item.id) ?? bringers.get(item.text);
      return bringer ? { ...item, bringer } : item;
    }),
  );
}

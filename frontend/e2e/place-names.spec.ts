import { type Locator, expect, test } from "@playwright/test";
import { mockAi } from "./mockAi";

const stop = (id: string, time: string, title: string, place_name: string | null, lat: number) => ({
  id,
  time,
  title,
  desc: "",
  type: "attraction",
  map_coordinates: { lat, lng: 12.49 },
  place_name,
});

const TRIP = {
  title: "רומא",
  dates: "",
  days: [
    {
      dayNum: 1,
      activities: [
        stop("a", "09:00", "ביקור בקולוסיאום", "Colosseum, Rome, Italy", 41.88),
        stop("b", "11:00", "הפנתיאון", "Pantheon, Rome, Italy", 41.9),
        stop("c", "13:00", "ארוחת צהריים", null, 41.895),
      ],
    },
  ],
};

const REAL_PLACES: Record<string, { lat: string; lon: string }> = {
  Colosseum: { lat: "41.8902", lon: "12.4922" },
  Pantheon: { lat: "41.8986", lon: "12.4769" },
};

test("shows places by name, corrects guessed pins and navigates to the place itself", async ({
  page,
}) => {
  await mockAi(page, { parse: TRIP });
  await page.route("https://nominatim.openstreetmap.org/**", (route) => {
    const name = new URL(route.request().url()).searchParams.get("q")!.split(",")[0];
    const place = REAL_PLACES[name];
    return route.fulfill({
      json: place ? [{ ...place, name, display_name: `${name}, Rome, Italy` }] : [],
      headers: { "access-control-allow-origin": "*" },
    });
  });

  await page.goto("/");
  await page.getByRole("button", { name: "צור מבנה אפליקציה ראשוני" }).click();
  await page.getByRole("button", { name: "דלג, המשך לסוכן" }).click();
  await page.getByRole("button", { name: "תצוגה מקדימה של האפליקציה" }).click();
  const app = page.getByRole("dialog", { name: "תצוגה מקדימה של האפליקציה" });

  const query = async (name: string, key: string) =>
    new URL((await app.getByRole("link", { name }).getAttribute("href"))!).searchParams.get(key);
  expect(await query("ניווט ל-ביקור בקולוסיאום ב-Google Maps", "destination")).toBe(
    "Colosseum, Rome, Italy",
  );
  // Until the pin is confirmed, Waze looks the place up instead of trusting a guess.
  expect(await query("ניווט ל-ביקור בקולוסיאום ב-Waze", "q")).toBe("Colosseum, Rome, Italy");

  await app.getByRole("button", { name: "מפה", exact: true }).click();
  const label = app.getByRole("tooltip").filter({ hasText: "הפנתיאון" });
  await expect(label).toBeVisible();
  // The name sits centred under its own pin, in a right-to-left page too.
  const centerX = async (target: Locator) => {
    const box = (await target.boundingBox())!;
    return box.x + box.width / 2;
  };
  const pin = app.locator(".leaflet-marker-icon").nth(1);
  expect(Math.abs((await centerX(label)) - (await centerX(pin)))).toBeLessThan(3);

  await app.getByRole("button", { name: "מציאת המיקום המדויק" }).click();
  await expect(app.getByText(/עודכנו 2 מיקומים.*לא נמצאו: ארוחת צהריים/)).toBeVisible({
    timeout: 15_000,
  });

  await app.locator(".leaflet-marker-icon").first().click();
  expect(await query("ניווט ל-ביקור בקולוסיאום ב-Waze", "ll")).toBe("41.8902,12.4922");
});

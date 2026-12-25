import { expect, test } from "@playwright/test";
import { mockAi } from "./mockAi";

const stop = (id: string, title: string, lat: number, lng: number) => ({
  id,
  time: "10:00",
  title,
  desc: "",
  type: "attraction",
  map_coordinates: { lat, lng },
  place_name: `${title}, Rome, Italy`,
});

const TRIP = {
  title: "רומא",
  dates: "",
  days: [
    { dayNum: 1, activities: [stop("a", "קולוסיאום", 41.8902, 12.4922)] },
    {
      dayNum: 2,
      activities: [stop("b", "ותיקן", 41.9022, 12.4539), stop("c", "פנתיאון", 41.8986, 12.4769)],
    },
  ],
};

test("shows the whole trip by day, and what is closest to the traveller", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 41.8986, longitude: 12.477, accuracy: 30 });
  await mockAi(page, { parse: TRIP });
  await page.goto("/");
  await page.getByRole("button", { name: "צור מבנה אפליקציה ראשוני" }).click();
  await page.getByRole("button", { name: "דלג, המשך לסוכן" }).click();
  await page.getByRole("button", { name: "תצוגה מקדימה של האפליקציה" }).click();
  const app = page.getByRole("dialog", { name: "תצוגה מקדימה של האפליקציה" });
  await app.getByRole("button", { name: "מפה", exact: true }).click();
  await expect(app.locator(".leaflet-marker-icon")).toHaveCount(1);

  await app.getByRole("button", { name: "כל הטיול" }).click();
  await expect(app.locator(".leaflet-marker-icon")).toHaveCount(3);
  await expect(app.getByRole("tooltip").filter({ hasText: "קולוסיאום" })).toBeVisible();

  await app.getByRole("button", { name: "איפה אני?" }).click();
  const nearby = app.getByRole("list", { name: "הכי קרוב אליי, בקו אווירי" });
  await expect(nearby.getByRole("link").first()).toHaveAccessibleName(
    "ניווט ל-פנתיאון ב-Google Maps",
  );

  await app.getByRole("button", { name: "פתיחת המפה של יום 2" }).click();
  await expect(app.locator(".leaflet-marker-icon")).toHaveCount(2);
  await expect(app.getByRole("tab", { name: "יום 2" })).toHaveAttribute("aria-selected", "true");
});

import { expect, test } from "@playwright/test";

const PLACE = {
  lat: "41.8902",
  lon: "12.4922",
  name: "קולוסיאום",
  display_name: "קולוסיאום, רומא, איטליה",
};

test("builds a trip by hand: search a place, move it to another day, delete and undo", async ({
  page,
  isMobile,
}) => {
  await page.route("https://nominatim.openstreetmap.org/**", (route) =>
    route.fulfill({ json: [PLACE], headers: { "access-control-allow-origin": "*" } }),
  );
  await page.goto("/");

  await page.getByRole("button", { name: "בניית טיול ידנית, בלי AI" }).click();
  await page.getByLabel("שם הטיול").fill("רומא");
  await page.getByLabel("תאריך התחלה").fill("2030-05-01");
  await page.getByLabel("כמה ימים?").fill("3");
  await page.getByRole("button", { name: "יצירת הטיול" }).click();

  // On a phone the app opens full-screen; on desktop it is the live preview.
  const app = isMobile ? page.getByRole("dialog") : page.locator(".pdf-frame");
  await expect(app.getByText("01/05/2030 - 03/05/2030")).toBeVisible();
  await expect(app.getByRole("tab")).toHaveCount(3);

  await app.getByRole("button", { name: "הוספת פעילות ליום זה" }).click();
  await app.getByPlaceholder("שם הפעילות").fill("קולוסיאום");
  await app.getByRole("button", { name: "חיפוש" }).click();
  await app.getByRole("button", { name: /קולוסיאום, רומא/ }).click();
  await expect(app.locator(".leaflet-marker-icon")).toBeVisible();
  await app.getByRole("button", { name: "הוספה", exact: true }).click();
  const mapLink = app.getByRole("link", { name: "פתיחת המיקום ב-Google Maps" });
  const mapUrl = new URL((await mapLink.getAttribute("href"))!);
  expect(mapUrl.searchParams.get("query")).toBe(PLACE.display_name);

  await app.getByRole("button", { name: "סידור הפעילות" }).click();
  await app.getByRole("combobox", { name: "העברה ליום אחר…" }).selectOption({ label: "יום 3" });
  await expect(app.getByRole("heading", { name: "קולוסיאום" })).toBeHidden();
  await app.getByRole("tab", { name: "יום 3" }).click();
  await expect(app.getByRole("heading", { name: "קולוסיאום" })).toBeVisible();

  await app.getByRole("button", { name: "מחיקת פעילות" }).click();
  await expect(app.getByRole("heading", { name: "קולוסיאום" })).toBeHidden();
  await app.getByRole("button", { name: "ביטול הפעולה" }).click();
  await expect(app.getByRole("heading", { name: "קולוסיאום" })).toBeVisible();
});

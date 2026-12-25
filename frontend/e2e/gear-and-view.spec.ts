import { expect, test } from "@playwright/test";

test("fills a packing list, says who brings what, and remembers a personal view", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "בניית טיול ידנית, בלי AI" }).click();
  await page.getByLabel("שם הטיול").fill("אילת");
  await page.getByLabel("כמה ימים?").fill("2");
  await page.getByRole("button", { name: "יצירת הטיול" }).click();
  const app = page.getByRole("dialog", { name: "תצוגה מקדימה של האפליקציה" });
  if (!(await app.isVisible()))
    await page.getByRole("button", { name: "תצוגה מקדימה של האפליקציה" }).click();

  await app.getByRole("button", { name: "מה לוקחים" }).click();
  await app.getByRole("button", { name: "רשימה מוכנה" }).click();
  await app.getByRole("button", { name: /^ים/ }).click();
  await expect(app.getByRole("checkbox", { name: "בגד ים" })).toBeVisible();
  await expect(app.getByRole("button", { name: "ים", exact: true })).toBeDisabled();

  await app.getByRole("button", { name: "עריכת הפריט מגבת" }).click();
  await app.getByLabel("מי מביא?").fill("דנה");
  await app.getByRole("button", { name: "שמירה" }).click();
  await expect(app.getByRole("listitem").filter({ hasText: "מגבת" })).toContainText("דנה");

  await app.getByRole("button", { name: "התאמת התצוגה שלי" }).click();
  const view = app.getByRole("region", { name: "התאמת התצוגה שלי" });
  await view.getByRole("checkbox", { name: "צ'אט AI" }).uncheck();
  await view.getByRole("button", { name: "הזזת מפה קדימה" }).click();
  await expect(app.getByRole("button", { name: "צ'אט AI", exact: true })).toBeHidden();

  await page.reload();
  await page.getByRole("button", { name: "שחזור" }).click();
  if (!(await app.isVisible()))
    await page.getByRole("button", { name: "תצוגה מקדימה של האפליקציה" }).click();
  await expect(app.getByRole("button", { name: "כסף", exact: true })).toBeVisible();
  await expect(app.getByRole("button", { name: "צ'אט AI", exact: true })).toBeHidden();
});

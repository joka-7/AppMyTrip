import { expect, test } from "@playwright/test";

test("tracks spending: a budget, a foreign currency, splitting and undo", async ({
  page,
  isMobile,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "בניית טיול ידנית, בלי AI" }).click();
  await page.getByLabel("שם הטיול").fill("רומא");
  await page.getByLabel("כמה ימים?").fill("3");
  await page.getByRole("button", { name: "יצירת הטיול" }).click();

  const app = isMobile ? page.getByRole("dialog") : page.locator(".pdf-frame");
  await app.getByRole("button", { name: "כסף", exact: true }).click();

  for (const name of ["דנה", "יואב"]) {
    await app.getByLabel("שם", { exact: true }).fill(name);
    await app.getByRole("button", { name: "הוספה", exact: true }).click();
  }
  await app.getByLabel(/תקציב לטיול/).fill("1000");

  await app.getByRole("button", { name: "הוספת הוצאה" }).click();
  await app.getByLabel("סכום").fill("50");
  await app.getByRole("combobox", { name: "מטבע" }).selectOption("€");
  await app.getByLabel("על מה?").fill("ארוחת ערב");
  await app.getByRole("combobox", { name: "מי שילם?" }).selectOption({ label: "דנה" });
  await app.getByRole("button", { name: "שמירה" }).click();

  await expect(app.getByText(/הוצאות ב-€ לא נספרות/)).toBeVisible();
  await app.getByLabel("שער € ל-₪").fill("4");
  await expect(app.getByText("800 ₪")).toBeVisible();

  const settle = app.getByRole("heading", { name: "מי מעביר למי" }).locator("..");
  await expect(settle.getByRole("listitem")).toContainText(/יואב.*דנה.*100 ₪/);

  await app.getByRole("button", { name: "מחיקת ההוצאה: ארוחת ערב" }).click();
  await expect(app.getByRole("button", { name: /עריכת ההוצאה/ })).toBeHidden();
  await app.getByRole("button", { name: "ביטול הפעולה" }).click();
  await expect(app.getByRole("button", { name: /עריכת ההוצאה/ })).toBeVisible();
});

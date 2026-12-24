import { expect, test, type Locator, type Page } from "@playwright/test";
import { MockDrive } from "./mockDrive";

const SAVED = "נשמר ב-Drive";

async function createTrip(page: Page, title: string): Promise<void> {
  await page.getByRole("button", { name: "בניית טיול ידנית, בלי AI" }).click();
  await page.getByLabel("שם הטיול").fill(title);
  await page.getByLabel("כמה ימים?").fill("2");
  await page.getByRole("button", { name: "יצירת הטיול" }).click();
}

async function openTrip(page: Page, title: string): Promise<void> {
  await page.getByRole("button", { name: "הטיולים שלי" }).click();
  await page.getByRole("button", { name: title }).first().click();
  await expect(page.getByText("שלב 4 מתוך 4")).toBeVisible();
}

/** The app itself: full-screen on a phone, the live preview on desktop. */
async function openApp(page: Page, isMobile: boolean): Promise<Locator> {
  if (!isMobile) return page.locator(".pdf-frame");
  const app = page.getByRole("dialog");
  if (!(await app.isVisible()))
    await page.getByRole("button", { name: "תצוגה מקדימה של האפליקציה" }).click();
  return app;
}

async function addActivity(app: Locator, title: string): Promise<void> {
  await app.getByRole("button", { name: "הוספת פעילות ליום זה" }).click();
  await app.getByPlaceholder("שם הפעילות").fill(title);
  await app.getByRole("button", { name: "הוספה", exact: true }).click();
  await expect(app.getByRole("heading", { name: title })).toBeVisible();
}

test("saves edits on its own, and asks before overwriting another device's version", async ({
  browser,
  isMobile,
}, testInfo) => {
  const drive = new MockDrive();
  const [first, second] = await Promise.all(
    [1, 2].map(async () => {
      const context = await browser.newContext({ ...testInfo.project.use });
      await drive.connect(context);
      return context.newPage();
    }),
  );
  if (!first || !second) throw new Error("No pages.");

  await first.goto("/");
  await createTrip(first, "רומא");
  if (isMobile) await first.getByRole("button", { name: "חזרה" }).first().click();
  await expect(first.getByText("שמור רק במכשיר הזה")).toBeVisible();
  await first.getByRole("button", { name: "Traveler" }).click();
  await first.getByRole("button", { name: "שמירה", exact: true }).click();
  await expect(first.getByText("הטיול נשמר בחשבונכם.")).toBeVisible();
  await first.keyboard.press("Escape");

  await second.goto("/");
  await openTrip(second, "רומא");
  const secondApp = await openApp(second, isMobile);
  await addActivity(secondApp, "קולוסיאום");
  await expect(second.getByText(SAVED).last()).toBeVisible({ timeout: 10_000 });

  // Closing the trips list must not knock the wizard back to step 1.
  await expect(second.getByText("שלב 4 מתוך 4")).toBeAttached();

  const firstApp = await openApp(first, isMobile);
  await addActivity(firstApp, "ותיקן");
  const question = first.getByRole("alertdialog", { name: "הטיול השתנה במקום אחר" });
  await expect(question).toBeVisible({ timeout: 10_000 });
  await question.getByRole("button", { name: "טעינת הגרסה מ-Drive" }).click();
  await expect(question).toBeHidden();
  await expect(firstApp.getByRole("heading", { name: "קולוסיאום" })).toBeVisible();
  await expect(firstApp.getByRole("heading", { name: "ותיקן" })).toBeHidden();

  // Back in step, the next edit saves without another question.
  await addActivity(firstApp, "פנתיאון");
  await expect(first.getByText(SAVED).last()).toBeVisible({ timeout: 10_000 });
  await expect(question).toBeHidden();
});

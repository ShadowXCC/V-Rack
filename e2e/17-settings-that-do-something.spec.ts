import path from "node:path";
import { expect, test } from "@playwright/test";

/**
 * Settings that were editable, stored, round-tripped through a backup — and read
 * by nothing.
 *
 * `defaultTheme` had a dropdown and no consumer, so a first visit was dark
 * whatever the hoster picked. `kioskIdleMs` was in the database and the lab file
 * with no reader and no field, so a wall display never started itself, and the
 * `kiosk=1` the tour writes into the URL on every tick was never read back.
 * `importLab`'s `applySettings` was fully implemented and hardcoded false.
 * `summarizeContent` existed for an import summary that did not exist, so
 * replacing the whole lab took one click and told you nothing.
 */

const USERNAME = "e2e-admin";
const PASSWORD = "an-adequately-long-passphrase";

test.describe.configure({ mode: "serial" });

test.beforeEach(async ({ page }) => {
  await page.goto("/admin/login");

  if (page.url().includes("/admin/login")) {
    await page.fill("#username", USERNAME);
    await page.fill("#password", PASSWORD);
    await page.getByRole("button", { name: /sign in/i }).click();
  }

  await expect(page).toHaveURL(/\/admin$/, { timeout: 30_000 });
});

test("the default theme decides a first visit", async ({ page, browser }) => {
  await page.goto("/admin/settings");
  await page.selectOption("#s-theme", "light");
  await page.getByRole("button", { name: /^Save settings$/ }).click();

  // A visitor with no theme cookie of their own.
  const fresh = await browser.newContext();
  const visitor = await fresh.newPage();
  await visitor.goto("/");
  await expect(visitor.locator("html")).toHaveAttribute("data-theme", "light");
  await fresh.close();

  await page.goto("/admin/settings");
  await page.selectOption("#s-theme", "dark");
  await page.getByRole("button", { name: /^Save settings$/ }).click();

  const second = await browser.newContext();
  const other = await second.newPage();
  await other.goto("/");
  await expect(other.locator("html")).toHaveAttribute("data-theme", "dark");
  await second.close();
});

test("a visitor's own choice still beats the default", async ({
  page,
  browser,
}) => {
  await page.goto("/admin/settings");
  await page.selectOption("#s-theme", "dark");
  await page.getByRole("button", { name: /^Save settings$/ }).click();

  const context = await browser.newContext();
  const visitor = await context.newPage();
  await visitor.goto("/");
  await visitor
    .getByRole("button", { name: /Switch to light theme/i })
    .first()
    .click();
  await expect(visitor.locator("html")).toHaveAttribute("data-theme", "light");

  // Still light on the next page load: the cookie is checked before the setting.
  await visitor.goto("/stats");
  await expect(visitor.locator("html")).toHaveAttribute("data-theme", "light");
  await context.close();
});

test("the kiosk tour has an idle setting, and resumes from a link", async ({
  page,
}) => {
  await page.goto("/admin/settings");

  // Set rather than toggled: the demo lab seeds kiosk mode on, so a blind click
  // would turn it off and hide the fields this test is about.
  const kiosk = page.getByRole("switch", { name: /auto-touring kiosk/i });
  if ((await kiosk.getAttribute("aria-checked")) !== "true") {
    await kiosk.click();
  }

  await expect(page.locator("#s-idle")).toBeVisible();
  await page.fill("#s-idle", "0");
  await page.getByRole("button", { name: /^Save settings$/ }).click();

  // A shared kiosk URL comes back touring rather than stopped.
  await page.goto("/?kiosk=1");
  await expect(page.getByRole("button", { name: /Stop tour/i })).toBeVisible();
});

/**
 * Export the lab, then hand the file back to the importer.
 *
 * Saved under its real name: a download's temporary path has no extension, and
 * the confirmation names the file it is about to apply.
 */
async function exportThenOffer(
  page: import("@playwright/test").Page,
  testInfo: import("@playwright/test").TestInfo,
) {
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: /Export a backup/i }).click();
  const file = await download;
  const saved = path.join(testInfo.outputDir, file.suggestedFilename());
  await file.saveAs(saved);
  await page.locator('input[accept*="json"]').setInputFiles(saved);
  return file.suggestedFilename();
}

test("an import says what it will do before it does it", async ({
  page,
}, testInfo) => {
  await page.goto("/admin/settings");
  await exportThenOffer(page, testInfo);

  await expect(page.getByText(/^Import .*\.json\?$/)).toBeVisible();
  await expect(page.getByText(/This replaces the lab that is here now/)).toBeVisible();
  await expect(page.getByText(/internet connections/)).toBeVisible();
  // The switch that was hardcoded off with no control.
  await expect(
    page.getByRole("switch", { name: /Also restore the site settings/i }),
  ).toBeVisible();

  // And it can be called off without touching anything.
  await page.getByRole("button", { name: /^Cancel$/ }).click();
  await expect(page.getByText(/This replaces the lab that is here now/)).toHaveCount(0);
});

test("confirming the import applies it", async ({ page }, testInfo) => {
  await page.goto("/admin/settings");
  await exportThenOffer(page, testInfo);

  await page.getByRole("button", { name: /^Replace the lab$/ }).click();

  await expect(page.getByText(/^Imported \d+ racks and \d+ devices/)).toBeVisible({
    timeout: 30_000,
  });
});

import { expect, test } from "@playwright/test";

/**
 * Fields that had a column, a masking rule and nothing that could fill them.
 *
 * `priceCents` was validated and written by `saveDevice` but had no input, and
 * the `investedCents` total it feeds was computed and rendered nowhere.
 * `purchasedAt` and `warrantyUntil` were absent from `deviceInput` entirely,
 * while `hidePurchaseDates` sat in the settings guarding them. `devices.imageId`
 * had a column, a relation and an import path, but only racks ever had a picker.
 * `media.altText` was read by the upload route and sent by nobody.
 *
 * Racks had none of these at all: no vendor, model, price or purchase date.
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

async function openDevice(page: import("@playwright/test").Page) {
  await page.goto("/admin/racks/r-main");
  await page.getByRole("button", { name: /^Core switch,/ }).click();
}

/**
 * Force a visibility switch either way and save.
 *
 * Set rather than toggled, and never assumed: the suite shares one instance, so
 * an earlier spec may already have changed whichever switch this test cares
 * about.
 */
async function setHidden(
  page: import("@playwright/test").Page,
  name: RegExp,
  hidden: boolean,
) {
  await page.goto("/admin/settings");
  const toggle = page.getByRole("switch", { name });
  if ((await toggle.getAttribute("aria-checked")) !== String(hidden)) {
    await toggle.click();
    await page.getByRole("button", { name: /^Save visibility$/ }).click();
    await expect(toggle).toHaveAttribute("aria-checked", String(hidden));
  }
}

test("a device records what it cost and when it was bought", async ({
  page,
}) => {
  await openDevice(page);

  await page.fill("#d-price", "129900");
  await page.fill("#d-bought", "2023-04-11");
  await page.fill("#d-warranty", "2026-04-11");
  await page.getByRole("button", { name: /^Save$/ }).click();

  await openDevice(page);
  await expect(page.locator("#d-price")).toHaveValue("129900");
  await expect(page.locator("#d-bought")).toHaveValue("2023-04-11");
  await expect(page.locator("#d-warranty")).toHaveValue("2026-04-11");
});

test("hiding costs withholds the invested total", async ({ page }) => {
  await setHidden(page, /Hide prices and running costs/i, true);

  await page.goto("/stats");
  await expect(page.getByText(/^Invested$/)).toHaveCount(0);
});

test("showing costs reveals it", async ({ page }) => {
  await setHidden(page, /Hide prices and running costs/i, false);

  await page.goto("/stats");
  await expect(page.getByText(/^Invested$/)).toBeVisible();
});

test("purchase dates show unless they are hidden", async ({ page }) => {
  await setHidden(page, /Hide purchase dates/i, false);

  await page.goto("/?sel=device:d-switch");
  const panel = page.getByRole("complementary");
  await expect(panel).toContainText("Ownership");
  await expect(panel).toContainText("Warranty until");

  await setHidden(page, /Hide purchase dates/i, true);

  await page.goto("/?sel=device:d-switch");
  await expect(page.getByRole("complementary")).not.toContainText("Ownership");
});

async function openRackSettings(
  page: import("@playwright/test").Page,
  id: string,
) {
  await page.goto(`/admin/racks/${id}`);
  await page.getByRole("tab", { name: "Settings" }).click();
}

test("a rack records its make, frame and what it cost", async ({ page }) => {
  await openRackSettings(page, "r-main");

  await page.fill("#r-vendor", "StarTech");
  await page.fill("#r-model", "4POSTRACK25U");
  await page.selectOption("#r-frame", "4-post");
  await page.fill("#r-price", "24900");
  await page.fill("#r-bought", "2022-09-01");
  await page.getByRole("button", { name: /^Save rack$/ }).click();
  await expect(page.getByText(/Some fields need fixing/i)).toHaveCount(0);

  await openRackSettings(page, "r-main");
  await expect(page.locator("#r-vendor")).toHaveValue("StarTech");
  await expect(page.locator("#r-model")).toHaveValue("4POSTRACK25U");
  await expect(page.locator("#r-frame")).toHaveValue("4-post");
  await expect(page.locator("#r-price")).toHaveValue("24900");
  await expect(page.locator("#r-bought")).toHaveValue("2022-09-01");
});

test("a visitor sees a rack's make, and its purchase date only if allowed", async ({
  page,
}) => {
  await setHidden(page, /Hide purchase dates/i, false);

  await page.goto("/?sel=rack:r-main");
  const panel = page.getByRole("complementary");
  await expect(panel).toContainText("StarTech 4POSTRACK25U");
  await expect(panel).toContainText("Open frame, 4-post");
  await expect(panel).toContainText("Ownership");

  await setHidden(page, /Hide purchase dates/i, true);

  await page.goto("/?sel=rack:r-main");
  await expect(page.getByRole("complementary")).not.toContainText("Ownership");
});

test("only a rack has a frame, and a rack's top has no make", async ({
  page,
}) => {
  await openRackSettings(page, "r-cloud");
  await expect(page.locator("#r-vendor")).toBeVisible();
  await expect(page.locator("#r-frame")).toHaveCount(0);

  await openRackSettings(page, "r-main-top");
  await expect(page.locator("#r-name")).toBeVisible();
  await expect(page.locator("#r-vendor")).toHaveCount(0);
});

test("a device can be photographed, not just a rack", async ({ page }) => {
  await openDevice(page);

  // The picker exists at all, which it did not before.
  await expect(
    page.getByRole("button", { name: /Upload a photo/i }),
  ).toBeVisible();
  await expect(
    page.getByRole("textbox", { name: /Description of the picture/i }),
  ).toBeVisible();
});

test("an uploaded picture can be described", async ({ page }) => {
  await page.goto("/admin/media");

  // A tiny solid PNG is enough: the point is the description, not the picture.
  // sharp re-encodes whatever arrives, so this lands as a real stored image.
  await page.locator('input[type="file"]').setInputFiles({
    name: "rack.png",
    mimeType: "image/png",
    buffer: Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAEUlEQVQImWM4ISeHFTEMLQkAkL9BAaxyLUcAAAAASUVORK5CYII=",
      "base64",
    ),
  });

  const description = page
    .getByRole("textbox", { name: /^Description of / })
    .first();
  await expect(description).toBeVisible({ timeout: 15_000 });

  await description.fill("The main rack, front, doors open");
  await description.blur();

  await page.reload();
  await expect(
    page.getByRole("textbox", { name: /^Description of / }).first(),
  ).toHaveValue("The main rack, front, doors open");
});

import { expect, test } from "@playwright/test";

/**
 * Correcting a port or a cable instead of replacing it.
 *
 * `savePort` and `saveCable` both had working update branches that no client
 * ever reached: the editor offered a trash button and nothing else, so fixing a
 * mistyped port label meant deleting the port — which takes its cable with it.
 * `saveCable` also accepted a label, a colour and a visibility flag that
 * `connect()` never sent, and `CableLayer` honoured a per-cable colour that both
 * call sites hardcoded to null.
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

test("a port can be renamed without unplugging it", async ({ page }) => {
  await page.goto("/admin/cabling/network?device=d-switch&tab=ports");

  // A patched port, so the cable is what is at stake.
  const patched = page
    .locator("li")
    .filter({ hasText: "→" })
    .first();
  const before = (await patched.locator("span").first().textContent())!.trim();
  const cablesBefore = await page
    .getByRole("tab", { name: /^Cables/ })
    .textContent();

  await patched.getByRole("button", { name: /^Edit port / }).click();
  await page.fill("#np-label", `${before}x`);
  await page.getByRole("button", { name: /^Save port$/ }).click();

  await expect(
    page.locator("li").filter({ hasText: `${before}x` }).first(),
  ).toContainText("→");

  // The cable count is unchanged, which is the whole point.
  await expect(page.getByRole("tab", { name: /^Cables/ })).toHaveText(
    cablesBefore!,
  );
});

test("a port's group and uplink flag can finally be set", async ({ page }) => {
  await page.goto("/admin/cabling/network?device=d-switch&tab=ports");

  const row = page.locator("li").filter({ hasText: "→" }).first();
  await row.getByRole("button", { name: /^Edit port / }).click();

  await page.fill("#np-group", "Management");
  await page.getByRole("checkbox", { name: /^Uplink$/ }).check();
  await page.fill("#np-notes", "Goes to the loft switch.");
  await page.getByRole("button", { name: /^Save port$/ }).click();

  const updated = page.locator("li").filter({ hasText: "Management" }).first();
  await expect(updated).toContainText("Management");
  await expect(updated).toContainText("Uplink");
});

test("a cable takes a label and a colour, and keeps them", async ({ page }) => {
  await page.goto("/admin/cabling/network?device=d-switch");

  await page
    .locator("li")
    .filter({ has: page.getByRole("button", { name: /^Edit the cable from / }) })
    .first()
    .getByRole("button", { name: /^Edit the cable from / })
    .click();

  await page.getByLabel("Label", { exact: true }).fill("Run 14");
  await page.getByLabel("Colour", { exact: true }).fill("#ff8800");
  await page.getByLabel("Notes", { exact: true }).fill("Through the wall.");
  await page.getByRole("button", { name: /^Save cable$/ }).click();

  await expect(page.getByText("Run 14")).toBeVisible();

  // Reopening shows what was stored rather than a fresh default.
  await page
    .locator("li")
    .filter({ hasText: "Run 14" })
    .first()
    .getByRole("button", { name: /^Edit the cable from / })
    .click();
  await expect(page.getByLabel("Label", { exact: true })).toHaveValue("Run 14");
  await expect(page.getByLabel("Colour", { exact: true })).toHaveValue("#ff8800");
  await expect(page.getByLabel("Notes", { exact: true })).toHaveValue("Through the wall.");
});

test("a cable can be hidden from visitors", async ({ page }) => {
  await page.goto("/admin/cabling/network?device=d-switch");

  await page
    .locator("li")
    .filter({ hasText: "Run 14" })
    .first()
    .getByRole("button", { name: /^Edit the cable from / })
    .click();
  await page
    .getByRole("checkbox", { name: /Show on the public site/i })
    .uncheck();
  await page.getByRole("button", { name: /^Save cable$/ }).click();

  await expect(
    page.locator("li").filter({ hasText: "Run 14" }).first(),
  ).toContainText("Hidden");
});

import { expect, test } from "@playwright/test";

/**
 * Telling the hoster what went wrong, and where.
 *
 * `adminAction` builds a per-field error map on every zod failure and returns it
 * beside the message. Each editor had grown its own `run()` helper that narrowed
 * the failure to `{ ok: false; error }` and threw the map away, so any validation
 * problem anywhere in the config tool said "Some fields need fixing." and left
 * you to work out which. `DeviceInspector` even had an `error` prop, rendered and
 * always passed `null`.
 *
 * And a rack's purpose and a device's note are Markdown — both forms say so, and
 * `lib/markdown.ts` names them — but the panel showed them as plain text.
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

test("a rack form says which field it objects to", async ({ page }) => {
  await page.goto("/admin/racks/r-main");
  await page.getByRole("tab", { name: "Settings" }).click();

  // A width of zero: the schema wants a positive number, and nothing on the
  // client stops it — which is exactly where a field error earns its keep. A
  // blank name cannot be used for this, because the save button already
  // refuses one.
  await page.fill("#r-w", "0");
  await page.getByRole("button", { name: /^Save rack$/ }).click();

  // The generic message, as before.
  await expect(page.getByText(/Some fields need fixing/i)).toBeVisible();

  // And now the reason, beside the field it belongs to rather than nowhere.
  const width = page.locator("#r-w").locator("xpath=..");
  await expect(width).toContainText(/greater than 0|Too small|positive/i);
});

test("a device form shows the message in the inspector, not far away", async ({
  page,
}) => {
  await page.goto("/admin/racks/r-main");
  await page.getByRole("button", { name: /^Core switch,/ }).click();

  // Past the schema's ceiling for a single device's draw.
  await page.fill("#d-idle", "99999");
  await page.getByRole("button", { name: /^Save$/ }).click();

  // The inspector's own notice, whose prop was rendered and always null.
  await expect(page.getByText(/Some fields need fixing/i)).toBeVisible();
  const idle = page.locator("#d-idle").locator("xpath=..");
  await expect(idle).toContainText(/less than|Too big|20000/i);
});

/**
 * Even with that fixed, only three device fields showed their message, and a
 * spec's never could: the error map kept only the first segment of each path,
 * so every spec problem landed under `specs`. The tab that holds the problem is
 * now marked, since the Save button is shared by all of them.
 */
test("a spec problem is flagged on the Specs tab and beside its field", async ({
  page,
}) => {
  await page.goto("/admin/racks/r-main");
  await page.getByRole("button", { name: /^Core switch,/ }).click();

  // A PoE budget of nothing: the schema wants more than zero. Saved from
  // Details, so the problem is on a tab nobody is looking at.
  await page.getByRole("tab", { name: /^Specs/ }).click();
  await page.fill("#net-poe", "0");
  await page.getByRole("tab", { name: /^Details/ }).click();
  await page.getByRole("button", { name: /^Save$/ }).click();

  await expect(page.getByText(/Some fields need fixing/i)).toBeVisible();
  await expect(
    page.getByRole("tab", { name: "Specs (needs fixing)" }),
  ).toBeVisible();
  await expect(page.getByRole("tab", { name: "Details", exact: true })).toBeVisible();

  await page.getByRole("tab", { name: /^Specs/ }).click();
  const poe = page.locator("#net-poe").locator("xpath=..");
  await expect(poe).toContainText(/greater than 0/i);
});

test("a details problem is flagged on the Details tab", async ({ page }) => {
  await page.goto("/admin/racks/r-main");
  await page.getByRole("button", { name: /^Core switch,/ }).click();

  // Half a cent: the price is in cents, so it has to be whole.
  await page.fill("#d-price", "12.5");
  await page.getByRole("button", { name: /^Save$/ }).click();

  await expect(
    page.getByRole("tab", { name: "Details (needs fixing)" }),
  ).toBeVisible();
  await expect(page.getByRole("tab", { name: "Specs", exact: true })).toBeVisible();
  const price = page.locator("#d-price").locator("xpath=..");
  await expect(price).toContainText(/whole number/i);
});

test("a rack's purpose is rendered as Markdown for visitors", async ({
  page,
}) => {
  await page.goto("/admin/racks/r-main");
  await page.getByRole("tab", { name: "Settings" }).click();
  await page.fill("#r-w", "");
  await page.fill(
    "#r-purpose",
    "The **core** of the lab.\n\n- routing\n- switching",
  );
  await page.getByRole("button", { name: /^Save rack$/ }).click();
  await expect(page.getByText(/Some fields need fixing/i)).toHaveCount(0);

  await page.goto("/?sel=rack:r-main");
  const panel = page.getByRole("complementary");
  // Markdown, not the asterisks and hyphens as typed.
  await expect(panel.locator("strong", { hasText: "core" })).toBeVisible();
  await expect(panel.locator("li", { hasText: "routing" })).toBeVisible();
  await expect(panel).not.toContainText("**core**");
});

test("a device's note is rendered too", async ({ page }) => {
  await page.goto("/admin/racks/r-main");
  await page.getByRole("button", { name: /^Core switch,/ }).click();
  await page.fill("#d-notes", "Uplinks to the *loft* switch.");
  await page.getByRole("button", { name: /^Save$/ }).click();

  await page.goto("/?sel=device:d-switch");
  const panel = page.getByRole("complementary");
  await expect(panel.locator("em", { hasText: "loft" })).toBeVisible();
  await expect(panel).not.toContainText("*loft*");
});

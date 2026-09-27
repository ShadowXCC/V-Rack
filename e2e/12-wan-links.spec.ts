import { expect, test } from "@playwright/test";

/**
 * Internet connections.
 *
 * The table, the topology panel, the detail pane and the stats roll-up were all
 * built before there was any way to create one — a WAN link could only arrive by
 * importing a file or seeding the demo. What matters here is that the form
 * reaches the public pages, that a handoff port cannot be claimed twice, and
 * that the monthly bill obeys the privacy settings the way the rest of the lab
 * does.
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

test("a connection can be recorded and reaches the public topology", async ({
  page,
}) => {
  await page.goto("/admin/cabling/network");

  await page.getByRole("button", { name: /Add a connection/i }).click();
  await page.fill("#w-name", "Backup LTE");
  await page.fill("#w-provider", "Acme Mobile");
  await page.fill("#w-down", "120");
  await page.fill("#w-up", "25");
  await page.fill("#w-cost", "1999");
  await page.selectOption("#w-medium", "wireless");
  await page.getByRole("button", { name: /^Add connection$/ }).click();

  const row = page.locator("li", { hasText: "Backup LTE" }).first();
  await expect(row).toContainText("Acme Mobile");
  await expect(row).toContainText("120");

  // Scoped to the panel: the name also appears on the map's node labels, so an
  // unscoped match is ambiguous rather than wrong.
  await page.goto("/topology");
  const panel = page
    .locator("div")
    .filter({ has: page.getByRole("heading", { name: "Internet connections" }) })
    .last();
  await expect(panel.getByText("Backup LTE")).toBeVisible();
  // The provider is hidden from visitors until the hoster switches it on.
  await expect(panel).not.toContainText("Acme Mobile");
});

test("it can be corrected rather than deleted and re-made", async ({ page }) => {
  await page.goto("/admin/cabling/network");

  await page.getByRole("button", { name: "Edit Backup LTE" }).click();
  await page.fill("#w-name", "Backup LTE 5G");
  await page.getByRole("button", { name: /^Save changes$/ }).click();

  await expect(
    page.locator("li", { hasText: "Backup LTE 5G" }).first(),
  ).toBeVisible();
});

test("two connections cannot hand off to the same port", async ({ page }) => {
  await page.goto("/admin/cabling/network");

  // The demo's fibre line already lands on the gateway's first port.
  await page.getByRole("button", { name: /Add a connection/i }).click();
  await page.fill("#w-name", "Clashing line");
  await page.selectOption("#w-handoff", "d-gateway-p1");
  await page.getByRole("button", { name: /^Add connection$/ }).click();

  await expect(
    page.getByText(/already hands off to that port/i),
  ).toBeVisible();
  // The form stays open with the work still in it, rather than losing it.
  await expect(page.locator("#w-name")).toHaveValue("Clashing line");
});

test("the monthly bill follows the cost setting", async ({ page }) => {
  // Hidden by default: a visitor gets the speeds, not the invoice.
  await page.goto("/stats");
  await expect(page.getByText(/Internet:/)).toBeVisible();
  await expect(page.getByText(/a month/)).toHaveCount(0);

  await page.goto("/admin/settings");
  await page
    .getByRole("switch", { name: /Hide prices and running costs/i })
    .click();
  await page.getByRole("button", { name: /^Save visibility$/ }).click();

  await page.goto("/stats");
  await expect(page.getByText(/a month/)).toBeVisible();
});

test("a connection can be deleted", async ({ page }) => {
  await page.goto("/admin/cabling/network");

  await page.getByRole("button", { name: "Delete Backup LTE 5G" }).click();
  await page.getByRole("button", { name: /^Delete$/ }).click();

  await expect(page.locator("li", { hasText: "Backup LTE 5G" })).toHaveCount(0);
});

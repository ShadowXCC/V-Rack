import { expect, test } from "@playwright/test";

/**
 * One journey, end to end: a brand new instance is set up, the demo lab is
 * seeded, the public site renders it, a device is edited, and the visibility
 * policy is proven to actually remove data from what a visitor receives.
 */

const USERNAME = "e2e-admin";
const PASSWORD = "an-adequately-long-passphrase";

test.describe.configure({ mode: "serial" });

test("a fresh instance sets itself up and seeds the demo lab", async ({ page }) => {
  await page.goto("/");
  // Nothing is configured, so every public route sends you to the wizard.
  await expect(page).toHaveURL(/\/admin\/setup/);

  await page.fill("#siteTitle", "E2E Lab");
  await page.fill("#username", USERNAME);
  await page.fill("#password", PASSWORD);
  await page.fill("#confirm", PASSWORD);
  await page.getByRole("button", { name: /create account/i }).click();

  await expect(page).toHaveURL(/\/admin$/, { timeout: 30_000 });
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();

  // The demo lab was seeded, so the overview has something to report.
  await expect(page.getByText(/racks/i).first()).toBeVisible();
});

test("the public rack page renders the lab", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL("/");

  await expect(page.getByRole("button", { name: /Main rack/ })).toBeVisible();
  // Devices are real buttons, which is what makes the rack keyboard navigable.
  const devices = page.locator("[data-device-id]");
  await expect(devices.first()).toBeVisible();
  expect(await devices.count()).toBeGreaterThan(5);
});

test("selecting a device opens its details and is linkable", async ({ page }) => {
  await page.goto("/");
  await page.locator('[data-device-id="d-r730"]').first().click();

  // Selection lives in the URL so a panel can be shared.
  await expect(page).toHaveURL(/sel=device/);
  await expect(page.getByRole("heading", { name: "Hypervisor" })).toBeVisible();
  await expect(page.getByText("Proxmox VE")).toBeVisible();
});

test("the rear face shows different hardware and routes power", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "rear", exact: true }).click();

  // The PDU is mounted rear-facing; the patch panel is front-only.
  await expect(page.locator('[data-device-id="d-pdu"]')).toBeVisible();
  await expect(page.locator('[data-device-id="d-patch"]')).toHaveCount(0);

  // ...but the unit it occupies is not drawn as empty. A front-only device
  // leaves a dimmed outline on the rear, so the space reads as taken rather
  // than free. It is a shadow, not the device, hence the separate attribute.
  await expect(page.locator('[data-ghost-id="d-patch"]')).toBeVisible();
});

test("the stats page computes totals and flags an overloaded circuit", async ({
  page,
}) => {
  await page.goto("/stats");
  await expect(page.getByRole("heading", { name: "Lab stats" })).toBeVisible();
  await expect(page.getByText("CPU cores")).toBeVisible();

  // The demo deliberately oversubscribes one bank, and the status is a word,
  // not just a colour.
  await expect(page.getByText("Over capacity").first()).toBeVisible();
});

test("the topology view is built from the cabling", async ({ page }) => {
  await page.goto("/topology");
  await expect(page.getByRole("heading", { name: "Network" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Core switch/ })).toBeVisible();
});

test("serials are absent from what a visitor receives", async ({ page, request }) => {
  await page.goto("/");
  const html = await page.content();
  // Hidden by the default policy — and hidden server-side, so it is not in the
  // markup at all rather than merely not displayed.
  expect(html).not.toContain("DELL-7XK2M93");

  const api = await request.get("/api/public/lab");
  expect(api.ok()).toBeTruthy();
  expect(await api.text()).not.toContain("DELL-7XK2M93");
});

test("signing in and renaming a device persists", async ({ page }) => {
  await page.goto("/admin/login");
  await page.fill("#username", USERNAME);
  await page.fill("#password", PASSWORD);
  await page.getByRole("button", { name: /sign in/i }).click();
  await expect(page).toHaveURL(/\/admin$/, { timeout: 30_000 });

  await page.goto("/admin/racks/r-main");
  await page.locator('[data-device-id="d-r630"]').first().click();

  const field = page.locator("#d-name");
  await expect(field).toBeVisible();
  await field.fill("Renamed by e2e");
  await page.getByRole("button", { name: "Save", exact: true }).click();

  await page.waitForTimeout(2000);
  await page.goto("/");
  await expect(page.getByText("Renamed by e2e")).toBeVisible();
});

test("the admin area refuses an unauthenticated visitor", async ({ browser }) => {
  // A clean context: no session cookie at all.
  const context = await browser.newContext();
  const page = await context.newPage();

  for (const path of ["/admin", "/admin/racks", "/admin/settings", "/admin/security"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/admin\/login/);
  }

  await context.close();
});

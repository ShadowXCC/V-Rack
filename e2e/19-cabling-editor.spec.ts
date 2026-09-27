import { expect, test, type Page } from "@playwright/test";

/**
 * Running cables on the floor.
 *
 * The editor arms a cable, then a click on a device offers its ports — only
 * the ones the cable would physically fit. What matters here is that a run
 * made this way is a real cable, that the rules keep an incompatible pair from
 * ever being offered, that an adapter is offered where one would help, and
 * that the sticky, undo and escape conveniences do what they say.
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

const popover = (page: Page) => page.locator("[data-port-popover]");
const status = (page: Page) => page.locator("aside [aria-live]");

/** Opens a device's ports and picks one, the first that fits unless named. */
async function pickPort(page: Page, deviceId: string, port?: string) {
  await page.locator(`[data-device-id="${deviceId}"]`).first().click();
  const choices = popover(page).locator("button[data-port-choice]");
  await (port ? choices.filter({ hasText: port }) : choices).first().click();
}

test("a run made on the floor is a real cable", async ({ page }) => {
  await page.goto("/admin/cabling");

  await page.fill("#armed-label", "E2E floor run");
  await pickPort(page, "d-lab-switch");
  await expect(status(page)).toContainText("Pick the other end");
  await pickPort(page, "d-r630");
  await expect(page.getByRole("button", { name: "Undo" })).toBeEnabled();

  await page.goto("/admin/cabling/network");
  await expect(
    page.locator("li").filter({ hasText: "E2E floor run" }).first(),
  ).toContainText("Lab switch");
});

test("copper goes straight into an SFP+ cage", async ({ page }) => {
  await page.goto("/admin/cabling");

  await pickPort(page, "d-lab-switch", "SFP+ 1");
  await pickPort(page, "d-r730");
  // Undo only lights up once the save has gone through.
  await expect(page.getByRole("button", { name: "Undo" })).toBeEnabled();
});

test("a DAC is never offered an RJ45 jack", async ({ page }) => {
  await page.goto("/admin/cabling");
  await page.selectOption("#armed-type", "dac");

  await page.locator('[data-device-id="d-r630"]').first().click();
  await expect(popover(page)).toContainText("RJ45 can't take DAC.");
  await expect(
    popover(page).locator("button[data-port-choice]").filter({ hasText: "GbE" }),
  ).toHaveCount(0);
});

test("a DisplayPort output takes HDMI through an adapter", async ({ page }) => {
  await page.goto("/admin/cabling");
  await page.keyboard.press("3");
  await page.selectOption("#armed-type", "hdmi");

  await page.locator('[data-device-id="d-minipc"]').first().click();
  const adapted = popover(page)
    .locator("button[data-port-choice]")
    .filter({ hasText: "DP→HDMI" })
    .first();
  await expect(adapted).toBeVisible();
  await adapted.click();
  await pickPort(page, "d-rack-monitor", "HDMI");
  await expect(page.getByRole("button", { name: "Undo" })).toBeEnabled();

  await page.goto("/admin/cabling/display");
  await expect(
    page.locator("li").filter({ hasText: "backup-target" }).first(),
  ).toContainText("DP→HDMI");
});

test("sticky keeps the cable armed and counts the label on", async ({ page }) => {
  await page.goto("/admin/cabling");
  await page.keyboard.press("s");
  await expect(page.getByRole("button", { name: "Sticky" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );

  await page.fill("#armed-label", "S-01");
  await pickPort(page, "d-lab-switch");
  await pickPort(page, "d-r730");
  await expect(page.locator("#armed-label")).toHaveValue("S-02");
  await expect(page.locator("#armed-type")).toHaveValue("cat6");

  // Undo unplugs it and hands its number back.
  await page.keyboard.press("Control+z");
  await expect(page.locator("#armed-label")).toHaveValue("S-01");
  await expect(page.getByRole("button", { name: "Undo" })).toBeDisabled();
});

test("Escape puts down a half-made cable", async ({ page }) => {
  await page.goto("/admin/cabling");

  await pickPort(page, "d-lab-switch");
  await expect(status(page)).toContainText("Pick the other end");
  await page.keyboard.press("Escape");
  await expect(status(page)).toContainText("Click a device");
});

test("a port with a cable in it can't become something the cable won't fit", async ({
  page,
}) => {
  await page.goto("/admin/cabling/power?device=d-pdu&tab=ports");

  const row = page.locator("li").filter({ hasText: "Bank A 1" }).first();
  await expect(row).toContainText("→");
  await row.getByRole("button", { name: /^Edit port / }).click();
  await page.selectOption("#np-kind", "c14");
  await page.getByRole("button", { name: /^Save port$/ }).click();

  await expect(page.getByText("Unplug its cable first.")).toBeVisible();
});

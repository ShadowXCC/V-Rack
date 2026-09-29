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

/** A run without sticky opens the cable it made, which proves the save landed. */
const connected = (page: Page) =>
  expect(page.getByRole("button", { name: /^Save cable$/ })).toBeVisible();

/**
 * Opens the editor once it is live.
 *
 * The shortcuts are a window listener that only exists after hydration, so a
 * key pressed the moment the page loads can go nowhere. Switching category
 * until it takes is proof the page is running.
 */
async function openEditor(page: Page) {
  await page.goto("/admin/cabling");
  const power = page.getByRole("radio", { name: "Power" });
  await expect(async () => {
    await power.click();
    await expect(power).toHaveAttribute("aria-checked", "true", { timeout: 500 });
  }).toPass();
  await page.getByRole("radio", { name: "Networking" }).click();
}

/** Opens a device's ports and picks one, the first that fits unless named. */
async function pickPort(page: Page, deviceId: string, port?: string) {
  await page.locator(`[data-device-id="${deviceId}"]`).first().click();
  const choices = popover(page).locator("button[data-port-choice]");
  await (port ? choices.filter({ hasText: port }) : choices).first().click();
}

test("a run made on the floor is a real cable", async ({ page }) => {
  await openEditor(page);

  await page.fill("#armed-label", "E2E floor run");
  await pickPort(page, "d-lab-switch");
  await expect(status(page)).toContainText("Pick the other end");
  await pickPort(page, "d-r630");
  await connected(page);

  // It opens in the same panel, not a second one under it.
  await expect(page.locator("#run-from")).toHaveValue(/^Lab switch · /);
  // By device and port; not by name, since the setup spec renames the R630.
  await expect(page.locator("#run-to")).toHaveValue(/\S · \S/);
  await expect(page.locator("#armed-label")).toHaveCount(0);

  await page.goto("/admin/cabling/network");
  await expect(
    page.locator("li[data-cable-id]").filter({ hasText: "E2E floor run" }).first(),
  ).toContainText("Lab switch");
});

test("copper goes straight into an SFP+ cage", async ({ page }) => {
  await openEditor(page);

  await pickPort(page, "d-lab-switch", "SFP+ 1");
  await pickPort(page, "d-r730");
  await connected(page);
});

test("a DAC is never offered an RJ45 jack", async ({ page }) => {
  await openEditor(page);
  await page.selectOption("#armed-type", "dac");

  await page.locator('[data-device-id="d-r630"]').first().click();
  await expect(popover(page)).toContainText("RJ45 can't take DAC.");
  await expect(
    popover(page).locator("button[data-port-choice]").filter({ hasText: "GbE" }),
  ).toHaveCount(0);
});

test("a DisplayPort output takes HDMI through an adapter", async ({ page }) => {
  await openEditor(page);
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
  await connected(page);

  await page.goto("/admin/cabling/display");
  // Cable rows only: the sidebar lists recent devices by name too.
  await expect(
    page.locator("li[data-cable-id]").filter({ hasText: "backup-target" }).first(),
  ).toContainText("DP→HDMI");
});

test("sticky keeps the cable armed and counts the label on", async ({ page }) => {
  await openEditor(page);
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
  await openEditor(page);

  await pickPort(page, "d-lab-switch");
  await expect(status(page)).toContainText("Pick the other end");
  await page.keyboard.press("Escape");
  await expect(status(page)).toContainText("Click a device");
});

test("a cable on the floor can be picked and edited", async ({ page }) => {
  await openEditor(page);
  await page.getByRole("button", { name: "Select cables" }).click();

  // c2: the fibre run between the two racks. A real click, because panning
  // used to capture the pointer on the press and the click never arrived.
  await page.locator('svg [data-cable-id="c2"]').click();
  await connected(page);
  await expect(page.getByRole("button", { name: /^Unplug$/ })).toBeVisible();
  await expect(page.locator("#run-from")).toHaveValue(/^Core switch · /);
  await expect(page.locator("#run-to")).toHaveValue(/^10G aggregation · /);
  await expect(page.locator("#armed-type")).toHaveCount(0);

  // Esc goes back to arming a new cable in the same panel.
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: /^Save cable$/ })).toHaveCount(0);
  await expect(page.locator("#armed-type")).toBeVisible();
});

test("From and To follow the pointer", async ({ page }) => {
  await openEditor(page);

  await page.locator('[data-device-id="d-lab-switch"]').first().hover();
  await expect(page.locator("#run-from")).toHaveValue("Lab switch");

  await pickPort(page, "d-lab-switch");
  await expect(page.locator("#run-from")).toHaveValue(/^Lab switch · /);

  await page.locator('[data-device-id="d-r730"]').first().hover();
  await expect(page.locator("#run-to")).toHaveValue("Hypervisor");

  // Off every device, the preview goes with it.
  await page.getByRole("button", { name: "Select cables" }).hover();
  await expect(page.locator("#run-to")).toHaveValue("");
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

test("a NIC can't drop a port that has a cable in it", async ({ page }) => {
  const openCard = async () => {
    await page.goto("/admin/racks/r-main");
    await page.getByRole("button", { name: /^Hypervisor,/ }).click();
    await page.getByRole("tab", { name: "Specs" }).click();
  };

  await openCard();
  await page.getByRole("button", { name: /Add card/i }).click();
  const i = (await page.locator('[id^="pcie-kind-"]').count()) - 1;
  await page.selectOption(`#pcie-kind-${i}`, "nic");
  await page.fill(`#pcie-name-${i}`, "Uplink card");
  await page.selectOption(`#pcie-port-kind-${i}`, "rj45");
  await page.fill(`#pcie-port-count-${i}`, "2");
  await page.getByRole("button", { name: /^Save$/ }).click();
  await page.getByRole("tab", { name: "Ports" }).click();
  await expect(page.locator("li", { hasText: "Uplink card 2" })).toBeVisible();

  await openEditor(page);
  await pickPort(page, "d-lab-switch");
  await pickPort(page, "d-r730", "Uplink card 2");
  await connected(page);

  // One port fewer would pull that cable out, so the save is refused whole.
  await openCard();
  await page.fill(`#pcie-port-count-${i}`, "1");
  await page.getByRole("button", { name: /^Save$/ }).click();
  await expect(page.getByText('Unplug "Uplink card 2" first.')).toBeVisible();
});

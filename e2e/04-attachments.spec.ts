import { expect, test } from "@playwright/test";

/**
 * Mounting one device on another.
 *
 * The thing worth guarding is reachability. The editor draws only rack-mounted
 * devices with a unit, so everything a device carries is reached through its
 * inspector — a board that could be added but never selected again would be
 * worse than no feature at all, and one orphaned by deleting its host would
 * disappear from the editor entirely.
 */

const USERNAME = "e2e-admin";
const PASSWORD = "an-adequately-long-passphrase";

test.describe.configure({ mode: "serial" });

/** Signs in to the instance 01-setup-and-lab.spec.ts created and seeded. */
test.beforeEach(async ({ page }) => {
  await page.goto("/admin/login");

  if (page.url().includes("/admin/login")) {
    await page.fill("#username", USERNAME);
    await page.fill("#password", PASSWORD);
    await page.getByRole("button", { name: /sign in/i }).click();
  }

  await expect(page).toHaveURL(/\/admin$/, { timeout: 30_000 });
});

/** The shelf is the only thing in the chain the rack itself draws. */
async function selectPi(page: import("@playwright/test").Page) {
  await page.getByRole("button", { name: /^Equipment shelf,/ }).click();
  await expect(page.getByRole("heading", { name: "Equipment shelf" })).toBeVisible();

  // Reached through "On this shelf", which is the reachability fix itself.
  await page.getByRole("button", { name: "pi-dns", exact: true }).click();
  await expect(page.getByRole("heading", { name: "pi-dns" })).toBeVisible();
}

test("a board can be mounted on a Pi and found again afterwards", async ({
  page,
}) => {
  await page.goto("/admin/racks/r-main");
  await selectPi(page);

  await page.getByRole("button", { name: /add an attached board/i }).click();
  await expect(page.getByText(/to mount on pi-dns/i)).toBeVisible();

  await page.fill('input[aria-label="Search the hardware catalogue"]', "m.2 hat");
  // Scoped to the palette: once the board is attached, the inspector lists it
  // under the same name.
  await page
    .locator("aside")
    .filter({ has: page.locator('input[aria-label="Search the hardware catalogue"]') })
    .getByRole("button", { name: /M\.2 HAT\+/ })
    .click();

  // The inspector follows the new board, and names the Pi as its host.
  await expect(page.getByRole("heading", { name: /M\.2 HAT\+/ })).toBeVisible({
    timeout: 15_000,
  });
  // The host picker is pre-set to the Pi. Its label varies with what is on
  // offer — "Mounted on" when only boards are, "Carried by" when shelves are
  // too — so this asserts the selection, not the wording.
  const host = page.locator("#d-parent");
  await expect(host).toHaveValue(/.+/);
  await expect(host.locator("option:checked")).toHaveText("pi-dns");

  // After a reload it is still listed on the Pi — the only route back to it.
  await page.reload();
  await selectPi(page);
  await expect(
    page.getByRole("button", { name: "M.2 HAT+", exact: true }).first(),
  ).toBeVisible();
});

test("taking a board off its host leaves it findable, not lost", async ({
  page,
}) => {
  await page.goto("/admin/racks/r-main");
  await selectPi(page);
  await page.getByRole("button", { name: "M.2 HAT+", exact: true }).click();

  await page.getByRole("button", { name: /take it off pi-dns/i }).click();

  // Detached, so it has no host and no unit — the unplaced list is the only
  // thing that can still show it.
  await expect(page.getByText(/not placed/i)).toBeVisible({ timeout: 15_000 });
  await expect(
    page.getByRole("button", { name: "M.2 HAT+", exact: true }).first(),
  ).toBeVisible();

  // Put it back, so the delete test below still has something to orphan.
  await page.getByRole("button", { name: "M.2 HAT+", exact: true }).first().click();
  await page.locator("#d-parent").selectOption({ label: "pi-dns" });
  await page.getByRole("button", { name: /^save$/i }).click();
  await expect(page.getByText(/not placed/i)).toBeHidden({ timeout: 15_000 });
});

test("a board survives its host being deleted, rather than vanishing", async ({
  page,
}) => {
  await page.goto("/admin/racks/r-main");
  await selectPi(page);

  await page.getByRole("button", { name: "Delete this device" }).click();
  await expect(page.getByText(/delete for good\?/i)).toBeVisible();
  await page.getByRole("button", { name: "Delete", exact: true }).click();

  // parent_device_id has no cascade, so a board left behind would keep
  // pointing at a row that is gone: no unit, not drawn, unreachable.
  await expect(page.getByText(/not placed/i)).toBeVisible({ timeout: 15_000 });
  await expect(
    page.getByRole("button", { name: "M.2 HAT+", exact: true }).first(),
  ).toBeVisible();
});

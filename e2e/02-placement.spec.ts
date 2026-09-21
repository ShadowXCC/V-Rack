import { expect, test } from "@playwright/test";

/**
 * Adding a device may not overlap one already mounted.
 *
 * The regression this guards: clicking a free unit and picking something
 * taller than the gap inserted it anyway, because the add path only checked
 * placement when it was choosing the unit itself. The demo lab has a one-unit
 * gap at U7, between the lab switch at U6 and the rack console at U8.
 */

const USERNAME = "e2e-admin";
const PASSWORD = "an-adequately-long-passphrase";

test.describe.configure({ mode: "serial" });

/**
 * Signs in to the instance 01-setup-and-lab.spec.ts created and seeded — hence
 * the numbered file names, which are what orders the two.
 */
test.beforeEach(async ({ page }) => {
  await page.goto("/admin/login");

  if (page.url().includes("/admin/login")) {
    await page.fill("#username", USERNAME);
    await page.fill("#password", PASSWORD);
    await page.getByRole("button", { name: /sign in/i }).click();
  }

  await expect(page).toHaveURL(/\/admin$/, { timeout: 30_000 });
});

test("a one-unit gap offers only what fits in it", async ({ page }) => {
  await page.goto("/admin/racks/r-main");

  await page.getByRole("button", { name: "Add a device at U7" }).click();
  await expect(page.getByText(/1U free here/)).toBeVisible();

  // The gap takes a 1U server but not a 2U one, and says which is which.
  await page.fill('input[aria-label="Search the hardware catalogue"]', "poweredge");
  const tooTall = page.getByRole("button", { name: /PowerEdge R730xd/ });
  await expect(tooTall).toBeDisabled();
  await expect(tooTall).toContainText("2U does not fit at U7");
  await expect(page.getByRole("button", { name: /PowerEdge R630/ })).toBeEnabled();
});

test("the server refuses a placement the client thought was free", async ({
  page,
}) => {
  // Greying the palette out is a convenience; the server is the guard. This is
  // the case it exists for — a second window fills the space after this one
  // decided what would fit, so the palette on screen is out of date.
  await page.goto("/admin/racks/r-main");

  // U9 opens a four-unit run above the rack console, so a 2U server fits.
  // (U9-U12: the equipment shelf at U13 claims U14 as well, for the gear
  // standing on it.)
  await page.getByRole("button", { name: "Add a device at U9" }).click();
  await expect(page.getByText(/4U free here/)).toBeVisible();
  await page.fill('input[aria-label="Search the hardware catalogue"]', "r730xd");
  const tooTall = page.getByRole("button", { name: /PowerEdge R730xd/ });
  await expect(tooTall).toBeEnabled();

  // Meanwhile, in another window, U10 is taken.
  const other = await page.context().newPage();
  await other.goto("/admin/racks/r-main");
  await other.getByRole("button", { name: "Add a device at U10" }).click();
  await other.fill('input[aria-label="Search the hardware catalogue"]', "r630");
  await other.getByRole("button", { name: /PowerEdge R630/ }).first().click();
  await expect(
    other.getByRole("button", { name: "Add a device at U10" }),
  ).toHaveCount(0, { timeout: 15_000 });
  await other.close();

  // The first window still believes U9 has room for a 2U server. The action
  // has to disagree, and say what is in the way.
  const before = await page.locator("[data-device-id]").count();
  await tooTall.click();

  await expect(page.getByText(/won't fit at U9/)).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(/PowerEdge R630 is already at U10/)).toBeVisible();

  // Nothing was created, and the target unit is still armed for another pick.
  expect(await page.locator("[data-device-id]").count()).toBe(before);
  await expect(page.getByText(/to put at U9/)).toBeVisible();
});

/**
 * The reported bug: U3 refused everything and named nothing, because the
 * rear-mounted PDU that fills it is invisible from the front. The unit now
 * shows what is behind it and takes a device on the side that is free.
 */
test("a unit taken on the far face shows it, and still takes a device", async ({
  page,
}) => {
  await page.goto("/admin/racks/r-main");

  // Front view: the rear-mounted PDU is drawn as a shadow, not omitted.
  await expect(page.locator('[data-ghost-id="d-pdu"]')).toBeVisible();
  await expect(page.locator('[data-device-id="d-pdu"]')).toHaveCount(0);

  await page.getByRole("button", { name: "Add a device at U3" }).click();
  await expect(page.getByText(/U3 is free on the front only/)).toBeVisible();
  await expect(page.getByText(/Rack PDU is already at U3/)).toBeVisible();

  await page.fill('input[aria-label="Search the hardware catalogue"]', "r630");
  await page.getByRole("button", { name: /PowerEdge R630/ }).first().click();

  // It lands front-facing rather than full-depth, which is the only way it
  // can share the unit with the PDU.
  await expect(page.locator("#d-face")).toHaveValue("front", {
    timeout: 15_000,
  });

  // Both faces of U3 are spoken for now, so the gutter stops offering it —
  // and that survives a reload, so the face really was written.
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Add a device at U3" }),
  ).toHaveCount(0);
});

test("a device that does fit is still added", async ({ page }) => {
  await page.goto("/admin/racks/r-main");
  await page.getByRole("button", { name: "Add a device at U7" }).click();
  await page.fill('input[aria-label="Search the hardware catalogue"]', "r630");

  await page.getByRole("button", { name: /PowerEdge R630/ }).first().click();

  // U7 is taken now, so the gutter no longer offers to add there.
  await expect(
    page.getByRole("button", { name: "Add a device at U7" }),
  ).toHaveCount(0, { timeout: 15_000 });
});

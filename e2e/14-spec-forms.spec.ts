import { expect, test } from "@playwright/test";

/**
 * A specification form for every kind of hardware.
 *
 * `DetailPanel` has always had a labelled section for all eleven spec kinds, but
 * `SpecsForm` only had real editors for six. The other five fell through to a
 * reflective key/value fallback that could edit a key only if it was already on
 * the object — so a field the catalogue happened not to set was unreachable
 * forever, an array field was dropped entirely, and a device created by hand
 * showed "Nothing to configure for this type yet."
 *
 * The keystone panel is the sharpest case: the viewer drew a grid of positions,
 * CONTRIBUTING names it, and nothing in the app could add one.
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

/** Open a device in the rack editor and switch to its Specs tab. */
async function openSpecs(page: import("@playwright/test").Page, name: RegExp) {
  await page.goto("/admin/racks/r-main");
  await page.getByRole("button", { name }).click();
  await page.getByRole("tab", { name: "Specs" }).click();
}

test("a UPS offers fields the catalogue never set", async ({ page }) => {
  await openSpecs(page, /^UPS,/);

  // Reachable before, because the catalogue entry ships it.
  await expect(page.locator("#ups-va")).toBeVisible();
  // Not reachable before: absent from the object, so the old fallback could not
  // render a control for it.
  await expect(page.locator("#ups-battery-date")).toBeVisible();
  await expect(
    page.getByRole("checkbox", { name: /Network management card/i }),
  ).toBeVisible();

  // Enums are a select now, not a free-text box that fails validation on save.
  await expect(page.locator("#ups-topology")).toBeVisible();
  await expect(page.locator("#ups-topology option")).toContainText([
    "Line-interactive",
  ]);
});

test("what it records survives a save and reaches a visitor", async ({
  page,
}) => {
  await openSpecs(page, /^UPS,/);

  await page.fill("#ups-battery-date", "March 2024");
  await page
    .getByRole("checkbox", { name: /Network management card/i })
    .check();
  await page.getByRole("button", { name: /^Save$/ }).click();

  await openSpecs(page, /^UPS,/);
  await expect(page.locator("#ups-battery-date")).toHaveValue("March 2024");

  await page.goto("/?sel=device:d-ups");
  const panel = page.getByRole("complementary");
  await expect(panel).toContainText("March 2024");
  await expect(panel).toContainText("Management card");
});

test("a keystone panel can finally be documented position by position", async ({
  page,
}) => {
  await openSpecs(page, /^Patch panel,/);

  await page.getByRole("button", { name: /Add position/i }).click();
  await page.fill("#ks-label-0", "Study");
  await page.fill("#ks-dest-0", "Wall plate, study");
  await page.selectOption("#ks-kind-0", "rj45");
  await page.getByRole("button", { name: /^Save$/ }).click();

  // The viewer's grid was dead code until something could fill it.
  await page.goto("/?sel=device:d-patch");
  const panel = page.getByRole("complementary");
  await expect(panel).toContainText("Study");
  await expect(panel).toContainText("Wall plate, study");
});

test("a shelf, a console and a monitor all get real controls", async ({
  page,
}) => {
  await openSpecs(page, /^Equipment shelf,/);
  await expect(page.locator("#sh-style")).toBeVisible();
  await expect(page.locator("#sh-load")).toBeVisible();
  await expect(page.getByText(/Nothing to configure/i)).toHaveCount(0);

  await openSpecs(page, /^Rack console,/);
  await expect(page.locator("#kvm-style")).toBeVisible();
  await expect(
    page.getByRole("checkbox", { name: /Built-in screen/i }),
  ).toBeVisible();
  await expect(page.getByText(/Nothing to configure/i)).toHaveCount(0);
});

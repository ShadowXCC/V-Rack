import { expect, test } from "@playwright/test";

/**
 * Zones: which part of the building a rack stands in.
 *
 * The table, the `zoneId` column, its index and the rack settings picker all
 * shipped together, and the demo lab seeds three — but nothing could create,
 * rename or remove one, and no public page said which zone a rack was in, so on
 * a hand-built lab the picker was gated on a list that stayed empty forever.
 * What matters here is that a zone can be authored, that a rack can be assigned
 * to one and a visitor can see it, and that deleting a zone leaves its racks
 * alone rather than taking them with it.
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

test("a zone can be created from the racks index", async ({ page }) => {
  await page.goto("/admin/racks");

  await page.getByRole("button", { name: /Add a zone/i }).click();
  await page.fill("#z-name", "Under the stairs");
  await page.fill("#z-description", "Cramped, but the only place with a drop.");
  await page.getByRole("button", { name: /^Add zone$/ }).click();

  const row = page
    .getByRole("main")
    .locator("li")
    .filter({ has: page.getByRole("button", { name: "Edit Under the stairs" }) });
  await expect(row).toBeVisible();
  await expect(row).toContainText("0 racks");
});

test("a newly created zone is offered to every rack", async ({ page }) => {
  await page.goto("/admin/racks/r-main");
  await page.getByRole("tab", { name: "Settings" }).click();

  const picker = page.locator("#r-zone");
  await expect(picker).toBeVisible();
  // Beside the three the demo seeds, and "Unassigned".
  await expect(picker.locator("option")).toContainText([
    "Unassigned",
    "Office closet",
  ]);
  await expect(
    picker.locator("option", { hasText: "Under the stairs" }),
  ).toHaveCount(1);
});

test("a rack can be put in a zone, and says so on both sides", async ({
  page,
}) => {
  await page.goto("/admin/racks/r-main");
  await page.getByRole("tab", { name: "Settings" }).click();
  await page.selectOption("#r-zone", { label: "Under the stairs" });
  await page.getByRole("button", { name: /^Save rack$/ }).click();

  // The admin index counts it. Scoped by the row's own Edit button, because the
  // rack cards above now name their zone too.
  await page.goto("/admin/racks");
  await expect(
    page
      .getByRole("main")
      .locator("li")
      .filter({
        has: page.getByRole("button", { name: "Edit Under the stairs" }),
      }),
  ).toContainText("1 rack");
  // And the rack's card says where it stands. Located by its link, because the
  // sidebar's recent-racks submenu lists the same name higher up the page.
  await expect(
    page.getByRole("main").locator('a[href="/admin/racks/r-main"]'),
  ).toContainText("Under the stairs");

  // And a visitor sees it on the rack's own panel, which is the whole point of
  // recording a zone at all.
  await page.goto("/?sel=rack:r-main");
  const panel = page.getByRole("complementary");
  await expect(panel.getByText("Under the stairs")).toBeVisible();
  await expect(panel).toContainText("the only place with a drop");
});

test("deleting a zone leaves its racks where they are", async ({ page }) => {
  await page.goto("/admin/racks");

  await page.getByRole("button", { name: "Delete Under the stairs" }).click();
  await expect(page.getByText(/1 rack stays put, with no zone/i)).toBeVisible();
  await page.getByRole("button", { name: /^Delete$/ }).click();

  await expect(
    page.locator("li", { hasText: "Under the stairs" }),
  ).toHaveCount(0);

  // The rack is still there, and still editable.
  await page.goto("/admin/racks/r-main");
  await expect(page.getByRole("tab", { name: "Settings" })).toBeVisible();
});

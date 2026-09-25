import { expect, test, type Page } from "@playwright/test";

/**
 * Narrowing the catalogue by facet rather than by name.
 *
 * Three things are worth guarding here, and none of them can be seen from a
 * unit test. That the drill-down really is progressive — one question on screen
 * until it is answered. That a facet withdraws a blank-start tile where a typed
 * query only marks it, which is the one place the two halves of the filter are
 * deliberately not symmetrical. And that focus survives a control unmounting
 * itself, because answering a facet destroys the select you were in and a
 * keyboard has nowhere to fall back to.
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

/** The catalogue panel, which shares button names with the inspector. */
function palette(page: Page) {
  return page
    .locator("aside")
    .filter({
      has: page.locator('input[aria-label="Search the hardware catalogue"]'),
    });
}

/**
 * A blank-start tile, which is a button carrying only the type's label.
 *
 * Exact, because a loose "Rack server" would also match every mounted server in
 * the rack beside it.
 */
function tile(page: Page, label: string) {
  return palette(page).getByRole("button", { name: label, exact: true });
}

/**
 * The same tile once a query has marked it. The label and the note are separate
 * elements, so the accessible name comes back joined with a space — hence the
 * pattern rather than a literal.
 */
function markedTile(page: Page, label: string) {
  return palette(page).getByRole("button", {
    name: new RegExp(`^${label}\\s*, matches your search$`),
  });
}

test("asks one question at a time, widest first", async ({ page }) => {
  await page.goto("/admin/racks/r-main");

  const category = page.locator("#palette-facet-category");
  await expect(category).toBeVisible();
  // Nothing else may show its face until a category is picked.
  await expect(page.locator("#palette-facet-type")).toHaveCount(0);
  await expect(page.locator("#palette-facet-vendor")).toHaveCount(0);

  await category.selectOption("network");

  // The category collapses into a chip and the next questions surface.
  await expect(page.locator("#palette-facet-category")).toHaveCount(0);
  await expect(
    palette(page).getByRole("button", { name: "Remove Category filter: Networking" }),
  ).toBeVisible();
  await expect(page.locator("#palette-facet-type")).toBeVisible();
  // A question only the networking gear can answer.
  await expect(page.locator("#palette-facet-managed")).toBeVisible();

  await page.locator("#palette-facet-type").selectOption("switch");
  await expect(
    palette(page).getByRole("button", { name: "Remove Device type filter: Switch" }),
  ).toBeVisible();

  // Twenty-odd switches is still too many for a 16rem column, so they arrive as
  // vendor folders — filtering does not replace browsing. The servers are gone
  // entirely, vendors and all.
  const ubiquiti = palette(page).getByRole("button", { name: /^Ubiquiti/ });
  await expect(ubiquiti).toBeVisible();
  await expect(
    palette(page).getByRole("button", { name: /PowerEdge R730xd/ }),
  ).toHaveCount(0);

  await ubiquiti.click();
  await expect(
    palette(page).getByRole("button", { name: /Switch Pro 24 PoE/ }),
  ).toBeVisible();

  // Clearing puts everything back, including the first question.
  await palette(page).getByRole("button", { name: "Clear all filters" }).click();
  await expect(page.locator("#palette-facet-category")).toBeVisible();
  await expect(
    palette(page).getByRole("button", { name: /^Dell/ }),
  ).toBeVisible();
});

test("a facet withdraws a blank tile where a query only marks it", async ({
  page,
}) => {
  await page.goto("/admin/racks/r-main");

  // A query is a guess at a name, so it marks the tile it points at — the tint
  // alone is not a signal for everybody — and hides none of the others, because
  // this section is the fallback for what the catalogue misses.
  await page.fill('input[aria-label="Search the hardware catalogue"]', "pfsense");
  await expect(markedTile(page, "Firewall")).toBeVisible();
  await expect(tile(page, "Rack server")).toBeVisible();
  await expect(tile(page, "UPS")).toBeVisible();

  // A facet is a statement about what you want, so it does withdraw them.
  await page.fill('input[aria-label="Search the hardware catalogue"]', "");
  await page.locator("#palette-facet-category").selectOption("compute");
  await expect(tile(page, "Rack server")).toBeVisible();
  await expect(tile(page, "Mini PC")).toBeVisible();
  await expect(tile(page, "UPS")).toHaveCount(0);

  await page.locator("#palette-facet-type").selectOption("server");
  await expect(tile(page, "Rack server")).toBeVisible();
  await expect(tile(page, "Mini PC")).toHaveCount(0);

  // RU height describes a product, not a type — a blank server is whatever
  // height the inspector sets next — so it withdraws nothing.
  await page.locator("#palette-facet-ru").selectOption("2");
  await expect(tile(page, "Rack server")).toBeVisible();
});

test("hands focus on when the control it was in unmounts", async ({ page }) => {
  await page.goto("/admin/racks/r-main");

  await page.locator("#palette-facet-category").selectOption("network");
  // The select that was focused is gone; focus lands on the next question
  // rather than being dropped to the body.
  await expect(page.locator("#palette-facet-type")).toBeFocused();

  await page.locator("#palette-facet-type").selectOption("switch");
  await expect(page.locator("#palette-facet-type")).toHaveCount(0);

  // Removing a chip puts focus back on the question it came from.
  await palette(page)
    .getByRole("button", { name: "Remove Device type filter: Switch" })
    .click();
  await expect(page.locator("#palette-facet-type")).toBeFocused();
});

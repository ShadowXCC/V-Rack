import { expect, test } from "@playwright/test";

/**
 * The sidebar's recent-items submenus.
 *
 * Racks and software carry a list of what you last worked on, so getting
 * back to a rack or a device is one hop rather than two; cabling lists its
 * pages. What matters here is
 * that only one opens at a time, that the rows are reachable and dismissable
 * from the keyboard, that the collapsed ones are not silently tabbable — and,
 * above all, that following a row while already on the destination page
 * actually changes what the editor is showing. That last one is the reason
 * the submenu is worth having.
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

test("only one submenu is open at a time", async ({ page }) => {
  await page.goto("/admin");

  const nav = page.getByRole("navigation", { name: "Config tool" });
  const racks = page.locator('[data-nav-panel="nav-sub-racks"]');
  const cabling = page.locator('[data-nav-panel="nav-sub-cabling"]');

  await expect(racks).not.toBeVisible();

  await nav.getByRole("link", { name: "Racks", exact: true }).hover();
  await expect(racks).toBeVisible();

  // Moving along the nav hands the menu over rather than stacking a second.
  await nav.getByRole("link", { name: "Cabling", exact: true }).hover();
  await expect(cabling).toBeVisible();
  await expect(racks).not.toBeVisible();

  // Leaving the sidebar entirely puts it away.
  await page.getByRole("main").hover();
  await expect(cabling).not.toBeVisible();
});

test("a submenu row re-selects the device on a page already open", async ({
  page,
}) => {
  await page.goto("/admin/software");

  await page.getByRole("button", { name: "Recent software" }).click();
  const rows = page.locator("#nav-sub-software a[href*='?device=']");
  await expect(rows.first()).toBeVisible();

  const first = rows.nth(0);
  const second = rows.nth(1);
  const firstHref = await first.getAttribute("href");
  const secondHref = await second.getAttribute("href");
  // The label span only — the row also carries a trailing service count.
  const secondName = (await second.locator("span").first().textContent())?.trim();
  expect(firstHref).not.toBe(secondHref);

  await first.click();
  await expect(page).toHaveURL(new RegExp(escapeRe(firstHref!)));

  // Now the part that used to silently do nothing: the editor is already
  // mounted, so only following the changed prop keeps it honest.
  await page.getByRole("button", { name: "Recent software" }).click();
  await page.locator(`#nav-sub-software a[href='${secondHref}']`).click();

  await expect(page).toHaveURL(new RegExp(escapeRe(secondHref!)));
  await expect(
    page.getByRole("heading", { level: 2, name: secondName! }),
  ).toBeVisible();
});

test("the chevron opens and Escape closes, from the keyboard alone", async ({
  page,
}) => {
  await page.goto("/admin");

  const toggle = page.getByRole("button", { name: "Recent racks" });
  await toggle.focus();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");

  await page.keyboard.press("Enter");
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(
    page.locator('[data-nav-panel="nav-sub-racks"]'),
  ).toBeVisible();

  // Tab reaches the rows rather than skipping over the open panel.
  await page.keyboard.press("Tab");
  await expect(page.locator("#nav-sub-racks a:focus")).toHaveCount(1);

  await page.keyboard.press("Escape");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(toggle).toBeFocused();
});

test("a closed submenu is not in the tab order", async ({ page }) => {
  await page.goto("/admin");

  // From the chevron of a closed section, the next stop is the following
  // link — not a device link hidden inside the collapsed panel.
  await page.getByRole("button", { name: "Recent racks" }).focus();
  await page.keyboard.press("Tab");

  await expect(
    page
      .getByRole("navigation", { name: "Config tool" })
      .getByRole("link", { name: "Cabling", exact: true }),
  ).toBeFocused();
});

test("the drawer on a phone opens submenus by tap and closes on navigate", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 700 });
  await page.goto("/admin");

  await page.getByRole("button", { name: "Toggle navigation" }).click();

  const toggle = page.getByRole("button", { name: "Recent racks" });
  await toggle.click();
  await expect(
    page.locator('[data-nav-panel="nav-sub-racks"]'),
  ).toBeVisible();

  const row = page.locator("#nav-sub-racks a[href^='/admin/racks/']").first();
  const href = await row.getAttribute("href");
  await row.click();

  await expect(page).toHaveURL(new RegExp(escapeRe(href!)));
  // Following a link puts the drawer away with it.
  await expect(toggle).not.toBeVisible();
});

function escapeRe(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

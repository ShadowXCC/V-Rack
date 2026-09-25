import { expect, test } from "@playwright/test";

/**
 * `?device=` on the rack and location editors.
 *
 * The racks index links every loose device straight at its editor, and the
 * sidebar's recent list does the same for anything in a rack. Those links used
 * to land on the right page with nothing selected, because only the network and
 * software pages read the parameter. What matters here is that arriving by link
 * opens the device — including one mounted on the rear, which is selected but
 * invisible unless the rack turns round to show it — and that an id which is
 * not there is ignored rather than breaking the page.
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

test("a loose device chip on the racks index opens that device", async ({
  page,
}) => {
  await page.goto("/admin/racks");

  const chip = page
    .locator('a[href*="/admin/racks/loose?device="]')
    .first();
  await expect(chip).toBeVisible();
  const name = (await chip.textContent())!.trim();

  await chip.click();

  // The inspector is the proof: without it, the page renders the bucket with
  // nothing selected, which is what used to happen.
  await expect(page.locator("#d-name")).toHaveValue(name);
});

test("a rear-mounted device turns the rack round to show itself", async ({
  page,
}) => {
  // The demo lab's PDU is mounted on the rear of the main rack.
  await page.goto("/admin/racks/r-main?device=d-pdu");

  await expect(page.locator("#d-name")).toHaveValue("Rack PDU");
  await expect(page.getByRole("tab", { name: "Rear" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
});

test("a front-mounted device leaves the rack facing front", async ({ page }) => {
  await page.goto("/admin/racks/r-main?device=d-patch");

  await expect(page.locator("#d-name")).toHaveValue("Patch panel");
  await expect(page.getByRole("tab", { name: "Front" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
});

test("a device on both faces is shown from the front", async ({ page }) => {
  // Visible either way, so there is nothing to turn round for.
  await page.goto("/admin/racks/r-main?device=d-switch");

  await expect(page.locator("#d-name")).toHaveValue("Core switch");
  await expect(page.getByRole("tab", { name: "Front" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
});

test("an id that is not here selects nothing and still renders", async ({
  page,
}) => {
  await page.goto("/admin/racks/loose?device=does-not-exist");

  // The bucket's own note, which nothing else on the page repeats — "Not in
  // anything" alone also matches the breadcrumb and the palette's heading.
  await expect(
    page.getByText(/Hardware that is part of the lab but not in a rack/),
  ).toBeVisible();
  // No inspector, because nothing was selected.
  await expect(page.locator("#d-name")).toHaveCount(0);
});

test("following a link while already on the page moves the selection", async ({
  page,
}) => {
  // The editor is not remounted by a client navigation, so the initial state
  // alone would leave the URL saying one device and the inspector showing
  // another.
  await page.goto("/admin/racks/r-main?device=d-patch");
  await expect(page.locator("#d-name")).toHaveValue("Patch panel");

  // Straight to a rear device, which also has to turn the rack round.
  await page.goto("/admin/racks/r-main?device=d-pdu");
  await expect(page.locator("#d-name")).toHaveValue("Rack PDU");
  await expect(page.getByRole("tab", { name: "Rear" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
});

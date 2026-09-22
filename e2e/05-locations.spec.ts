import { expect, test } from "@playwright/test";

/**
 * Where a device lives, as opposed to how it is fixed.
 *
 * Mounting used to answer both questions, which let a device be "cloud-mounted"
 * while sitting in a rack unit. Now a container says which it is: a rack has
 * rails, a location does not. What is guarded here is that the half which is
 * not a rack is real — visible in the viewer, editable in the admin, and
 * claiming none of the rack's capacity.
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

test("mounting offers only the ways a device can actually be fixed", async ({
  page,
}) => {
  await page.goto("/admin/racks/r-main");
  await page.getByRole("button", { name: /^Core switch,/ }).click();

  const mounting = page.locator("#d-mount");
  await expect(mounting).toBeVisible();
  await expect(mounting.locator("option")).toHaveText([
    "Rack-mounted",
    "On a shelf",
    "Attached to another device",
  ]);
});

test("a location has no mounting to ask about", async ({ page }) => {
  // The cloud is not a rack, so "how is it fixed" has no answer — and asking
  // is what produced "cloud-mounted" in the first place.
  await page.goto("/admin/racks/r-cloud");

  await page.getByRole("button", { name: /Edge VPS/ }).click();
  await expect(page.getByRole("heading", { name: "Edge VPS" })).toBeVisible();
  await expect(page.locator("#d-mount")).toHaveCount(0);
  await expect(page.locator("#d-ustart")).toHaveCount(0);
});

test("what a shelf carries holds the unit above it", async ({ page }) => {
  await page.goto("/admin/racks/r-main");

  // The shelf's plate is one unit at U13, but three machines stand on it, so
  // U14 is spoken for too — and the refusal has to name the shelf, not leave
  // someone hunting for what took a unit that looks empty.
  await expect(
    page.getByRole("button", { name: "Add a device at U14" }),
  ).toHaveCount(0);
  await expect(page.getByTitle(/U14 — Equipment shelf is already at U13/)).toBeVisible();

  // The shelf's own unit refuses for the same reason, so the two read as one
  // object rather than a mounted thing and an unexplained gap above it.
  await expect(page.getByTitle(/U13 — Equipment shelf is already at U13/)).toBeVisible();
});

test("a shelf's contents are visible in the editor, not only the viewer", async ({
  page,
}) => {
  // The editor used to draw rack-mounted devices only, so a shelf full of
  // machines looked like an empty shelf while you were editing it.
  await page.goto("/admin/racks/r-main");

  // Not pi-dns: the attachments spec deletes it, and these share an instance.
  for (const name of ["pi-monitor", "backup-target"]) {
    await expect(
      page.locator("[data-device-id]").filter({ hasText: name }).first(),
    ).toBeVisible();
  }
});

test("something stood on top of the rack claims none of it", async ({
  page,
}) => {
  await page.goto("/admin/racks/r-main");

  // The lid is its own container, drawn above the frame.
  await expect(page.getByText("Top of the main rack")).toBeVisible();
  await page.getByRole("button", { name: /Console monitor, on/ }).click();
  await expect(page.getByRole("heading", { name: "Console monitor" })).toBeVisible();

  // It is not mounted to anything, so it is not asked how.
  await expect(page.locator("#d-mount")).toHaveCount(0);
  await expect(page.locator("#d-ustart")).toHaveCount(0);

  // And on the floor it has no unit, which is the whole claim: a monitor put
  // on top of a rack does not use up a unit inside it.
  await page.goto("/");
  const monitor = page.locator('[data-device-id="d-rack-monitor"]');
  await expect(monitor).toBeVisible();
  await expect(monitor).not.toHaveAttribute("aria-label", /at U\d+/);
});

test("the public floor draws the rack's lid on the rack, not beside it", async ({
  page,
}) => {
  await page.goto("/");

  await expect(
    page.locator(`[data-device-id="d-rack-monitor"]`),
  ).toBeVisible();

  // A lid is not a container in its own right on the floor — it belongs to
  // the rack, so it must not also appear as a separate box with its own header.
  await expect(
    page.locator('[data-rack-header="r-main-top"]'),
  ).toHaveCount(0);
});

test("devices in no container at all are reachable and editable", async ({
  page,
}) => {
  // This link used to 404: there was a bucket for them on the index and no
  // page behind it.
  await page.goto("/admin/racks");
  await page.getByRole("link", { name: "Edit them" }).click();

  await expect(page).toHaveURL(/\/admin\/racks\/loose/);
  await page.getByRole("button", { name: /Workstation/ }).first().click();
  await expect(page.getByRole("heading", { name: "Workstation" })).toBeVisible();
});

test("passive hardware is not asked about ports or software", async ({
  page,
}) => {
  await page.goto("/admin/racks/r-main");

  // A blanking panel has nothing to plug in and nothing to run.
  await page.getByRole("button", { name: /^Blanking panels,/ }).click();
  await expect(page.getByRole("tab", { name: "Details" })).toBeVisible();
  await expect(page.getByRole("tab", { name: "Ports" })).toHaveCount(0);
  await expect(page.getByRole("tab", { name: "Software" })).toHaveCount(0);

  // A patch panel is passive too, but ports are the whole point of one.
  await page.getByRole("button", { name: /^Patch panel,/ }).click();
  await expect(page.getByRole("tab", { name: "Ports" })).toBeVisible();
  await expect(page.getByRole("tab", { name: "Software" })).toHaveCount(0);
});

test("rack settings sit behind a tab rather than below the rack", async ({
  page,
}) => {
  await page.goto("/admin/racks/r-main");

  await expect(page.getByRole("tab", { name: "Front" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(page.locator("#r-name")).toBeHidden();

  await page.getByRole("tab", { name: "Settings" }).click();
  await expect(page.locator("#r-name")).toBeVisible();
  // The rack goes away with its tab, rather than both being on screen at once.
  await expect(page.locator('[data-device-id="d-patch"]')).toBeHidden();

  await page.getByRole("tab", { name: "Front" }).click();
  await expect(page.locator("#r-name")).toBeHidden();
  await expect(page.locator('[data-device-id="d-patch"]')).toBeVisible();
});

test("a settings draft survives a look at the rack", async ({ page }) => {
  await page.goto("/admin/racks/r-main");

  await page.getByRole("tab", { name: "Settings" }).click();
  await page.fill("#r-name", "Typed but not saved");

  await page.getByRole("tab", { name: "Rear" }).click();
  await page.getByRole("tab", { name: "Settings" }).click();

  // The panel hides rather than unmounting. Remounting would reseed the draft
  // from the server and throw the rename away without saying so.
  await expect(page.locator("#r-name")).toHaveValue("Typed but not saved");
});

test("a location tabs its settings away too, but the loose bucket has none", async ({
  page,
}) => {
  await page.goto("/admin/racks/r-cloud");

  await expect(page.locator("#r-name")).toBeHidden();
  await page.getByRole("tab", { name: "Settings" }).click();
  await expect(page.locator("#r-name")).toBeVisible();

  // Nothing in anything is not a row, so there is nothing to configure and no
  // second tab to offer.
  await page.goto("/admin/racks/loose");
  await expect(page.getByRole("tab", { name: "Settings" })).toHaveCount(0);
  await expect(page.getByRole("tab", { name: "Contents" })).toHaveCount(0);
});

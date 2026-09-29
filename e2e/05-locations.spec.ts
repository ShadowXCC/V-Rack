import { expect, test, type Locator, type Page } from "@playwright/test";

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

  // The lid is its own container, drawn above the frame. Scoped to the page
  // body because the sidebar lists recently edited racks by name too.
  await expect(
    page.getByRole("main").getByText("Top of the main rack"),
  ).toBeVisible();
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

test("clicking the lid's band opens the lid", async ({ page }) => {
  await page.goto("/");

  // The band's own padding, not the monitor standing on it. Panning used to
  // capture the pointer here and take the click with it.
  await page
    .getByRole("button", { name: /^Top of the main rack, / })
    .click({ position: { x: 2, y: 2 } });
  await expect(page).toHaveURL(/sel=rack/);
  await expect(
    page.getByRole("heading", { name: "Top of the main rack" }),
  ).toBeVisible();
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

/* -------------------------------------------------------------------------- */
/* Arranging what is in a location                                            */
/* -------------------------------------------------------------------------- */

/**
 * The order things stand in used to be whatever SQLite returned, because
 * nothing ever wrote `sort_order` — so a desk listed its contents in an order
 * nobody chose and nobody could change. These cover the two halves of fixing
 * that: dragging something in from the catalogue, and dragging what is already
 * there into a different place.
 *
 * The subtle one is the last: a pointerup still fires a click, so a drag that
 * is abandoned back over the palette would add the device by the click if the
 * gesture did not swallow it.
 */

/** Server actions are the POSTs carrying a Next-Action header. */
function countCommits(page: Page) {
  const state = { count: 0 };
  page.on("request", (request) => {
    if (request.method() === "POST" && request.headers()["next-action"]) {
      state.count++;
    }
  });
  return state;
}

/** The catalogue panel, which shares button names with the inspector. */
function palette(page: Page) {
  return page
    .locator("aside")
    .filter({
      has: page.locator('input[aria-label="Search the hardware catalogue"]'),
    });
}

/** Finds a catalogue row by searching for it, the way a person would. */
async function search(page: Page, query: string, name: RegExp): Promise<Locator> {
  await page.fill('input[aria-label="Search the hardware catalogue"]', query);
  const row = palette(page).getByRole("button", { name }).first();
  await expect(row).toBeEnabled();
  return row;
}

/**
 * Drags from a locator to a point.
 *
 * Stepped, because the gesture ignores the first few pixels of travel — that is
 * what keeps a click on a palette row from registering as a drag.
 */
async function dragTo(page: Page, from: Locator, x: number, y: number) {
  await from.scrollIntoViewIfNeeded();
  const box = (await from.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(x, y, { steps: 12 });
  await page.mouse.up();
}

/** The ids of what is on the surface, in the order it is drawn. */
function order(page: Page, scope = "[data-tile-id]"): Promise<string[]> {
  return page.locator(scope).evaluateAll((nodes) =>
    nodes.map((node) => (node as HTMLElement).dataset.tileId!),
  );
}

test("a surface draws what is on it rather than listing it", async ({ page }) => {
  await page.goto("/admin/racks/r-main-top");

  // Three things stand on the rack's lid, each a tile the drag can measure.
  await expect(page.locator("[data-tile-id]")).toHaveCount(3);
  await expect(
    page.getByRole("button", { name: /Console monitor, Monitor, position 1 of 3/ }),
  ).toBeVisible();

  // The cloud is not a surface, so it keeps its list — and its rows are still
  // tiles, because they are reorderable too.
  await page.goto("/admin/racks/r-cloud");
  await expect(page.locator("[data-tile-id]")).toHaveCount(2);
  await expect(page.locator(".flex.flex-wrap")).toHaveCount(0);
});

test("dragging a catalogue entry onto a surface adds it there, once", async ({
  page,
}) => {
  await page.goto("/admin/racks/r-main-top");

  const monitor = page.locator('[data-tile-id="d-rack-monitor"]');
  const box = (await monitor.boundingBox())!;

  const row = await search(page, "pikvm", /PiKVM/);
  const commits = countCommits(page);

  // Dropped to the left of the first tile, which is the gap before it.
  await dragTo(page, row, box.x + 2, box.y + box.height / 2);

  await expect(page.locator("[data-tile-id]")).toHaveCount(4, { timeout: 15_000 });
  // The drop selects what it created, so the inspector is already on it.
  await expect(page.getByRole("heading", { name: /PiKVM/ })).toBeVisible();

  // Two: the add, then the rearrange that moves it out of last place. Dropping
  // at the end would have cost only the add.
  expect(commits.count).toBe(2);

  const after = await order(page);
  expect(after[0]).not.toBe("d-rack-monitor");

  // It really landed first, rather than only appearing to.
  await page.reload();
  expect(await order(page)).toEqual(after);
});

test("dragging a tile past another rearranges the surface", async ({ page }) => {
  await page.goto("/admin/racks/r-main-top");

  const before = await order(page);
  expect(before.length).toBeGreaterThan(2);

  const first = page.locator(`[data-tile-id="${before[0]}"]`);
  const last = page.locator(`[data-tile-id="${before[before.length - 1]}"]`);
  const lastBox = (await last.boundingBox())!;

  const commits = countCommits(page);

  // Past the midpoint of the last tile, which is the gap after it.
  await dragTo(
    page,
    first,
    lastBox.x + lastBox.width - 2,
    lastBox.y + lastBox.height / 2,
  );

  const expected = [...before.slice(1), before[0]];
  await expect
    .poll(() => order(page), { timeout: 15_000 })
    .toEqual(expected);
  expect(commits.count).toBe(1);

  await page.reload();
  expect(await order(page)).toEqual(expected);
});

test("the public floor shows the order the surface was arranged in", async ({
  page,
}) => {
  await page.goto("/admin/racks/r-main-top");
  const arranged = await order(page);

  await page.goto("/");

  // The lid is drawn as a band on the rack itself, so the tiles are found by
  // the device id the viewer draws them with.
  const shown = await page
    .locator('[data-device-id]')
    .evaluateAll((nodes) =>
      nodes.map((node) => (node as HTMLElement).dataset.deviceId!),
    );
  const onLid = shown.filter((id) => arranged.includes(id));

  // The same order, which is the whole point of writing it down: the editor
  // and the viewer read one column.
  expect(onLid).toEqual(arranged);
});

test("a drag that never reaches the surface adds nothing", async ({ page }) => {
  await page.goto("/admin/racks/r-main-top");

  const row = await search(page, "pi 5", /Raspberry Pi 5 \(8GB\)/);
  const rowBox = (await row.boundingBox())!;
  const before = await page.locator("[data-tile-id]").count();
  const commits = countCommits(page);

  // Picked up and put back down over the palette. The pointerup lands on the
  // row it started on, so the browser fires a click — which the gesture has to
  // swallow, or the entry is added by a drag that was abandoned.
  await dragTo(
    page,
    row,
    rowBox.x + rowBox.width / 2,
    rowBox.y + rowBox.height / 2 + 40,
  );

  expect(await page.locator("[data-tile-id]").count()).toBe(before);
  expect(commits.count).toBe(0);
});

test("a list reorders too, even though it is not a surface", async ({ page }) => {
  await page.goto("/admin/racks/r-cloud");

  const before = await order(page);
  expect(before.length).toBe(2);

  const first = page.locator(`[data-tile-id="${before[0]}"]`);
  const last = page.locator(`[data-tile-id="${before[1]}"]`);
  const lastBox = (await last.boundingBox())!;

  const commits = countCommits(page);

  // Below the last row's midpoint. A list is a column, so the gap is vertical.
  await dragTo(
    page,
    first,
    lastBox.x + lastBox.width / 2,
    lastBox.y + lastBox.height - 2,
  );

  await expect
    .poll(() => order(page), { timeout: 15_000 })
    .toEqual([before[1], before[0]]);
  expect(commits.count).toBe(1);
});

test("clicking a catalogue entry still adds it, without any dragging", async ({
  page,
}) => {
  // The drag is layered over the two-tap flow rather than replacing it: it is
  // what a keyboard and a touchscreen still use.
  await page.goto("/admin/racks/r-cloud");

  const before = await page.locator("[data-tile-id]").count();
  const row = await search(page, "vps", /Cloud VPS/);
  await row.click();

  await expect(page.locator("[data-tile-id]")).toHaveCount(before + 1, {
    timeout: 15_000,
  });
});

test("a drop below the last row of a list adds it at the end", async ({
  page,
}) => {
  // The list used to measure only its own rows, so the open space under them
  // refused a drop even though it is plainly part of the panel.
  await page.goto("/admin/racks/r-cloud");

  const before = await order(page);
  const row = await search(page, "vps", /Cloud VPS/);
  const last = page.locator(`[data-tile-id="${before[before.length - 1]}"]`);
  const lastBox = (await last.boundingBox())!;
  const commits = countCommits(page);

  await dragTo(
    page,
    row,
    lastBox.x + lastBox.width / 2,
    lastBox.y + lastBox.height + 80,
  );

  await expect(page.locator("[data-tile-id]")).toHaveCount(before.length + 1, {
    timeout: 15_000,
  });
  // Only the add: the end is where the server puts it anyway.
  expect(commits.count).toBe(1);

  const after = await order(page);
  expect(after.slice(0, before.length)).toEqual(before);

  await page.reload();
  expect(await order(page)).toEqual(after);
});

test("an empty list takes the first drop", async ({ page }) => {
  // With nothing in it there was no list to measure, so the drag never began
  // and clicking was the only way to add the first thing.
  await page.goto("/admin/racks/new");
  await page.fill("#r-name", "Empty cloud");
  await page.selectOption("#r-form", "cloud");
  await page.getByRole("button", { name: "Create rack" }).click();
  await expect(page).toHaveURL(/\/admin\/racks\/(?!new)[^/]+$/, {
    timeout: 15_000,
  });

  const empty = page.getByText(/Nothing here yet/);
  await expect(empty).toBeVisible();
  const row = await search(page, "vps", /Cloud VPS/);
  const box = (await empty.boundingBox())!;
  const commits = countCommits(page);

  await dragTo(page, row, box.x + box.width / 2, box.y + box.height / 2);

  await expect(page.locator("[data-tile-id]")).toHaveCount(1, {
    timeout: 15_000,
  });
  expect(commits.count).toBe(1);

  // Removed again, contents and all, so later specs see the lab they expect.
  await page.getByRole("tab", { name: "Settings" }).click();
  await page.getByRole("button", { name: "Delete rack" }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/racks$/, { timeout: 15_000 });
});

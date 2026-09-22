import { expect, test, type Locator, type Page } from "@playwright/test";

/**
 * Dragging a catalogue entry out of the palette and onto the rack.
 *
 * Adding hardware used to take two clicks in two panels — arm a unit, then pick
 * a model — which is still the keyboard and touch path and is still covered by
 * `02-placement.spec.ts`. This is the pointer path laid over it, and the things
 * worth guarding are that it commits once, that it refuses what the two-click
 * path would refuse, and that a drag which never reaches the rack adds nothing.
 *
 * The last of those is the subtle one: a pointerup still produces a click, so
 * without swallowing it a drag that ended back over the palette would add the
 * device anyway — by the click, not the drop.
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

/**
 * The horizontal middle of the rack body.
 *
 * Taken off a device that is already mounted, so it is self-calibrating against
 * whatever zoom and width the editor happens to be at.
 */
async function bodyCentreX(page: Page): Promise<number> {
  const box = (await page
    .locator('[data-device-id="d-switch"]')
    .first()
    .boundingBox())!;
  return box.x + box.width / 2;
}

test("dragging a catalogue entry onto a free unit adds it there, once", async ({
  page,
}) => {
  await page.goto("/admin/racks/r-main");

  // U18 is where the compute node started and where `03-drag.spec.ts` moved it
  // away from, so by the time this file runs it is empty. Asserted rather than
  // assumed: if the ordering ever changes, this should say so plainly.
  const unit = page.getByRole("button", { name: "Add a device at U18" });
  await expect(unit).toBeVisible();
  const unitBox = (await unit.boundingBox())!;
  const x = await bodyCentreX(page);

  const row = await search(page, "r630", /PowerEdge R630/);
  const commits = countCommits(page);

  // Dropped on the middle of the unit, which is where a 1U device riding
  // centred under the cursor lands.
  await dragTo(page, row, x, unitBox.y + unitBox.height / 2);

  const added = page.getByRole("button", {
    name: /PowerEdge R630, Rack server, 1U at U18\./,
  });
  await expect(added).toBeVisible({ timeout: 15_000 });
  // The drop selects what it created, so the inspector is already on it.
  await expect(
    page.getByRole("heading", { name: "PowerEdge R630" }),
  ).toBeVisible();
  await expect(unit).toHaveCount(0);

  expect(commits.count).toBe(1);

  // It is really in the database, not just on screen.
  await page.reload();
  await expect(
    page.getByRole("button", { name: /PowerEdge R630, Rack server, 1U at U18\./ }),
  ).toBeVisible();
});

test("dropping onto an occupied unit saves nothing and names the blocker", async ({
  page,
}) => {
  await page.goto("/admin/racks/r-main");

  // The core switch, which is a switch and so carries nothing — a drop onto it
  // is a drop onto its unit, not an attachment.
  const occupied = page.locator('[data-device-id="d-switch"]').first();
  const box = (await occupied.boundingBox())!;

  const row = await search(page, "r630", /PowerEdge R630/);
  const before = await page.locator("[data-device-id]").count();
  const commits = countCommits(page);

  await dragTo(page, row, box.x + box.width / 2, box.y + box.height / 2);

  // The refusal is spoken, so it is in the live region rather than on screen.
  await expect(page.locator('[role="status"]')).toHaveText(
    /already mounted there/,
  );
  await expect(page.locator('[role="status"]')).toHaveText(/Core switch/);
  expect(await page.locator("[data-device-id]").count()).toBe(before);
  expect(commits.count).toBe(0);
});

test("dropping onto a shelf stands the device on it", async ({ page }) => {
  await page.goto("/admin/racks/r-main");

  const shelf = page.getByRole("button", { name: /^Equipment shelf,/ });
  await expect(shelf).toBeVisible();
  const box = (await shelf.boundingBox())!;

  const row = await search(page, "pi 5", /Raspberry Pi 5 \(8GB\)/);
  const commits = countCommits(page);

  await dragTo(page, row, box.x + box.width / 2, box.y + box.height / 2);

  // The shelf lists what it is carrying in its own label, which is how a
  // device that claims no unit stays reachable at all.
  await expect(shelf).toHaveAttribute(
    "aria-label",
    /Carrying \d+:.*Raspberry Pi 5/,
    { timeout: 15_000 },
  );
  expect(commits.count).toBe(1);
});

test("a drag that never reaches the rack adds nothing", async ({ page }) => {
  await page.goto("/admin/racks/r-main");

  const row = await search(page, "r630", /PowerEdge R630/);
  const rowBox = (await row.boundingBox())!;
  const before = await page.locator("[data-device-id]").count();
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

  await expect(page.getByText(/Choose something from the catalogue/)).toHaveCount(
    0,
  );
  expect(await page.locator("[data-device-id]").count()).toBe(before);
  expect(commits.count).toBe(0);
});

test("clicking a catalogue row still arms and fills a unit", async ({ page }) => {
  // The two-click path is what a keyboard and a touchscreen use, and the drag
  // is laid over it rather than replacing it. `02-placement.spec.ts` covers the
  // refusals; this is only here to prove a click is still a click.
  await page.goto("/admin/racks/r-main");

  const unit = page.getByRole("button", { name: "Add a device at U12" });
  await expect(unit).toBeVisible();
  await unit.click();
  await expect(page.getByText(/to put at U12/)).toBeVisible();

  const row = await search(page, "r630", /PowerEdge R630/);
  await row.click();

  await expect(
    page.getByRole("button", { name: /PowerEdge R630, Rack server, 1U at U12\./ }),
  ).toBeVisible({ timeout: 15_000 });
});

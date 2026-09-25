import { expect, test, type Locator, type Page } from "@playwright/test";

/**
 * The order the floor stands in.
 *
 * Every container has always carried a position, but nothing ever wrote it
 * after the row was created — so the floor read as creation order, which is a
 * fact about the database rather than anything about the room.
 *
 * What is guarded here is that the order is now chosen, that it survives a
 * reload, that the viewer draws what the config tool arranged, and that the
 * devices in no container at all are part of the sequence rather than pinned to
 * the end of it. The commit count matters for the same reason it does in the
 * device drag suites: a gesture that saved twice would be invisible on screen.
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

/**
 * Drags from a locator to a point.
 *
 * Stepped, because the gesture ignores the first few pixels of travel — that is
 * what keeps a click on a row from registering as a drag.
 */
async function dragTo(page: Page, from: Locator, x: number, y: number) {
  await from.scrollIntoViewIfNeeded();
  const box = (await from.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(x, y, { steps: 12 });
  await page.mouse.up();
}

/** Opens the racks index on its Arrange tab. */
async function arrange(page: Page) {
  await page.goto("/admin/racks");
  await page.getByRole("tab", { name: "Arrange" }).click();
  await expect(page.locator("[data-tile-id]").first()).toBeVisible();
}

/** The sequence the arranger lists, top to bottom. */
function order(page: Page): Promise<string[]> {
  return page
    .locator("[data-tile-id]")
    .evaluateAll((nodes) =>
      nodes.map((node) => (node as HTMLElement).dataset.tileId!),
    );
}

/** The containers the public floor draws, left to right. */
function floorOrder(page: Page): Promise<string[]> {
  return page
    .locator("[data-rack-id]")
    .evaluateAll((nodes) =>
      nodes.map((node) => (node as HTMLElement).dataset.rackId!),
    );
}

test("the racks index offers an arrange tab listing the whole floor", async ({
  page,
}) => {
  await arrange(page);

  // Every container plus the loose bucket. The main rack's lid is not here:
  // it is drawn on the rack it sits on, so it has no position of its own.
  const rows = await order(page);
  expect(rows).toContain("r-main");
  expect(rows).toContain("r-cloud");
  expect(rows).toContain("loose");
  expect(rows).not.toContain("r-main-top");
});

test("dragging a rack past another reorders the floor", async ({ page }) => {
  await arrange(page);

  const before = await order(page);
  expect(before.length).toBeGreaterThan(2);

  const first = page.locator(`[data-tile-id="${before[0]}"]`);
  const last = page.locator(`[data-tile-id="${before[before.length - 1]}"]`);
  const lastBox = (await last.boundingBox())!;

  const commits = countCommits(page);

  // Below the last row's midpoint, which is the gap after it. The arranger is
  // a single column, so the gap is vertical.
  await dragTo(
    page,
    first,
    lastBox.x + lastBox.width / 2,
    lastBox.y + lastBox.height - 2,
  );

  const expected = [...before.slice(1), before[0]];
  await expect.poll(() => order(page), { timeout: 15_000 }).toEqual(expected);
  expect(commits.count).toBe(1);

  // Written down rather than only rearranged on screen.
  await page.reload();
  await page.getByRole("tab", { name: "Arrange" }).click();
  expect(await order(page)).toEqual(expected);
});

test("the public floor draws the order the config tool arranged", async ({
  page,
}) => {
  await arrange(page);
  const arranged = (await order(page)).filter((id) => id !== "loose");

  await page.goto("/");

  // The lid is drawn as a band on its rack rather than as a container of its
  // own, so it is not among what the floor lays out.
  expect(await floorOrder(page)).toEqual(arranged);
});

test("a drag that lands where it started saves nothing", async ({ page }) => {
  await arrange(page);

  const before = await order(page);
  const row = page.locator(`[data-tile-id="${before[1]}"]`);
  const box = (await row.boundingBox())!;

  const commits = countCommits(page);

  // Picked up and put back down on itself. Both gaps either side of a row are
  // where that row already is, so this is a click rather than a move — and the
  // click the browser fires afterwards has to be swallowed too, or it opens the
  // rack the user was only dragging.
  await dragTo(page, row, box.x + box.width / 2, box.y + box.height / 2 + 4);

  expect(commits.count).toBe(0);
  expect(page.url()).toContain("/admin/racks");
  expect(await order(page)).toEqual(before);
});

test("the keyboard moves a rack without a pointer", async ({ page }) => {
  await arrange(page);

  const before = await order(page);
  const first = page.locator(`[data-tile-id="${before[0]}"] button`);

  await first.focus();
  await first.press("End");
  await first.press("Enter");

  await expect
    .poll(() => order(page), { timeout: 15_000 })
    .toEqual([...before.slice(1), before[0]]);
});

test("the loose devices stand where they were put, not always last", async ({
  page,
}) => {
  await arrange(page);

  // Deliberately not asserting where the bucket starts. The suite is serial and
  // the tests above have already rearranged the floor, so the only honest
  // starting point is whatever the order happens to be now.
  const before = await order(page);
  expect(before).toContain("loose");

  const loose = page.locator('[data-tile-id="loose"]');
  const firstBox = (await page
    .locator(`[data-tile-id="${before[0]}"]`)
    .boundingBox())!;

  // Above the first row's midpoint, which is the gap before everything.
  await dragTo(page, loose, firstBox.x + firstBox.width / 2, firstBox.y + 2);

  await expect
    .poll(() => order(page), { timeout: 15_000 })
    .toEqual(["loose", ...before.filter((id) => id !== "loose")]);

  // The whole point of giving the bucket a position: the viewer has always
  // drawn it after everything else, and now it does not.
  await page.goto("/");
  const drawn = await page
    .locator("[data-rack-id], [data-loose-group]")
    .evaluateAll((nodes) =>
      nodes.map(
        (node) => (node as HTMLElement).dataset.rackId ?? "loose",
      ),
    );
  expect(drawn[0]).toBe("loose");
});

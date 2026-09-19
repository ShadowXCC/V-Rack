import { expect, test } from "@playwright/test";

/**
 * Dragging a device between units.
 *
 * The regression this guards: the drop was committed from inside a `setDrag`
 * updater, which React runs during render — so saving the move was an update to
 * a component React was not rendering, and an updater it chose to run twice
 * saved the move twice. Counting the server actions is the real assertion here;
 * `moveDevice` is idempotent, so the rack looks identical either way.
 *
 * Note that the suite runs a production build, where React's setState-in-render
 * warning does not exist. This proves the behaviour — one commit, landing where
 * it was dropped — not the absence of the console message.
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
function countCommits(page: import("@playwright/test").Page) {
  const state = { count: 0 };
  page.on("request", (request) => {
    if (request.method() === "POST" && request.headers()["next-action"]) {
      state.count++;
    }
  });
  return state;
}

test("dragging a device to a free unit commits the move once", async ({
  page,
}) => {
  await page.goto("/admin/racks/r-main");

  // Located by id, not by name: 01-setup-and-lab renames this one.
  const device = page.locator('[data-device-id="d-r630"]').first();
  await device.scrollIntoViewIfNeeded();
  const box = (await device.boundingBox())!;

  const commits = countCommits(page);

  // The device is 1U, so its own height is one unit in pixels — self-calibrating
  // against whatever zoom the editor starts at. The rack numbers bottom-up, so
  // U18 to U15 is three units down the screen. U15 is the gap between the
  // equipment shelf at U14 and the disk shelf spanning U16-17.
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + box.height * 3, { steps: 10 });
  await page.mouse.up();

  await expect(device).toHaveAttribute("aria-label", /at U15/, {
    timeout: 15_000,
  });
  // The unit it left is offered again, and the one it took is not.
  await expect(
    page.getByRole("button", { name: "Add a device at U18" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Add a device at U15" }),
  ).toHaveCount(0);

  expect(commits.count).toBe(1);

  // It is really in the database, not just on screen.
  await page.reload();
  await expect(
    page.locator('[data-device-id="d-r630"]').first(),
  ).toHaveAttribute("aria-label", /at U15/);
});

test("dropping onto an occupied unit saves nothing", async ({ page }) => {
  await page.goto("/admin/racks/r-main");

  // Left at U15 by the test above, with the disk shelf directly over it.
  const device = page.locator('[data-device-id="d-r630"]').first();
  await device.scrollIntoViewIfNeeded();
  const box = (await device.boundingBox())!;

  const commits = countCommits(page);

  // One unit up is U16, the bottom half of the disk shelf.
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y - box.height, { steps: 6 });
  await page.mouse.up();

  // The refusal is spoken, so it is in the live region rather than on screen.
  await expect(page.locator('[role="status"]')).toHaveText(
    /already mounted there/,
  );
  await expect(device).toHaveAttribute("aria-label", /at U15/);
  expect(commits.count).toBe(0);
});

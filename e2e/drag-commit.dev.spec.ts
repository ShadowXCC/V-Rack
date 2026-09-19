import { expect, test } from "@playwright/test";

/**
 * The drag commit, watched in development, where React tells the truth.
 *
 * The regression: the drop was committed from inside a `setDrag` updater.
 * React runs updaters during render, so saving the move was an update to a
 * component it was not rendering, and an updater it chose to run twice saved
 * the move twice.
 *
 * Neither symptom is observable in the production build the rest of the suite
 * uses — the warning is compiled out, and React's eager path happens to run the
 * updater once, in the event handler. Strict Mode, on by default in the app
 * router in development, invokes it again during render, which makes both
 * symptoms deterministic. Hence this server, and this file.
 */

const USERNAME = "e2e-admin";
const PASSWORD = "an-adequately-long-passphrase";

test("committing a drag does not update the editor during render", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(error.message));

  // This server has a data directory of its own, so it starts at the wizard.
  // The demo lab is seeded by default, which is what gives us a rack to drag in.
  //
  // Loaded twice on purpose: a dev server compiles a route on first request, and
  // a page served mid-compile holds action ids the finished build no longer has.
  // The reload is what makes the submit below deterministic.
  await page.goto("/admin/setup");
  await page.waitForLoadState("networkidle");
  await page.reload();
  await page.fill("#siteTitle", "E2E Dev Lab");
  await page.fill("#username", USERNAME);
  await page.fill("#password", PASSWORD);
  await page.fill("#confirm", PASSWORD);
  await page.getByRole("button", { name: /create account/i }).click();
  await expect(page).toHaveURL(/\/admin$/, { timeout: 60_000 });

  await page.goto("/admin/racks/r-main");
  const device = page.locator('[data-device-id="d-r630"]').first();
  await device.scrollIntoViewIfNeeded();
  const box = (await device.boundingBox())!;

  // Counted only from here, so the wizard's own action is not in the total.
  let commits = 0;
  page.on("request", (request) => {
    if (request.method() === "POST" && request.headers()["next-action"]) {
      commits++;
    }
  });

  // U18 down to the free U15, measured in the device's own 1U height.
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + box.height * 3, { steps: 10 });
  await page.mouse.up();

  await expect(device).toHaveAttribute("aria-label", /at U15/, {
    timeout: 30_000,
  });

  expect(errors.filter((e) => /Cannot update a component/.test(e))).toEqual([]);
  // Strict Mode runs the commit path twice if it sits in a state updater.
  expect(commits).toBe(1);
});

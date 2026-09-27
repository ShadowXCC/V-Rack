import { expect, test } from "@playwright/test";

/**
 * Software has its own page.
 *
 * It used to be a third tab on the network editor, which meant answering "what
 * does this run" through a form about cabling. What is guarded here is that
 * the move is complete — the network page no longer offers it, the deep link
 * from a rack lands on the new page — and that the three things the move
 * bought work: the catalogue prefill, editing a row in place, and the guard
 * that stops a stack being nested inside itself.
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

test("the cabling pages are only about ports and cables", async ({
  page,
}) => {
  await page.goto("/admin/cabling/network");

  await expect(page.getByRole("tab", { name: /^Cables/ })).toBeVisible();
  await expect(page.getByRole("tab", { name: "Ports" })).toBeVisible();
  await expect(page.getByRole("tab", { name: /^Software/ })).toHaveCount(0);
});

test("a device's software is one click from its rack", async ({ page }) => {
  await page.goto("/admin/racks/r-main");
  await page.locator('[data-device-id="d-r730"]').first().click();

  await page.getByRole("tab", { name: "Software" }).click();
  await page.getByRole("button", { name: /Manage software stack/ }).click();

  await expect(page).toHaveURL(/\/admin\/software\?device=d-r730/);
  await expect(page.getByText("Proxmox VE").first()).toBeVisible();
});

test("the catalogue fills in what it knows", async ({ page }) => {
  await page.goto("/admin/software?device=d-pi-1");

  await page.getByRole("button", { name: "Add" }).click();
  await page.selectOption("#w-cat", "pi-hole");

  await expect(page.locator("#w-name")).toHaveValue("Pi-hole");
  await expect(page.locator("#w-vendor")).toHaveValue("Pi-hole");
  // Kind comes from the catalogue too, not from whatever was selected.
  await expect(page.locator("#w-kind")).toHaveValue("service");
});

test("a workload can be corrected without deleting it", async ({ page }) => {
  await page.goto("/admin/software?device=d-r730");

  await page.getByRole("button", { name: "Edit Proxmox VE" }).click();
  await expect(page.locator("#w-name")).toHaveValue("Proxmox VE");

  await page.fill("#w-ver", "8.4");
  await page.getByRole("button", { name: "Save changes" }).click();

  // Reloaded rather than trusted: the point is that it reached SQLite.
  await page.goto("/admin/software?device=d-r730");
  await expect(page.getByText("8.4")).toBeVisible();

  // And the children it used to hold are still hanging off it, which a
  // delete-and-re-add would have quietly re-parented.
  await expect(page.getByText("TrueNAS SCALE")).toBeVisible();
});

test("resources are optional, and saved when given", async ({ page }) => {
  await page.goto("/admin/software?device=d-pi-1");

  await page.getByRole("button", { name: "Add" }).click();
  await page.fill("#w-name", "Unbound");
  await page.getByRole("button", { name: /Resources and link/ }).click();
  await page.fill("#w-vcpu", "2");
  await page.fill("#w-ram", "2048");
  // Left blank on purpose: the action rejects anything not strictly positive,
  // so an empty box has to travel as null rather than 0 or NaN.
  await page.getByRole("button", { name: "Add", exact: true }).last().click();

  await page.goto("/admin/software?device=d-pi-1");
  await expect(page.getByText("Unbound")).toBeVisible();

  // A zero is the same as saying nothing, not a rejected save.
  await page.getByRole("button", { name: "Edit Unbound" }).click();
  await expect(page.locator("#w-vcpu")).toHaveValue("2");
  await page.fill("#w-vcpu", "0");
  await page.getByRole("button", { name: "Save changes" }).click();

  await page.goto("/admin/software?device=d-pi-1");
  await page.getByRole("button", { name: "Edit Unbound" }).click();
  await expect(page.locator("#w-vcpu")).toHaveValue("");
  await expect(page.locator("#w-ram")).toHaveValue("2048");
});

test("a stack cannot be nested inside itself", async ({ page }) => {
  await page.goto("/admin/software?device=d-r730");

  await page.getByRole("button", { name: "Edit Proxmox VE" }).click();

  // Its own descendants would make a cycle, and a cycle has no root — every
  // row in it would vanish from every view while staying in the database.
  const options = page.locator("#w-parent option");
  await expect(options).toHaveText([/Directly on the hardware/]);
});

test("visitors get a page for the whole stack", async ({ page }) => {
  await page.goto("/software");

  await expect(
    page.getByRole("heading", { name: "Software", exact: true }),
  ).toBeVisible();
  await expect(page.getByText("Jellyfin")).toBeVisible();
  // Exact: the page's own description mentions virtual machines too.
  await expect(
    page.getByText("Virtual machines", { exact: true }),
  ).toBeVisible();
});

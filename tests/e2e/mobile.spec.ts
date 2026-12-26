import { expect, test, type Page } from "@playwright/test";

// Runs in the "mobile" Playwright project (phone-sized, touch). Guards the rules in mobile.md:
// no sideways scrolling, bottom navigation, big enough tap targets, inputs that don't zoom on iOS.

const devLogin = async (page: Page, email: string) => {
  await page.goto("/dev-login?returnTo=/setup");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Sign in" }).click();
};

const nav = (page: Page) => page.getByRole("navigation", { name: "Main" });

// how far the page can scroll sideways (should be 0)
// buttons whose label doesn't fit (cut off), e.g. ["Add agai"]
const clippedButtonText = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll("button, button *")]
      .filter((e) => (e as HTMLElement).offsetParent && e.scrollWidth > e.clientWidth + 1)
      .map((e) => e.textContent?.trim())
      .filter(Boolean)
  );

const horizontalOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test("no page scrolls sideways on a phone, in any appearance", async ({ page }) => {
  await page.goto("/");
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);

  await devLogin(page, "alice@extract.local");
  await expect(page).toHaveURL(/\/home\//);

  for (const appearance of ["Dark", "Light", "A mode"]) {
    // phones choose the appearance from the account menu
    await page.getByRole("button", { name: "Account menu" }).click();
    await page.getByRole("menuitem", { name: appearance }).click();
    for (const tab of ["Home", "Transactions", "Reports", "Savings"]) {
      await nav(page).getByRole("link", { name: tab }).click();
      await page.waitForLoadState("networkidle");
      expect(await horizontalOverflow(page), `${tab} in ${appearance}`).toBeLessThanOrEqual(0);
    }
  }

  // the tab bar stays pinned to the bottom of the screen, and the end of a long page
  // can be scrolled fully above it
  await nav(page).getByRole("link", { name: "Reports" }).click();
  const lastLine = page.getByText("The current month is included");
  await expect(lastLine).toBeVisible();
  const viewportHeight = page.viewportSize()!.height;
  for (const y of [0, 600, 100_000]) {
    await page.evaluate((top) => window.scrollTo(0, top), y);
    const bar = (await nav(page).boundingBox())!;
    expect(Math.round(bar.y + bar.height), `tab bar at scroll ${y}`).toBeGreaterThanOrEqual(viewportHeight - 1);
  }
  const bar = (await nav(page).boundingBox())!;
  const text = (await lastLine.boundingBox())!;
  expect(text.y + text.height, "last line clears the tab bar").toBeLessThanOrEqual(bar.y);

  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("menuitem", { name: "Settings" }).click();
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  expect(await horizontalOverflow(page), "Settings").toBeLessThanOrEqual(0);

  await nav(page).getByRole("link", { name: "Transactions" }).click();
  await page.locator('[data-testid="transaction-item"]').first().click();
  await expect(page.getByRole("heading", { name: "Details" })).toBeVisible(); // shortened on phones
  expect(await horizontalOverflow(page), "Transaction details").toBeLessThanOrEqual(0);
  expect(await clippedButtonText(page), "button text cut off on Transaction details").toEqual([]);
});

test("bottom navigation, full-screen add, and a list instead of a table", async ({ page }) => {
  await devLogin(page, `phone-${Date.now()}@e2e.local`);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/home\//);

  // tap targets in the bottom bar are at least 44px tall
  const links = nav(page).getByRole("link");
  await expect(links).toHaveCount(4);
  for (const box of await Promise.all((await links.all()).map((l) => l.boundingBox()))) {
    expect(box!.height).toBeGreaterThanOrEqual(44);
  }

  await nav(page).getByRole("button", { name: "Add transaction" }).click();
  const dialog = page.getByRole("dialog", { name: "Add transaction" });
  await expect(dialog).toBeVisible();
  const dialogBox = await dialog.boundingBox();
  expect(dialogBox!.width).toBeGreaterThanOrEqual(page.viewportSize()!.width - 1); // full screen

  // 16px+ text so iOS doesn't zoom into the field
  const fontSize = await dialog.getByRole("textbox", { name: "Name" }).evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  expect(fontSize).toBeGreaterThanOrEqual(16);

  await dialog.getByRole("textbox", { name: "Name" }).fill("Kaya toast");
  await dialog.getByLabel("Amount").fill("3.5");
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await expect(dialog).toBeHidden();

  // the "Added" message sits above the tab bar, so + still works straight away
  const toast = page.getByText(/Added Kaya toast/);
  await expect(toast).toBeVisible();
  const toastBox = await toast.boundingBox();
  const navBox = await nav(page).boundingBox();
  expect(toastBox!.y + toastBox!.height).toBeLessThanOrEqual(navBox!.y);
  await nav(page).getByRole("button", { name: "Add transaction" }).click();
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();

  await nav(page).getByRole("link", { name: "Transactions" }).click();
  await expect(page.locator("table")).toHaveCount(0);
  await expect(page.locator('[data-testid="transaction-item"]', { hasText: "Kaya toast" })).toBeVisible();

  // import and export share a menu, so the list starts near the top of the screen
  await expect
    .poll(async () => (await page.getByTestId("transaction-item").first().boundingBox())?.y)
    .toBeLessThan(page.viewportSize()!.height * 0.65); // with the one-time swipe tip showing
  await page.getByRole("button", { name: "Import or export" }).click();
  await expect(page.getByRole("menuitem", { name: "Export CSV" })).toBeEnabled();
  await page.getByRole("menuitem", { name: /Import/ }).click();
  await expect(page.getByRole("dialog", { name: "Import transactions" })).toBeVisible();
  await page.keyboard.press("Escape");

  // account menu has Settings and Log out
  await page.getByRole("button", { name: "Account menu" }).click();
  await expect(page.getByRole("menuitem", { name: "Log out" })).toBeVisible();
});

// swipes need real touch input, which Playwright only sends through the DevTools protocol
const touchDrag = async (page: Page, from: { x: number; y: number }, to: { x: number; y: number }) => {
  const cdp = await page.context().newCDPSession(page);
  const send = (type: string, p?: { x: number; y: number }) =>
    cdp.send("Input.dispatchTouchEvent", { type, touchPoints: p ? [p] : [] });
  await send("touchStart", from);
  for (let i = 1; i <= 8; i++) {
    await send("touchMove", { x: from.x + ((to.x - from.x) * i) / 8, y: from.y + ((to.y - from.y) * i) / 8 });
    await page.waitForTimeout(16);
  }
  await send("touchEnd");
  await cdp.detach();
};

const rowCentre = async (page: Page, name: string) => {
  const row = page.getByTestId("transaction-item").filter({ hasText: name });
  // clear of the tab bar and any message above it
  await row.evaluate((el) => el.scrollIntoView({ block: "center" }));
  // wait until the list has stopped moving (loading, the page's slide-in)
  let box = (await row.boundingBox())!;
  await expect
    .poll(async () => {
      const prev = box.y;
      await page.waitForTimeout(100);
      box = (await row.boundingBox())!;
      return Math.abs(box.y - prev);
    })
    .toBeLessThan(1);
  return { y: box.y + box.height / 2, width: box.width };
};

for (const reducedMotion of ["no-preference", "reduce"] as const) {
  test(`gestures work with ${reducedMotion === "reduce" ? "reduced" : "normal"} motion`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion });
    await devLogin(page, `swipe-${reducedMotion}-${Date.now()}@e2e.local`);
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page).toHaveURL(/\/home\//);

    const dialog = page.getByRole("dialog", { name: "Add transaction" });
    await nav(page).getByRole("button", { name: "Add transaction" }).click();
    await dialog.getByRole("textbox", { name: "Name" }).fill("Bubble tea");
    await dialog.getByLabel("Amount").fill("4.2");
    await dialog.getByRole("button", { name: "Add", exact: true }).click();
    await expect(dialog).toBeHidden();

    // the welcome and "Added" messages would sit over the list
    for (const close of await page.locator(".mantine-Notification-closeButton").all()) await close.click();
    await nav(page).getByRole("link", { name: "Transactions" }).click();
    // Home lists the same transaction, so wait for the page to change
    await expect(page.getByRole("heading", { name: "Transactions" })).toBeVisible();
    const row = page.getByTestId("transaction-item").filter({ hasText: "Bubble tea" });
    await expect(row).toBeVisible();

    // swipe right: add it again, prefilled
    let { y, width } = await rowCentre(page, "Bubble tea");
    await touchDrag(page, { x: width * 0.3, y }, { x: width - 10, y });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("textbox", { name: "Name" })).toHaveValue("Bubble tea");
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();

    // swipe left: delete, with undo
    ({ y, width } = await rowCentre(page, "Bubble tea"));
    await touchDrag(page, { x: width - 10, y }, { x: 20, y });
    await expect(row).toHaveCount(0);
    await page.getByRole("alert").filter({ hasText: "Deleted Bubble tea" }).getByRole("button", { name: "Undo" }).click();
    await expect(row).toBeVisible();

    // swipe sideways on the page: previous month, then back
    await touchDrag(page, { x: 60, y: 300 }, { x: width - 20, y: 305 });
    await expect(page).toHaveURL(/month=\d{4}-\d{2}/);
    const previous = new URL(page.url()).searchParams.get("month");
    // let the first flick's momentum settle, or the emulated touch drops the next one
    await page.waitForTimeout(500);
    await touchDrag(page, { x: width - 20, y: 300 }, { x: 60, y: 305 });
    await expect(page).not.toHaveURL(new RegExp(`month=${previous}`));
    await expect(row).toBeVisible();
  });
}

test("amounts in a currency with a long code fit on a phone", async ({ page }) => {
  await devLogin(page, `sgd-${Date.now()}@e2e.local`);
  await page.getByRole("textbox", { name: "Currency" }).click();
  await page.getByRole("option", { name: "SGD" }).click();
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/home\//);
  await page.getByLabel("Quick add").fill("rent 3200");
  await page.getByLabel("Quick add").press("Enter");
  await expect(page.getByTestId("transaction-item")).toHaveCount(1);

  await nav(page).getByRole("link", { name: "Reports" }).click();
  const ticks = page.locator(".recharts-cartesian-axis-tick-value");
  await expect(ticks.filter({ hasText: "3.2k" }).first()).toBeVisible();
  // every label on the money axis is inside its card, which cuts off anything past its edge
  const cutOff = await ticks.evaluateAll((all) =>
    all.filter((t) => t.getBoundingClientRect().left < t.closest(".mantine-Card-root")!.getBoundingClientRect().left).map((t) => t.textContent)
  );
  expect(cutOff).toEqual([]);
});

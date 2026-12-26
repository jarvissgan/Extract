import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

// Signs in through the offline dev login page.
const devLogin = async (page: Page, email: string) => {
  await page.goto("/dev-login?returnTo=/setup");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Sign in" }).click();
};

const uniqueEmail = (name: string) => `${name}-${Date.now()}@e2e.local`;

test("seeded user sees their dashboard and can open a transaction with the keyboard", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Get started" }).click();
  await page.getByRole("button", { name: /Dev \(dev@extract\.local\)/ }).click();

  await expect(page).toHaveURL(/\/home\/\w+/);
  await expect(page.getByRole("heading", { name: "Hello, Dev" })).toBeVisible();
  await expect(page.getByText("Left to spend")).toBeVisible();
  await expect(page.locator("tbody tr").first()).toBeVisible();

  // keyboard: focus the first transaction link and press Enter
  const firstLink = page.locator("tbody tr a").first();
  const name = await firstLink.innerText();
  await firstLink.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Transaction details" })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Name" })).toHaveValue(name);
});

test("a new user can sign up, add a repeating transaction and see it in their currency", async ({ page }) => {
  await devLogin(page, uniqueEmail("newbie"));

  await expect(page.getByRole("heading", { name: "Finish setting up your account" })).toBeVisible();
  await page.getByRole("textbox", { name: "Currency" }).click();
  await page.getByRole("option", { name: "SGD" }).click();
  await page.getByLabel("Monthly budget").fill("800");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/home\/\w+/);

  await page.getByRole("button", { name: "Add transaction" }).click();
  const dialog = page.getByRole("dialog", { name: "Add transaction" });
  await dialog.getByRole("textbox", { name: "Name" }).fill("Gym membership");
  await dialog.getByLabel("Amount").fill("45");
  await dialog.getByLabel(/Repeat monthly/).check();
  await dialog.getByRole("button", { name: "Add", exact: true }).click();

  await expect(page.getByRole("link", { name: "Gym membership" })).toBeVisible();
  await expect(page.getByText("SGD 45.00").or(page.getByText("S$45.00")).first()).toBeVisible();
  await expect(page.getByText("SGD 800.00 budget").or(page.getByText("S$800.00 budget"))).toBeVisible();

  await page.getByText("Settings", { exact: true }).click();
  await page.getByRole("tab", { name: "Recurring" }).click();
  const recurring = page.getByRole("row", { name: /Gym membership/ });
  await expect(recurring).toBeVisible();
  await expect(recurring.getByRole("switch")).toBeChecked();
});

test("custom categories can be added and used", async ({ page }) => {
  await devLogin(page, uniqueEmail("categories"));
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/home\/\w+/);

  await page.getByText("Settings", { exact: true }).click();
  await page.getByRole("tab", { name: "Categories" }).click();
  await page.getByLabel("New category").fill("Pets");
  await page.getByRole("button", { name: "Add", exact: true }).first().click();
  await expect(page.locator(".mantine-Badge-label", { hasText: "Pets" })).toBeVisible();

  // a name that already exists (custom or built-in) is explained next to the field
  for (const taken of ["pets", "Travel"]) {
    await page.getByLabel("New category").fill(taken);
    await page.getByRole("button", { name: "Add", exact: true }).first().click();
    await expect(page.getByText(/You already have a “(Pets|Travel)” category/)).toBeVisible();
  }
  await page.getByLabel("New category").fill("");

  await page.getByRole("button", { name: "Add transaction" }).click();
  const dialog = page.getByRole("dialog", { name: "Add transaction" });
  await dialog.getByRole("textbox", { name: "Name" }).fill("Dog food");
  await dialog.getByLabel("Amount").fill("30");
  await dialog.getByRole("textbox", { name: "Category" }).click();
  await page.getByRole("option", { name: "Pets" }).click();
  await dialog.getByRole("button", { name: "Add", exact: true }).click();

  await page.getByText("Transactions", { exact: true }).click();
  await expect(page.getByRole("row", { name: /Dog food/ }).getByText("Pets")).toBeVisible();
});

test("transactions can be searched, exported and imported", async ({ page }) => {
  await devLogin(page, uniqueEmail("csv"));
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/home\/\w+/);
  await page.getByText("Transactions", { exact: true }).click();

  const today = new Date().toISOString().slice(0, 10);
  const csv = [
    "date,name,amount,category,note",
    `${today},Coffee,4.50,Food,`,
    `${today},"Train, return",3.20,transport,commute`,
    `${today},Book,12,,`,
  ].join("\n");

  await page.getByRole("button", { name: "Import", exact: true }).click();
  await page.locator('input[type="file"]').setInputFiles({ name: "t.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  const dialog = page.getByRole("dialog", { name: "Import transactions" });
  await expect(dialog.getByTestId("statement-row")).toHaveCount(3);
  // blank category: guessed from the name, like statements
  await expect(dialog.getByRole("combobox", { name: "Category for Book" })).toHaveValue("other");
  await dialog.getByRole("button", { name: "Import 3 transactions" }).click();
  await expect(page.locator("tbody tr")).toHaveCount(3);

  // the same file again: everything is caught as a duplicate
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await page.locator('input[type="file"]').setInputFiles({ name: "t.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await expect(dialog.getByText("Already in app")).toHaveCount(3);
  await expect(dialog.getByRole("button", { name: "Import 0 transactions" })).toBeDisabled();
  await dialog.getByRole("button", { name: "Cancel" }).click();

  await page.getByLabel("Search transactions").fill("train");
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await expect(page.getByRole("link", { name: "Train, return" })).toBeVisible();

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export CSV" }).click();
  const file = await (await download).path();
  const { readFile } = await import("node:fs/promises");
  const exported = await readFile(file, "utf8");
  expect(exported.split("\n")[0]).toBe("date,name,amount,type,category,note");
  expect(exported).toContain('"Train, return",3.20,expense,Transport,commute');
});

test("bad CSV rows are reported and good ones can still be imported", async ({ page }) => {
  await devLogin(page, uniqueEmail("badcsv"));
  await page.getByRole("button", { name: "Create account" }).click();
  await page.getByText("Transactions", { exact: true }).click();

  await page.getByRole("button", { name: "Import", exact: true }).click();
  const csv = "date,name,amount\nnot a date,Coffee,4\n2026-01-01,Tea,abc\n2026-01-02,Juice,-3.5";
  await page.locator('input[type="file"]').setInputFiles({ name: "bad.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText(/Line 2: can't read the date/)).toBeVisible();
  await expect(dialog.getByText(/Line 3: can't read the amount/)).toBeVisible();
  // a negative amount is read as an expense
  await expect(dialog.getByTestId("statement-row")).toHaveCount(1);
  await expect(dialog.getByRole("button", { name: "Import 1 transaction" })).toBeEnabled();
});

test("a digibank transaction history CSV is read with its own columns, in a batch with a PDF", async ({ page }) => {
  await devLogin(page, uniqueEmail("history"));
  await page.getByRole("button", { name: "Create account" }).click();
  await page.getByText("Transactions", { exact: true }).click();
  const csv = [
    '"Account Details For:","POSB Savings Account 123-45678-9",,,,,,,,,,',
    '"",,,,,,,,,,,',
    '"Transaction Date","Value Date","Statement Code","Description","Supplementary Code","Supplementary Code Description","Client Reference","Additional Reference","Status","Currency","Debit Amount","Credit Amount"',
    '"06 Oct 2026","","POS","UMC TOAST BOX   SI SGP 05OCT","UMC TOAST BOX   SI SGP 05OCT","Point-of-Sale Transaction","","","Settled","SGD",6.8,""',
    '"05 Oct 2026","","TOP","TOP-UP TO PAYLAH! : 91234567","TOP TOP-UP TO PAYLAH! :","Advice","","","Settled","SGD",20,""',
  ].join("\n");
  await page.getByRole("button", { name: "Import", exact: true }).click();
  // a batch: the history CSV and a card statement PDF together
  await page.locator('input[type="file"]').setInputFiles([
    { name: "transaction_history.csv", mimeType: "text/csv", buffer: Buffer.from(csv) },
    { name: "dbs-card.pdf", mimeType: "application/pdf", buffer: readFileSync("tests/fixtures/dbs-card.pdf") },
  ]);
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByTestId("statement-row")).toHaveCount(2 + 12);
  await dialog.getByRole("button", { name: "None" }).click();
  await dialog.getByRole("checkbox", { name: "Import TOAST BOX" }).check();
  await dialog.getByRole("checkbox", { name: "Import PayLah! top-up" }).check();
  await expect(dialog.getByRole("combobox", { name: "Category for TOAST BOX" })).toHaveValue("food");
  await expect(dialog.getByRole("checkbox", { name: "Import PayLah! top-up" })).toBeChecked();
  await dialog.getByRole("button", { name: "Import 2 transactions" }).click();
  await expect(page).toHaveURL(/month=2026-10/);
  await expect(page.getByRole("link", { name: "TOAST BOX" })).toBeVisible();
});

test("another user's sqid in the URL redirects to your own account", async ({ page }) => {
  await devLogin(page, "alice@extract.local");
  await expect(page).toHaveURL(/\/home\/(\w+)/);
  const own = page.url().split("/home/")[1];

  await page.goto("/home/NotMine123");
  await expect(page).toHaveURL(new RegExp(`/home/${own}`));
});

const signUp = async (page: Page, name: string, budget?: string) => {
  await devLogin(page, uniqueEmail(name));
  if (budget) await page.getByLabel("Monthly budget").fill(budget);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/home\/\w+/);
};

const addTransaction = async (page: Page, name: string, amount: string, type: "Expense" | "Income" = "Expense") => {
  await page.getByRole("button", { name: "Add transaction" }).click();
  const dialog = page.getByRole("dialog", { name: "Add transaction" });
  // opening moves the focus to Name; typing before that would put the amount there
  await expect(dialog.getByRole("textbox", { name: "Name" })).toBeFocused();
  if (type === "Income") await dialog.getByText("Income", { exact: true }).click();
  await dialog.getByRole("textbox", { name: "Name" }).fill(name);
  await dialog.getByLabel("Amount").fill(amount);
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await expect(dialog).toBeHidden();
};

test("income shows on the dashboard, with net and budget alerts, and in reports", async ({ page }) => {
  await signUp(page, "income", "100");
  await addTransaction(page, "Salary", "3000", "Income");
  await addTransaction(page, "Groceries", "90");

  await expect(page.getByText("+$3,000.00").first()).toBeVisible();
  await expect(page.getByText("+$2,910.00")).toBeVisible(); // net
  await expect(page.getByText("Close to your budget")).toBeVisible();

  await addTransaction(page, "Dinner", "20");
  await expect(page.getByText("Over budget")).toBeVisible();

  await page.getByText("Reports", { exact: true }).click();
  await expect(page.getByRole("heading", { name: "Reports" })).toBeVisible();
  await expect(page.getByText("$2,890.00")).toBeVisible();
  await expect(page.getByText("96% of income")).toBeVisible();
});

test("rules categorize new transactions and bulk actions update many at once", async ({ page }) => {
  await signUp(page, "rules");
  await page.getByText("Settings", { exact: true }).click();
  await page.getByRole("tab", { name: "Categories" }).click();
  const ruleForm = page.locator("form", { has: page.getByLabel("Name contains") });
  await ruleForm.getByLabel("Name contains").fill("grab");
  await ruleForm.getByRole("textbox", { name: "Category" }).click();
  await page.getByRole("option", { name: "Transport" }).click();
  await page.getByRole("button", { name: "Add rule" }).click();
  await expect(page.getByRole("row", { name: /grab/ })).toBeVisible();

  await addTransaction(page, "GRAB to office", "12");
  await addTransaction(page, "Lunch", "8");
  await page.getByText("Transactions", { exact: true }).click();
  await expect(page.getByRole("row", { name: /GRAB to office/ }).getByText("Transport")).toBeVisible();

  await page.getByRole("checkbox", { name: "Select all" }).check();
  await expect(page.getByText("2 selected")).toBeVisible();
  await page.getByRole("textbox", { name: "Move to category" }).click();
  await page.getByRole("option", { name: "Food" }).click();
  await expect(page.locator("tbody").getByText("Food")).toHaveCount(2);

  await page.getByRole("checkbox", { name: "Select Lunch" }).check();
  await page.getByRole("button", { name: "Delete" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
  await expect(page.locator("tbody tr")).toHaveCount(1);
});

test("a savings goal fills up and celebrates with confetti when reached", async ({ page }) => {
  await signUp(page, "saver");
  await page.getByText("Savings", { exact: true }).click();
  await expect(page.getByText("Start your first savings goal")).toBeVisible();

  await page.getByRole("button", { name: "New goal" }).click();
  const goalDialog = page.getByRole("dialog", { name: "New savings goal" });
  await goalDialog.getByLabel("What are you saving for?").fill("Concert tickets");
  await goalDialog.getByLabel("Target").fill("200");
  await goalDialog.getByRole("button", { name: "Icon 🎁" }).click();
  await goalDialog.getByRole("button", { name: "Create goal" }).click();

  const card = page.getByLabel("Savings goal Concert tickets");
  await expect(card.getByText("0%")).toBeVisible();

  await card.getByRole("button", { name: "Add money" }).click();
  let dialog = page.getByRole("dialog", { name: /Concert tickets/ });
  await dialog.getByLabel("Amount").fill("150");
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await expect(card.getByText("75%")).toBeVisible();

  await card.getByRole("button", { name: "Add money" }).click();
  dialog = page.getByRole("dialog", { name: /Concert tickets/ });
  await dialog.getByRole("button", { name: /Fill the rest/ }).click();
  await dialog.getByRole("button", { name: "Add", exact: true }).click();

  await expect(page.getByRole("heading", { name: "Goal reached!" })).toBeVisible();
  await expect(page.locator("canvas")).toHaveCount(1); // the confetti
  await page.getByRole("button", { name: "Yay!" }).click();
  await expect(card.getByText(/Reached/)).toBeVisible();

  // can't take out more than is saved
  await card.getByRole("button", { name: "Take out" }).click();
  dialog = page.getByRole("dialog", { name: /Concert tickets/ });
  await dialog.getByLabel("Amount").fill("500");
  await dialog.getByRole("button", { name: "Take out", exact: true }).click();
  await expect(dialog.getByText("You can't take out more than you've saved.")).toBeVisible();
});

test("A mode switches to butter yellow and pink and is remembered", async ({ page }) => {
  await page.goto("/");
  await page.locator('[aria-label="A mode"]').first().click();
  await expect(page.locator("html")).toHaveAttribute("data-appearance", "a");
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(255, 248, 219)");

  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-appearance", "a");

  await page.locator('[aria-label="Dark"]').first().click();
  await expect(page.locator("html")).toHaveAttribute("data-appearance", "dark");
});

test("quick add saves from one line, reuses past amounts, and can be undone", async ({ page }) => {
  await signUp(page, "quick");
  const bar = page.getByLabel("Quick add");

  await bar.fill("coffee 4.50");
  await expect(page.getByText("Enter to add:")).toBeVisible();
  await bar.press("Enter");
  await expect(page.getByRole("link", { name: "coffee" })).toHaveCount(1);
  await expect(bar).toHaveValue("");

  // a name used before reuses its amount
  await bar.fill("Coffee");
  await expect(page.getByText("same as last time")).toBeVisible();
  await bar.press("Enter");
  await expect(page.getByRole("link", { name: "coffee" })).toHaveCount(2);

  await bar.fill("+500 bonus");
  await bar.press("Enter");
  await expect(page.getByText("+$500.00").first()).toBeVisible();

  await bar.fill("lunch 12 #fo");
  await expect(page.locator("form").getByText("Food").or(page.getByText("FOOD")).first()).toBeVisible();
  await bar.press("Enter");
  await expect(page.getByRole("row", { name: /lunch/ }).getByText("Food")).toBeVisible();

  await bar.fill("taxi 9 #nonsense");
  await expect(page.getByText("No category called #nonsense")).toBeVisible();
  await bar.fill("taxi");
  await bar.press("Enter");
  await expect(page.getByText("Add an amount, e.g. coffee 4.50")).toBeVisible();

  // undo the last add
  await bar.fill("mistake 99");
  await bar.press("Enter");
  await expect(page.getByRole("link", { name: "mistake" })).toBeVisible();
  await page.locator(".mantine-Notification-root", { hasText: "Added mistake" }).getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("link", { name: "mistake" })).toHaveCount(0);
});

test("N opens the add dialog, suggestions fill in amounts, and Add another keeps it open", async ({ page }) => {
  await signUp(page, "keys");
  await page.getByLabel("Quick add").fill("Bubble tea 6.80");
  await page.getByLabel("Quick add").press("Enter");
  await expect(page.getByRole("link", { name: "Bubble tea" })).toBeVisible();

  await page.locator("body").click({ position: { x: 5, y: 300 } });
  await page.keyboard.press("n");
  const dialog = page.getByRole("dialog", { name: "Add transaction" });
  await expect(dialog).toBeVisible();

  await dialog.getByRole("textbox", { name: "Name" }).fill("Bub");
  await page.getByRole("option", { name: "Bubble tea" }).click();
  await expect(dialog.getByLabel("Amount")).toHaveValue("$6.80");

  await dialog.getByRole("button", { name: "Add another" }).click();
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("textbox", { name: "Name" })).toHaveValue("");
  await dialog.getByRole("textbox", { name: "Name" }).fill("Snack");
  await dialog.getByLabel("Amount").fill("3");
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("link", { name: "Bubble tea" })).toHaveCount(2);
  await expect(page.getByRole("link", { name: "Snack" })).toBeVisible();

  // "/" jumps to quick add
  await page.locator("body").click({ position: { x: 5, y: 300 } });
  await page.keyboard.press("/");
  await expect(page.getByLabel("Quick add")).toBeFocused();
});

test("A mode shows Pooh and uses no gradients", async ({ page }) => {
  await signUp(page, "pooh");
  await page.locator('[aria-label="A mode"]').first().click();
  // decorative in the sidebar, so hidden from screen readers
  await expect(page.locator('svg[aria-label="Winnie-the-Pooh"]').first()).toBeVisible();

  const addButton = page.getByRole("button", { name: /Add transaction/ }).first();
  await expect(addButton).toHaveCSS("background-image", "none");
  await expect(page.locator("body")).not.toHaveCSS("background-image", /gradient/);

  await page.getByText("Savings", { exact: true }).click();
  await expect(page.getByText("Start your first savings goal")).toBeVisible();
  await expect(page.getByRole("img", { name: "Winnie-the-Pooh" })).toBeVisible();
});

test("DBS statement PDFs import with card payment credits unticked, and re-imports are caught as duplicates", async ({ page }) => {
  await signUp(page, "statement");
  await page.getByText("Transactions", { exact: true }).click();
  // the fake statements are from Sep–Oct 2026
  const fixtures = ["tests/fixtures/dbs-card.pdf", "tests/fixtures/dbs-account.pdf"];

  const openImporter = async () => {
    await page.getByRole("button", { name: "Import", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Import transactions" });
    await dialog.locator('input[type="file"]').setInputFiles(fixtures);
    await expect(dialog.getByTestId("statement-row")).toHaveCount(22);
    return dialog;
  };

  let dialog = await openImporter();
  await expect(dialog.getByText("is read on this device")).toHaveCount(0); // intro hidden once loaded
  // the card statement's 2 "payment received" credits start unticked; money leaving the
  // account (card bill payment, PayLah! top-up) is included
  await expect(dialog.getByRole("checkbox", { name: "Import Card bill payment" }).first()).not.toBeChecked();
  await expect(dialog.getByRole("checkbox", { name: "Import Credit card bill payment" })).toBeChecked();
  await expect(dialog.getByRole("combobox", { name: "Category for Credit card bill payment" })).toHaveValue("bills");
  await expect(dialog.getByRole("checkbox", { name: "Import PayLah! top-up" })).toBeChecked();
  await expect(dialog.getByRole("checkbox", { name: "Import Salary" })).toBeChecked();
  await expect(dialog.getByText("20 of 22 selected")).toBeVisible();
  await expect(dialog.getByRole("combobox", { name: "Category for NTUC FAIRPRICE TAMPINES" })).toHaveValue("groceries");

  await dialog.getByRole("button", { name: "Import 20 transactions" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Imported 20 transactions.")).toBeVisible();

  // the list jumps to the imported month and shows the new rows without a reload
  await expect(page).toHaveURL(/month=2026-10/);
  await expect(page.getByRole("link", { name: "Salary" })).toBeVisible();
  await expect(page.getByRole("link", { name: "PayLah! top-up" })).toBeVisible();

  // importing the same statements again: everything already there starts unticked
  dialog = await openImporter();
  await expect(dialog.getByText("Already in app")).toHaveCount(20);
  await expect(dialog.getByText("0 of 22 selected")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Import 0 transactions" })).toBeDisabled();
});

test("an expired login offers to log in again instead of a dead end", async ({ page }) => {
  await signUp(page, "expired");
  // the API starts rejecting the session (e.g. Auth0 couldn't renew the token)
  await page.route("**/api/user", (route) => route.fulfill({ status: 401, contentType: "application/json", body: '{"error":"Unauthorized"}' }));
  await page.reload();
  await expect(page.getByRole("heading", { name: "Please log in again" })).toBeVisible();
  await page.getByRole("button", { name: "Log in again" }).click();
  await expect(page).toHaveURL(/\/dev-login\?returnTo=/);
});

test("going back from a transaction returns to the month it was opened from", async ({ page }) => {
  await devLogin(page, "alice@extract.local");
  await expect(page).toHaveURL(/\/home\/\w+/);
  const month = new Date(new Date().getFullYear(), new Date().getMonth() - 2, 15).toISOString().slice(0, 7);
  await page.goto(page.url().split("?")[0].replace("/home/", "/transactions/") + `?month=${month}`);
  await page.locator('[data-testid="transaction-item"], tbody tr').first().click();
  await expect(page.getByRole("heading", { name: "Transaction details" })).toBeVisible();
  await page.getByRole("button", { name: "Back" }).click();
  await expect(page).toHaveURL(new RegExp(`/transactions/\\w+\\?month=${month}`));

  // the menu keeps the month too
  await page.getByRole("link", { name: "Home" }).or(page.getByText("Home", { exact: true })).first().click();
  await expect(page).toHaveURL(new RegExp(`/home/\\w+\\?month=${month}`));
});

test("the version is shown in Settings and at the bottom of the sidebar", async ({ page }) => {
  await devLogin(page, "alice@extract.local");
  await expect(page).toHaveURL(/\/home\/\w+/);
  await expect(page.getByTestId("sidebar-version")).toHaveText("Version dev");
  await page.getByText("Settings", { exact: true }).first().click();
  await page.getByRole("tab", { name: "Data & about" }).click();
  await expect(page.getByTestId("app-version")).toHaveText("dev");
  await expect(page.getByTestId("app-built-at")).toHaveText("Running from source");
});

test("people choose their own name at setup and can change it later", async ({ page }) => {
  // the login says "Login Name"; the person goes by something else
  await page.goto("/dev-login?returnTo=/setup");
  await page.getByLabel("Email").fill(uniqueEmail("rename"));
  await page.getByLabel("Name").fill("Login Name");
  await page.getByRole("button", { name: "Sign in" }).click();

  const nameField = page.getByRole("textbox", { name: "Your name" });
  await expect(nameField).toHaveValue("Login Name"); // suggested, not forced
  await nameField.fill("Kai Tan");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/home\/\w+/);
  await expect(page.getByRole("heading", { name: "Hello, Kai" })).toBeVisible();

  // a blank name isn't accepted
  await page.getByText("Settings", { exact: true }).first().click();
  const settingsName = page.getByRole("textbox", { name: "Name", exact: true }).first(); // the Account section
  await expect(settingsName).toHaveValue("Kai Tan");
  await settingsName.fill("   ");
  await page.getByRole("button", { name: "Save" }).first().click();
  await expect(page.getByText("Please enter your name")).toBeVisible();

  await settingsName.fill("Kaiden");
  await page.getByRole("button", { name: "Save" }).first().click();
  await expect(page.getByText("Settings saved.")).toBeVisible();
  await page.getByText("Home", { exact: true }).first().click();
  await expect(page.getByRole("heading", { name: "Hello, Kaiden" })).toBeVisible();
});

test("remember me: unticked logs out once the browser restarts, ticked stays logged in", async ({ page, context }) => {
  // closing the browser deletes session cookies but keeps saved data; clearCookies() does the same
  const restartBrowser = async () => {
    await context.clearCookies();
    await page.reload();
  };

  await page.goto("/dev-login?returnTo=/setup");
  await page.getByLabel("Remember me on this device").uncheck();
  await page.getByRole("button", { name: /Alice/ }).click();
  await expect(page).toHaveURL(/\/home\/\w+/);
  await page.reload(); // same browser session: still logged in
  await expect(page).toHaveURL(/\/home\/\w+/);

  await page.getByText("Settings", { exact: true }).first().click();
  await expect(page.getByRole("switch", { name: "Remember me on this device" })).not.toBeChecked();

  await restartBrowser();
  await expect(page.getByRole("button", { name: "Get started" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Account menu" })).toHaveCount(0);

  // ticked (the default from now on is the last choice, so tick it again)
  await page.goto("/dev-login?returnTo=/setup");
  await page.getByLabel("Remember me on this device").check();
  await page.getByRole("button", { name: /Alice/ }).click();
  await expect(page).toHaveURL(/\/home\/\w+/);
  await restartBrowser();
  await expect(page).toHaveURL(/\/home\/\w+/);
  await expect(page.getByRole("heading", { name: /Hello/ })).toBeVisible();
});

test("the eye button conceals amounts, and Settings sets whether they start hidden", async ({ page, context }) => {
  await signUp(page, "privacy", "1500");
  const hideButton = page.getByRole("button", { name: "Hide amounts" });
  await expect(page.getByText(/\$1,500\.00/).first()).toBeVisible();

  await hideButton.click();
  await expect(page.getByRole("button", { name: "Show amounts" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText(/\$1,500\.00/)).toHaveCount(0);
  await expect(page.getByText(/\$••••/).first()).toBeVisible();
  await page.reload(); // stays hidden for this visit
  await expect(page.getByText(/\$••••/).first()).toBeVisible();
  await page.getByRole("button", { name: "Show amounts" }).click();
  await expect(page.getByText(/\$1,500\.00/).first()).toBeVisible();

  // default: hidden on every new visit
  await page.getByText("Settings", { exact: true }).first().click();
  await page.getByText("Hide amounts by default").click();
  await expect(page.getByText("Amounts will start hidden.")).toBeVisible();
  const newVisit = await context.newPage(); // a new tab starts a new visit
  await newVisit.goto(page.url().replace(/\/settings.*/, "/"));
  await newVisit.getByRole("button", { name: /Go to dashboard/ }).click();
  await expect(newVisit.getByRole("button", { name: "Show amounts" })).toBeVisible();
  await expect(newVisit.getByText(/\$1,500\.00/)).toHaveCount(0);
});

test("bills still to come are set aside from what's left to spend, and listed", async ({ page }) => {
  // the 10th, with the rules fixed, so the result doesn't depend on the day the test runs
  const now = new Date();
  const tenth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 10, 3));
  await page.clock.setFixedTime(tenth);
  const rule = (name: string, amount: string, day_of_month: number, transaction_type = "expense") => ({
    recurring_uuid: name, transaction_type, name, amount, category: "other", note: null, day_of_month,
    active: 1, start_period: "2020-01", last_generated_period: null,
  });
  await page.route("**/recurring", (route) =>
    route.fulfill({ json: [rule("Rent", "500.00", 28), rule("Gym", "50.00", 12), rule("Salary", "3000.00", 25, "income")] })
  );

  await signUp(page, "bills", "1000");
  await addTransaction(page, "Groceries", "50");
  await expect(page.getByText("Left to spend after bills")).toBeVisible();
  await expect(page.getByTestId("left-to-spend")).toHaveText("$400.00"); // 1000 - 50 - 550
  const days = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0)).getUTCDate();
  await expect(page.getByTestId("per-day")).toHaveText(`$${(400 / (days - 9)).toFixed(2)} a day`);
  await expect(page.getByText("$550.00 is set aside for 2 bills due this month.")).toBeVisible();

  const coming = page.getByRole("region", { name: "Coming up" });
  await expect(coming.getByTestId("upcoming-item")).toHaveText([/Gym.*In 2 days.*\$50/, /Salary.*In 15 days.*\+\$3,000/, /Rent.*\$500/]);

  await addTransaction(page, "Laptop", "450");
  await expect(page.getByText("Not enough left for your bills.")).toBeVisible();
  await expect(page.getByText("Short by")).toBeVisible();
  await expect(page.getByTestId("left-to-spend")).toHaveText("$50.00");
});

test("a bill stops being set aside once it's due, in a page left open", async ({ page }) => {
  const now = new Date();
  // bills are added at 12:00 UTC
  const on28th = (hour: number, minute: number, second = 0) =>
    new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 28, hour, minute, second));
  await page.clock.setFixedTime(on28th(11, 59, 50));
  await page.route("**/recurring", (route) =>
    route.fulfill({
      json: [{ recurring_uuid: "rent", transaction_type: "expense", name: "Rent", amount: "300.00", category: "other", note: null, day_of_month: 28, active: 1, start_period: "2020-01", last_generated_period: null }],
    })
  );
  await signUp(page, "leftopen", "1000");
  await expect(page.getByTestId("left-to-spend")).toHaveText("$700.00");

  const thereAndBack = async () => {
    await page.getByRole("button", { name: "Previous month" }).click();
    await expect(page.getByText("Left over", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Next month" }).click();
    await expect(page.getByText(/^Left to spend/)).toBeVisible(); // this month again
  };
  // just due, but the transactions on screen are from before it: still set aside
  await page.clock.setFixedTime(on28th(12, 0, 10));
  await thereAndBack();
  await expect(page.getByTestId("left-to-spend")).toHaveText("$700.00");

  // loaded again since, even if the bills themselves can't be: no longer set aside
  await page.unroute("**/recurring");
  await page.route("**/recurring", (route) => route.abort());
  await page.clock.setFixedTime(on28th(13, 0));
  await thereAndBack();
  await expect(page.getByTestId("left-to-spend")).toHaveText("$1,000.00");
});

test("Home says so when recurring bills can't load, and gives one figure when over budget", async ({ page }) => {
  const now = new Date();
  await page.clock.setFixedTime(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 10, 3)));
  let fail = true;
  await page.route("**/recurring", (route) =>
    fail
      ? route.fulfill({ status: 500, json: {} })
      : route.fulfill({
          json: [{ recurring_uuid: "rent", transaction_type: "expense", name: "Rent", amount: "300.00", category: "other", note: null, day_of_month: 28, active: 1, start_period: "2020-01", last_generated_period: null }],
        })
  );
  await signUp(page, "billsfail", "1000");
  await expect(page.getByText(/recurring bills couldn't be loaded/)).toBeVisible();

  fail = false;
  await addTransaction(page, "Laptop", "1100");
  await expect(page.getByText(/recurring bills couldn't be loaded/)).toHaveCount(0);
  await expect(page.getByTestId("left-to-spend")).toHaveText("$100.00");
  await expect(page.getByText(/\$100\.00 more than your \$1,000\.00 budget this month\. \$300\.00 is still due for a bill this month\./)).toBeVisible();
});

test("a repeating bill can be edited, and its first month counts as a bill", async ({ page }) => {
  await signUp(page, "editbill", "1000");
  await page.getByRole("button", { name: "Add transaction" }).click();
  const add = page.getByRole("dialog", { name: "Add transaction" });
  await expect(add.getByRole("textbox", { name: "Name" })).toBeFocused();
  await add.getByRole("textbox", { name: "Name" }).fill("Rent");
  await add.getByLabel("Amount").fill("700");
  await add.getByLabel(/Repeat monthly/).check();
  await add.getByRole("button", { name: "Add", exact: true }).click();
  await expect(add).toBeHidden();
  // 700 of 1000 is a fixed bill, so it isn't overspending on any day of the month
  await expect(page.getByTestId("left-to-spend")).toHaveText("$300.00");
  await expect(page.getByText("On pace.")).toBeVisible();

  await page.getByText("Settings", { exact: true }).click();
  await page.getByRole("tab", { name: "Recurring" }).click();
  await page.getByRole("button", { name: "Edit Rent" }).click();
  const edit = page.getByRole("dialog", { name: "Edit recurring transaction" });
  await expect(edit.getByRole("textbox", { name: "Name" })).toHaveValue("Rent");
  await edit.getByLabel("Amount").fill("750");
  await edit.getByLabel("Day of month").fill("3");
  await edit.getByRole("button", { name: "Save" }).click();
  await expect(edit).toBeHidden();
  await expect(page.getByRole("row", { name: /Rent.*\$750\.00.*3/ })).toBeVisible();
});

test("search covers all months, and a category on Home opens its transactions", async ({ page }) => {
  await signUp(page, "allmonths");
  const now = new Date();
  const monthsAgo = (n: number) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - n, 10)).toISOString().slice(0, 10);
  await page.getByText("Transactions", { exact: true }).click();
  await page.getByRole("button", { name: "Import", exact: true }).click();
  const csv = ["date,name,amount,category", `${monthsAgo(1)},Dentist,80,Health`, `${monthsAgo(3)},Dentist,120,Health`, `${monthsAgo(1)},Lunch,9,Food & dining`].join("\n");
  await page.locator('input[type="file"]').setInputFiles({ name: "t.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await page.getByRole("dialog").getByRole("button", { name: "Import 3 transactions" }).click();
  await expect(page.locator("tbody tr")).toHaveCount(2); // jumps to last month

  await page.getByLabel("Search transactions").fill("dentist");
  await expect(page.getByText(/1 match in/)).toBeVisible();
  await page.getByRole("button", { name: "Search all months" }).click();
  await expect(page.getByText("2 matches in all months")).toBeVisible();
  await expect(page.getByRole("heading", { name: "$200.00" })).toBeVisible();
  await page.getByRole("button", { name: /^Only / }).click();
  await expect(page.locator("tbody tr")).toHaveCount(1);

  // Home's categories open the month's transactions in that category, and Back keeps the filter
  await page.getByText("Home", { exact: true }).click();
  await page.getByTestId("category-row").filter({ hasText: "Food & dining" }).click();
  await expect(page).toHaveURL(/category=food/);
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await page.getByRole("link", { name: "Lunch" }).click();
  await expect(page.getByRole("heading", { name: "Transaction details" })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/category=food/);
  await expect(page.locator("tbody tr")).toHaveCount(1);
});

test("a name can be left out of totals every month, and counted again from Settings", async ({ page }) => {
  await signUp(page, "ignore", "100");
  await addTransaction(page, "Groceries", "40");
  await addTransaction(page, "Transfer to savings", "50");
  await expect(page.getByTestId("left-to-spend")).toHaveText("$10.00");

  await page.getByRole("link", { name: /Transfer to savings/ }).first().click();
  await page.getByText("Leave out of totals every month").click();
  await expect(page.getByText("is left out of totals from now on")).toBeVisible();
  await page.goBack();
  await expect(page.getByTestId("left-to-spend")).toHaveText("$60.00");
  await expect(page.getByLabel("Ignored in totals")).toBeVisible();

  await page.goto("/settings?tab=categories");
  await page.getByRole("button", { name: "Stop ignoring transfer to savings" }).click();
  await page.getByText("Home", { exact: true }).first().click();
  await expect(page.getByTestId("left-to-spend")).toHaveText("$10.00");
});

test("a savings entry can be corrected from the goal's history", async ({ page }) => {
  await signUp(page, "fixer");
  await page.getByText("Savings", { exact: true }).click();
  await page.getByRole("button", { name: "New goal" }).click();
  const goalDialog = page.getByRole("dialog", { name: "New savings goal" });
  await goalDialog.getByLabel("What are you saving for?").fill("Bike");
  await goalDialog.getByLabel("Target").fill("400");
  await goalDialog.getByRole("button", { name: "Create goal" }).click();

  const card = page.getByLabel("Savings goal Bike");
  await card.getByRole("button", { name: "Add money" }).click();
  let dialog = page.getByRole("dialog", { name: /Bike/ });
  await dialog.getByLabel("Amount").fill("100");
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await expect(card.getByText("25%")).toBeVisible();

  await card.getByRole("button", { name: "More options for Bike" }).click();
  await page.getByRole("menuitem", { name: "History" }).click();
  await page.getByRole("button", { name: "Edit entry" }).click();
  dialog = page.getByRole("dialog", { name: /Edit entry/ });
  await expect(dialog.getByLabel("Amount")).toHaveValue("$100");
  await dialog.getByLabel("Amount").fill("200");
  await dialog.getByLabel("Note").fill("Birthday money");
  await dialog.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Birthday money")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(card.getByText("50%")).toBeVisible();
});

test("the planner checks a purchase against spare money, and ideas suggest goals and savings", async ({ page }) => {
  await devLogin(page, "alice@extract.local");
  await expect(page).toHaveURL(/\/home\//);
  await page.goto("/savings?tab=ideas");
  await expect(page.getByRole("heading", { name: "Ways to spend less" })).toBeVisible();
  // a tip opens the transactions behind it
  await page.getByTestId("saving-tip").first().click();
  const tip = page.getByRole("dialog");
  await expect(tip.getByText(/\d+ transactions?,/)).toBeVisible();
  await expect(tip.getByTestId("transaction-item").or(tip.locator("tbody tr")).first()).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(tip).toBeHidden();

  await page.getByRole("tab", { name: "Planner" }).click();
  await expect(page.getByText("Usually left over each month")).toBeVisible();
  const name = `Console ${Date.now()}`;
  await page.getByRole("button", { name: "Plan a purchase" }).click();
  const dialog = page.getByRole("dialog", { name: "Plan a purchase" });
  await dialog.getByLabel("What is it?").fill(name);
  await dialog.getByLabel("Price").fill("10000000");
  await expect(dialog.getByText("Not enough")).toBeVisible();
  await dialog.getByLabel("Price").fill("1");
  await expect(dialog.getByText("Affordable")).toBeVisible();
  await dialog.getByRole("button", { name: "Add plan" }).click();

  const card = page.getByLabel(`Plan ${name}`);
  await expect(card.getByText("Affordable")).toBeVisible();
  await card.getByRole("button", { name: `More options for ${name}` }).click();
  await page.getByRole("menuitem", { name: "Delete plan" }).click();
  await page.getByRole("button", { name: "Delete" }).click();
  await expect(card).toBeHidden();
});

test("an unusually big expense is flagged on Home and its page, until marked as expected", async ({ page }) => {
  await signUp(page, "unusual");
  for (const amount of ["5", "5.5", "4.8"]) await addTransaction(page, "Coffee", amount);
  await expect(page.getByLabel("Unusual transactions")).toBeHidden();

  await addTransaction(page, "Coffee", "60");
  const card = page.getByLabel("Unusual transactions");
  await expect(card.getByText("1 unusual transaction")).toBeVisible();
  await expect(card.getByText(/what you usually spend on Coffee/)).toBeVisible();
  await expect(page.getByLabel(/^Unusual: /).first()).toBeVisible(); // the badge in the list

  await card.getByRole("link", { name: /Coffee/ }).click();
  const alert = page.getByRole("alert").filter({ hasText: "Unusually high amount" });
  await expect(alert).toBeVisible();
  await alert.getByRole("button", { name: "It's expected" }).click();
  await expect(alert).toBeHidden();
  await page.goBack();
  await expect(page.getByLabel("Unusual transactions")).toBeHidden();
});

test("pages share one copy of recent transactions, refreshed when it's a minute old", async ({ page }) => {
  await signUp(page, "shared", "500");
  await addTransaction(page, "Groceries", "40");
  await expect(page.getByTestId("left-to-spend")).toHaveText("$460.00");
  await page.waitForLoadState("networkidle");

  const lists: string[] = [];
  let auth = "";
  page.on("request", (r) => {
    if (r.method() !== "GET" || !/\/api\/transaction\/user\//.test(r.url())) return;
    lists.push(r.url());
    auth = r.headers().authorization;
  });
  const open = (name: string) => page.locator(".mantine-AppShell-navbar a").filter({ hasText: name }).click();

  await page.reload();
  await expect(page.getByTestId("left-to-spend")).toHaveText("$460.00");
  await page.waitForLoadState("networkidle");
  expect(lists).toHaveLength(1);

  // moving around doesn't ask again
  await open("Transactions");
  await expect(page.getByRole("row", { name: /Groceries/ })).toBeVisible();
  await open("Reports");
  await expect(page.getByText("Income vs spending")).toBeVisible();
  await open("Home");
  await expect(page.getByTestId("left-to-spend")).toBeVisible();
  expect(lists).toHaveLength(1);

  // added on another device: picked up when a page is opened a minute later
  const added = await page.request.post(lists[0].replace(/transaction\/user.*/, "transaction"), {
    headers: { Authorization: auth },
    data: { transaction_name: "From my phone", transaction_amount: 10, transaction_details: { category: "food" } },
  });
  expect(added.ok()).toBe(true);
  await page.clock.setFixedTime(new Date(Date.now() + 61_000));
  await open("Transactions");
  await expect(page.getByRole("row", { name: /From my phone/ })).toBeVisible();

  // a refresh that fails (offline) keeps the page as it was
  await page.route("**/transaction/user/**", (route) => route.abort());
  await page.clock.setFixedTime(new Date(Date.now() + 200_000));
  await open("Home");
  await expect(page.getByTestId("left-to-spend")).toHaveText("$450.00");
  await expect(page.getByText("Couldn't load your transactions")).toBeHidden();
});

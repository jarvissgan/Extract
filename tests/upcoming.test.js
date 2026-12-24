import { test } from "node:test";
import assert from "node:assert/strict";
import { billsAmong, budgetOutlook, upcomingFrom } from "../shared/upcoming.js";

const rule = (name, day, extra = {}) => ({
  recurring_uuid: name,
  transaction_type: "expense",
  name,
  amount: "10.00",
  category: "bills",
  day_of_month: day,
  active: 1,
  start_period: "2026-01",
  last_generated_period: null,
  ...extra,
});
const at = (iso) => new Date(iso);
const list = (rules, now, until) =>
  upcomingFrom(rules, at(now), at(until)).map((u) => `${u.name} ${u.date.toISOString().slice(0, 10)}`);

test("lists what's still to come, soonest first, across a month end", () => {
  const rules = [
    rule("Rent", 1, { last_generated_period: "2026-12" }),
    rule("Internet", 28, { last_generated_period: "2026-11" }),
    rule("Gym", 26, { last_generated_period: "2026-11" }),
  ];
  assert.deepEqual(list(rules, "2026-12-24T03:00:00Z", "2027-01-23T23:59:59Z"), [
    "Gym 2026-12-26",
    "Internet 2026-12-28",
    "Rent 2027-01-01",
  ]);
});

test("leaves out paused rules, ones already added, and ones that haven't started", () => {
  const rules = [
    rule("Paused", 28, { active: 0 }),
    rule("Added", 28, { last_generated_period: "2026-12" }),
    rule("Later", 28, { start_period: "2027-02" }),
    rule("Passed", 3),
  ];
  assert.deepEqual(list(rules, "2026-12-24T03:00:00Z", "2026-12-31T23:59:59Z"), []);
});

test("uses the last day of a short month, and stays due until it's added at noon UTC", () => {
  assert.deepEqual(list([rule("Card", 31)], "2027-02-10T00:00:00Z", "2027-02-28T23:59:59Z"), ["Card 2027-02-28"]);
  assert.deepEqual(list([rule("Card", 10)], "2027-02-10T11:00:00Z", "2027-02-28T23:59:59Z"), ["Card 2027-02-10"]);
  assert.deepEqual(list([rule("Card", 10)], "2027-02-10T12:00:00Z", "2027-02-28T23:59:59Z"), []);
});

test("without bills, the budget is spread evenly over the month", () => {
  const o = budgetOutlook({ budget: 300, spent: 80, today: 10, days: 30 });
  assert.equal(o.free, 220);
  assert.equal(o.expected, 100);
  assert.equal(o.status, "onPace");
  assert.equal(o.daysLeft, 21);
  assert.equal(budgetOutlook({ budget: 300, spent: 120, today: 10, days: 30 }).status, "behind");
  assert.equal(budgetOutlook({ budget: 300, spent: 240, today: 10, days: 30 }).status, "close");
  assert.equal(budgetOutlook({ budget: 300, spent: 300, today: 10, days: 30 }).status, "close");
  assert.equal(budgetOutlook({ budget: 300, spent: 301, today: 10, days: 30 }).status, "over");
});

test("rent on the 1st isn't spending too fast", () => {
  const o = budgetOutlook({ budget: 2000, spent: 1210, bills: 1200, today: 2, days: 30 });
  assert.equal(o.status, "onPace");
  assert.equal(Math.round(o.expected), 1253);
});

test("bills still to come aren't free to spend", () => {
  const o = budgetOutlook({ budget: 1000, spent: 300, toCome: 500, today: 21, days: 30 });
  assert.equal(o.free, 200);
  assert.equal(o.perDay, 20);
  const short = budgetOutlook({ budget: 1000, spent: 600, toCome: 500, today: 21, days: 30 });
  assert.equal(short.status, "short");
  assert.equal(short.free, -100);
  assert.equal(short.perDay, 0);
});

test("bills that take exactly what's left aren't short, whatever the cents", () => {
  const o = budgetOutlook({ budget: 1000, spent: 858.44, toCome: 141.56, today: 10, days: 30 });
  assert.equal(o.free, 0);
  assert.equal(o.status, "close");
  // the whole budget is spent and a bill is still due
  assert.equal(budgetOutlook({ budget: 1000, spent: 1000, toCome: 50, today: 10, days: 30 }).status, "short");
});

test("a past month within budget has nothing left to expect", () => {
  const o = budgetOutlook({ budget: 1000, spent: 700, bills: 400, today: 30, days: 30 });
  assert.equal(o.expected, 1000);
  assert.equal(o.status, "onPace");
});

test("a bill entered by hand counts as a bill when its rule hasn't added one", () => {
  const t = (name, amount, recurring = false) => ({ name, amount, recurring });
  const names = (list) => list.map((b) => `${b.name} ${b.amount}`);
  const rules = [rule("Rent", 1, { amount: "1200.00" }), rule("Salary", 25, { transaction_type: "income" })];
  // "Repeat monthly": the first one isn't linked to the rule, which starts next month
  assert.deepEqual(names(billsAmong([t("rent", 1200), t("Lunch", 12)], rules)), ["rent 1200"]);
  // only the closest one, and only for a similar amount
  assert.deepEqual(names(billsAmong([t("Rent", 1250), t("Rent", 1210), t("Rent", 90)], rules)), ["Rent 1210"]);
  // the rule already added this month's
  assert.deepEqual(names(billsAmong([t("Rent", 1200, true), t("Rent", 1200)], rules)), ["Rent 1200"]);
  assert.deepEqual(billsAmong([t("Salary", 10)], rules), []);
});

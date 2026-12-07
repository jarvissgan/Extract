// Unit tests for spotting recurring transactions. Run with `npm test`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { findRecurring } from "../shared/recurringDetect.js";

const now = new Date(2026, 11, 7); // 7 Dec 2026
const monthly = (name, amount, day, months = [8, 9, 10, 11], extra = {}) =>
  months.map((m, i) => ({
    name: typeof name === "function" ? name(i) : name,
    amount: typeof amount === "function" ? amount(i) : amount,
    type: "expense",
    category: "bills",
    date: new Date(2026, m, day),
    ...extra,
  }));

test("finds a monthly subscription even when its reference changes", () => {
  const [s] = findRecurring(monthly((i) => `NETFLIX.COM ${1000 + i} SG`, 19.98, 3), [], { now });
  assert.equal(s.type, "expense");
  assert.equal(s.amount, 19.98);
  assert.equal(s.day_of_month, 3);
  assert.equal(s.months, 4);
  assert.deepEqual(s.next_date, new Date(2027, 0, 3)); // December's is already paid
});

test("next one is this month when it hasn't come yet", () => {
  const [s] = findRecurring(monthly("Rent", 1500, 10, [8, 9, 10]), [], { now });
  assert.deepEqual(s.next_date, new Date(2026, 11, 10));
});

test("salary is found as income", () => {
  const [s] = findRecurring(monthly("SALARY ACME", (i) => 3200 + i * 20, 25, [8, 9, 10], { type: "income" }), [], { now });
  assert.equal(s.type, "income");
});

test("ignores frequent purchases, one-offs, changing amounts and stopped ones", () => {
  const coffee = [...monthly("Coffee", 4.5, 2), ...monthly("Coffee", 4.5, 15)];
  const twice = monthly("Shoes", 80, 5, [10, 11]);
  const varying = monthly("Grab", (i) => [12, 40, 7, 25][i], 6);
  const stopped = monthly("Gym", 60, 1, [3, 4, 5, 6]);
  assert.deepEqual(findRecurring([...coffee, ...twice, ...varying, ...stopped], [], { now }), []);
});

test("skips ones already recurring, set up as a rule, or dismissed", () => {
  assert.deepEqual(findRecurring(monthly("Spotify", 9.9, 4, undefined, { recurring: true }), [], { now }), []);
  assert.deepEqual(findRecurring(monthly("Spotify", 9.9, 4), [{ name: "SPOTIFY", transaction_type: "expense" }], { now }), []);
  assert.deepEqual(findRecurring(monthly("Spotify", 9.9, 4), [], { now, dismissed: ["spotify|expense"] }), []);
});

test("a day near the end of the month counts as close to the start of the next", () => {
  const days = [[8, 29], [9, 30], [10, 1], [11, 1]]; // 29 Sep, 30 Oct, 1 Nov, 1 Dec
  const txns = days.map(([m, d]) => ({ name: "Phone", amount: 30, type: "expense", date: new Date(2026, m, d) }));
  assert.equal(findRecurring(txns, [], { now }).length, 1);
});

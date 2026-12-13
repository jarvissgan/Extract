import { test } from "node:test";
import assert from "node:assert/strict";
import { buildBaseline, checkUnusual, unusualReason } from "../shared/unusual.js";

const e = (name, amount, category = "food", extra = {}) => ({ type: "expense", name, amount, category, ...extra });

const history = [
  ...[4.5, 5, 5, 5.5, 6].map((a) => e("Coffee", a)),
  ...[40, 45, 50, 55, 60].map((a) => e(`Market ${a}`, a, "groceries")),
  ...[10, 12, 15, 20, 8].map((a) => e(`Lunch ${a}`, a)),
  e("Rent", 1500, "housing", { recurring: true }),
];
const baseline = buildBaseline(history);

test("compares with the same name first", () => {
  assert.equal(checkUnusual(e("coffee ", 6.5), baseline), null);
  assert.equal(checkUnusual(e("Coffee", 12), baseline), null); // 2x but only 7 more
  const u = checkUnusual(e("Coffee", 40), baseline);
  assert.equal(u.basis, "name");
  assert.equal(u.usual, 5);
  assert.equal(unusualReason(e("Coffee", 40), u, { fmt: (n) => `$${n}` }), "About 8× what you usually spend on Coffee ($5)");
});

test("then the category, then all spending", () => {
  assert.equal(checkUnusual(e("Big shop", 120, "groceries"), baseline), null); // 2.4x
  const shop = checkUnusual(e("Big shop", 200, "groceries"), baseline);
  assert.equal(shop.basis, "category");
  assert.equal(shop.usual, 50);

  const tv = checkUnusual(e("TV", 900, "shopping"), baseline);
  assert.equal(tv.basis, "overall");
  assert.equal(checkUnusual(e("Socks", 30, "shopping"), baseline), null);
});

test("repeating, ignored and income transactions are never flagged, nor without history", () => {
  assert.equal(checkUnusual(e("Rent", 5000, "housing", { recurring: true }), baseline), null);
  assert.equal(checkUnusual(e("Coffee", 400, "food", { ignored: true }), baseline), null);
  assert.equal(checkUnusual({ type: "income", name: "Bonus", amount: 9000, category: "income" }, baseline), null);
  assert.equal(checkUnusual(e("Anything", 5000), buildBaseline([])), null);
});

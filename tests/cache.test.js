import { test } from "node:test";
import assert from "node:assert/strict";
import { TtlCache } from "../api/cache.js";
import { ensureRecurring, refreshRecurring } from "../api/recurring.js";
import { buildSuggestions } from "../shared/suggestions.js";

test("drops the least recently used entry when full, and expired ones", () => {
  let now = 0;
  const cache = new TtlCache({ max: 2, ttlMs: 100, now: () => now });
  cache.set("a", 1);
  cache.set("b", 2);
  cache.get("a");
  cache.set("c", 3);
  assert.deepEqual([cache.get("a"), cache.get("b"), cache.get("c")], [1, undefined, 3]);
  assert.equal(cache.size, 2);
  now = 100;
  assert.equal(cache.get("a"), undefined);
});

test("requests that arrive together share one load; failures and empty results aren't kept", async () => {
  const cache = new TtlCache({ max: 10, ttlMs: 1000 });
  let calls = 0;
  const load = async () => ({ value: ++calls });
  assert.deepEqual(await Promise.all([cache.load("a", load), cache.load("a", load)]), [1, 1]);
  assert.equal(await cache.load("a", load), 1);
  await assert.rejects(cache.load("b", async () => Promise.reject(new Error("down"))));
  assert.equal(await cache.load("b", load), 2);
  await cache.load("c", async () => ({ value: undefined }));
  assert.equal(await cache.load("c", load), 3);
});

test("a load that started before a change isn't kept", async () => {
  const cache = new TtlCache({ max: 10, ttlMs: 1000 });
  let finish;
  const old = cache.load("a", () => new Promise((resolve) => (finish = () => resolve({ value: "old" }))));
  cache.delete("a");
  const fresh = cache.load("a", async () => ({ value: "new" }));
  finish();
  assert.equal(await old, "old");
  assert.equal(await fresh, "new");
  assert.equal(cache.get("a"), "new");
});

test("recurring rules are checked when one is due, not on every read", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.UTC(2026, 11, 10, 11, 55) });
  const rule = {
    recurring_uuid: "r", name: "Gym", amount: 40, category: "other", day_of_month: 10,
    start_period: "2026-12", last_generated_period: null,
  };
  const ran = { select: 0, insert: 0 };
  const query = async (sql) => {
    if (sql.startsWith("SELECT")) ran.select++;
    if (sql.startsWith("INSERT")) ran.insert++;
    return sql.startsWith("SELECT") ? [rule] : {};
  };
  await Promise.all([ensureRecurring(query, "u1"), ensureRecurring(query, "u1")]);
  await ensureRecurring(query, "u1");
  assert.deepEqual(ran, { select: 1, insert: 0 });
  t.mock.timers.setTime(Date.UTC(2026, 11, 10, 12, 0, 1)); // due at noon
  await ensureRecurring(query, "u1");
  assert.deepEqual(ran, { select: 2, insert: 1 });
  await refreshRecurring(query, "u1");
  assert.equal(ran.select, 3);
});

test("suggestions: most used first, with the latest amount, ignoring case", () => {
  const t = (name, amount, createdAt, type = "expense") => ({ type, name, amount, category: "food", note: "", createdAt });
  const list = buildSuggestions([
    t("Taxi", 18, "2026-12-03T00:00:00.000Z"),
    t("Kopi", 1.8, "2026-12-01T00:00:00.000Z"),
    t("kopi ", 2.1, "2026-12-02T00:00:00.000Z"),
    t("Kopi", 9, "2026-12-04T00:00:00.000Z", "income"),
  ]);
  assert.deepEqual(list.map((s) => [s.name, s.type, s.amount, s.uses]), [
    ["kopi ", "expense", 2.1, 2],
    ["Kopi", "income", 9, 1],
    ["Taxi", "expense", 18, 1],
  ]);
  assert.equal(buildSuggestions([t("a", 1, "1"), t("b", 1, "2")], 1).length, 1);
});

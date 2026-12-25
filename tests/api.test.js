// API integration tests. Run with `npm test` (starts the database if needed).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createApp } from "../app.js";
import { query, closeDb } from "../db-connections.js";

const run = Date.now();
const alice = `alice-${run}@test.local`;
const bob = `bob-${run}@test.local`;

let server;
let baseUrl;

const api = async (method, path, { as, body } = {}) => {
  const res = await fetch(`${baseUrl}/api${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(as ? { Authorization: `Bearer dev:${encodeURIComponent(as)}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
};

const createUser = (email) =>
  api("POST", "/user", {
    as: email,
    body: {
      username: email.split("@")[0],
      preference_json: { budgets: { monthly: 1000 } },
      account_status: { status: "active" },
    },
  });

const newTransaction = (overrides = {}) => ({
  transaction_name: "Coffee",
  transaction_amount: 4.5,
  transaction_details: { category: "food" },
  ...overrides,
});

const state = {};

before(async () => {
  process.env.AUTH_MODE = "dev";
  await new Promise((resolve) => {
    server = createApp().listen(0, resolve);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await query("DELETE FROM users WHERE email IN (?, ?)", [alice, bob]);
  await new Promise((resolve) => server.close(resolve));
  await closeDb();
});

// production starts the app only after this script exits
test("the migration script finishes and exits", async () => {
  const { stdout } = await promisify(execFile)(process.execPath, ["scripts/migrate.js"], { timeout: 15_000 });
  assert.match(stdout, /up to date/);
});

test("tells anyone which version is running, without signing in", async () => {
  const res = await api("GET", "/version");
  assert.equal(res.status, 200);
  assert.equal(res.body.version, process.env.APP_VERSION || "dev");
  assert.ok("builtAt" in res.body);
});

test("rejects requests without a token", async () => {
  const res = await api("GET", "/user");
  assert.equal(res.status, 401);
});

test("new users get 202 until they set up an account", async () => {
  const res = await api("GET", "/user", { as: alice });
  assert.equal(res.status, 202);
});

test("creates accounts, and only once per user", async () => {
  const a = await createUser(alice);
  const b = await createUser(bob);
  assert.equal(a.status, 200);
  assert.equal(b.status, 200);
  state.aliceSqid = a.body.sqid;
  state.bobSqid = b.body.sqid;

  const again = await createUser(alice);
  assert.equal(again.status, 409);

  const me = await api("GET", "/user", { as: alice });
  assert.equal(me.status, 200);
  assert.equal(me.body.email, alice);
});

test("users can only read their own account", async () => {
  assert.equal((await api("GET", `/user/${state.aliceSqid}`, { as: alice })).status, 200);
  assert.equal((await api("GET", `/user/${state.aliceSqid}`, { as: bob })).status, 403);
});

test("user codes are case-sensitive: a code differing only in case is another user", async () => {
  // swap the case of every letter: a different code that a case-insensitive column matched
  const swapped = state.aliceSqid.replace(/[a-z]/gi, (c) => (c === c.toLowerCase() ? c.toUpperCase() : c.toLowerCase()));
  assert.notEqual(swapped, state.aliceSqid);
  const [row] = await query("SELECT COUNT(*) AS n FROM users WHERE user_sqid = ?", [swapped]);
  assert.equal(Number(row.n), 0);
});

test("creates and lists transactions", async () => {
  const created = await api("POST", "/transaction", { as: alice, body: newTransaction() });
  assert.equal(created.status, 200);
  state.aliceTx = created.body.transaction_uuid;

  const list = await api("GET", `/transaction/user/${state.aliceSqid}`, { as: alice });
  assert.equal(list.status, 200);
  assert.deepEqual(list.body.map((t) => t.transaction_uuid), [state.aliceTx]);
});

test("validates transaction input", async () => {
  const noName = await api("POST", "/transaction", { as: alice, body: newTransaction({ transaction_name: " " }) });
  const badAmount = await api("POST", "/transaction", { as: alice, body: newTransaction({ transaction_amount: "abc" }) });
  const negative = await api("POST", "/transaction", { as: alice, body: newTransaction({ transaction_amount: -1 }) });
  assert.equal(noName.status, 400);
  assert.equal(badAmount.status, 400);
  assert.equal(negative.status, 400);
});

test("filters by date range and rejects bad ranges", async () => {
  const sqid = state.aliceSqid;
  const range = (start, end) =>
    `/transaction/user/${sqid}?startDate=${encodeURIComponent(start)}&endDate=${encodeURIComponent(end)}`;
  const inRange = await api("GET", range("2000-01-01T00:00:00Z", "2999-12-31T23:59:59Z"), { as: alice });
  const outOfRange = await api("GET", range("2000-01-01T00:00:00Z", "2000-01-31T23:59:59Z"), { as: alice });
  const backwards = await api("GET", range("2001-01-01T00:00:00Z", "2000-01-01T00:00:00Z"), { as: alice });
  const garbage = await api("GET", `/transaction/user/${sqid}?startDate=yesterday&endDate=today`, { as: alice });
  assert.equal(inRange.body.length, 1);
  assert.equal(outOfRange.body.length, 0);
  assert.equal(backwards.status, 400);
  assert.equal(garbage.status, 400);
});

test("rejects unknown categories and accepts the user's custom ones", async () => {
  const unknown = await api("POST", "/transaction", {
    as: alice,
    body: newTransaction({ transaction_details: { category: "pets" } }),
  });
  assert.equal(unknown.status, 400);

  const me = (await api("GET", "/user", { as: alice })).body;
  const prefs = typeof me.preference_json === "string" ? JSON.parse(me.preference_json) : me.preference_json;
  const saved = await api("PUT", `/user/${state.aliceSqid}`, {
    as: alice,
    body: {
      username: me.username,
      preference_json: { ...prefs, currency: "SGD", categories: [{ value: "pets", label: "Pets", color: "grape.6" }] },
    },
  });
  assert.equal(saved.status, 200);

  const known = await api("POST", "/transaction", {
    as: alice,
    body: newTransaction({ transaction_details: { category: "pets" } }),
  });
  assert.equal(known.status, 200);
  await api("DELETE", `/transaction/${known.body.transaction_uuid}`, { as: alice });

  const clash = await api("PUT", `/user/${state.aliceSqid}`, {
    as: alice,
    body: { username: me.username, preference_json: { categories: [{ value: "food", label: "Food 2", color: "red.6" }] } },
  });
  // a custom category with a built-in key is dropped (the built-in one covers it)
  assert.equal(clash.status, 200);
  const after = (await api("GET", "/user", { as: alice })).body;
  const stored = typeof after.preference_json === "string" ? JSON.parse(after.preference_json) : after.preference_json;
  assert.deepEqual(stored.categories, []);
});

test("stores transaction dates in UTC and returns them as ISO", async () => {
  const when = "2026-03-15T23:30:00+08:00"; // 15:30 UTC
  const created = await api("POST", "/transaction", {
    as: alice,
    body: newTransaction({ transaction_name: "Late dinner", transaction_date: when }),
  });
  const fetched = await api("GET", `/transaction/${created.body.transaction_uuid}`, { as: alice });
  assert.equal(fetched.body.created_timestamp, "2026-03-15T15:30:00.000Z");
  assert.equal(typeof fetched.body.transaction_amount, "number");
  await api("DELETE", `/transaction/${created.body.transaction_uuid}`, { as: alice });
});

test("imports many transactions at once, all or nothing", async () => {
  const rows = [
    { transaction_name: "Imported A", transaction_amount: "12.50", transaction_date: "2025-01-02T10:00:00Z" },
    { transaction_name: "Imported B", transaction_amount: 3, transaction_date: "2025-01-03T10:00:00Z", transaction_details: { category: "food" } },
  ];
  const bad = await api("POST", "/transaction/import", {
    as: bob,
    body: { transactions: [...rows, { transaction_name: "", transaction_amount: 1, transaction_date: "2025-01-04T10:00:00Z" }] },
  });
  assert.equal(bad.status, 400);
  assert.match(bad.body.error, /transactions\.2\.transaction_name/);

  const ok = await api("POST", "/transaction/import", { as: bob, body: { transactions: rows } });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.imported, 2);
  const list = await api("GET", `/transaction/user/${state.bobSqid}`, { as: bob });
  assert.equal(list.body.length, 2);
});

test("recurring rules create one transaction per month and can be paused", async () => {
  const now = new Date();
  const today = Math.max(1, now.getUTCDate() - 1);
  // generated transactions are dated 12:00 UTC on their day
  const expected = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), today, 12) <= now.getTime() ? 1 : 0;
  const created = await api("POST", "/recurring", {
    as: alice,
    body: { name: "Gym", amount: 40, category: "other", day_of_month: today },
  });
  assert.equal(created.status, 200);
  const uuid = created.body.recurring_uuid;

  // listing twice must not duplicate this month's transaction
  await api("GET", `/transaction/user/${state.aliceSqid}`, { as: alice });
  const list = await api("GET", `/transaction/user/${state.aliceSqid}`, { as: alice });
  assert.equal(list.body.filter((t) => t.recurring_uuid === uuid).length, expected);

  const paused = await api("PUT", `/recurring/${uuid}`, {
    as: alice,
    body: { name: "Gym", amount: 40, category: "other", day_of_month: today, active: false },
  });
  assert.equal(paused.body.active, 0);

  assert.equal((await api("GET", "/recurring", { as: bob })).body.length, 0);
  assert.equal((await api("DELETE", `/recurring/${uuid}`, { as: bob })).status, 404);
  assert.equal((await api("DELETE", `/recurring/${uuid}`, { as: alice })).status, 200);

  // the generated transaction is kept
  const after = await api("GET", `/transaction/user/${state.aliceSqid}`, { as: alice });
  assert.equal(after.body.filter((t) => t.transaction_name === "Gym").length, expected);
});

test("links an account created before auth_sub existed on next login", async () => {
  const legacy = `legacy-${run}@test.local`;
  await query(
    "INSERT INTO users (username, preference_json, email, account_status, user_sqid) VALUES ('legacy', '{}', ?, '{}', ?)",
    [legacy, `legacy${run}`]
  );
  const me = await api("GET", "/user", { as: legacy });
  assert.equal(me.status, 200);
  assert.equal(me.body.email, legacy);
  const [row] = await query("SELECT auth_sub FROM users WHERE email = ?", [legacy]);
  assert.equal(row.auth_sub, `dev|${legacy}`);
  await query("DELETE FROM users WHERE email = ?", [legacy]);
});

test("records income as well as expenses", async () => {
  const created = await api("POST", "/transaction", {
    as: alice,
    body: newTransaction({ transaction_type: "income", transaction_name: "Salary", transaction_amount: 3000, transaction_details: { category: "income" } }),
  });
  assert.equal(created.status, 200);
  const fetched = await api("GET", `/transaction/${created.body.transaction_uuid}`, { as: alice });
  assert.equal(fetched.body.transaction_type, "income");

  const bad = await api("POST", "/transaction", { as: alice, body: newTransaction({ transaction_type: "refund" }) });
  assert.equal(bad.status, 400);

  const defaulted = await api("POST", "/transaction", { as: alice, body: newTransaction() });
  assert.equal((await api("GET", `/transaction/${defaulted.body.transaction_uuid}`, { as: alice })).body.transaction_type, "expense");

  await api("DELETE", `/transaction/${created.body.transaction_uuid}`, { as: alice });
  await api("DELETE", `/transaction/${defaulted.body.transaction_uuid}`, { as: alice });
});

test("bulk re-categorizes and deletes only the user's own transactions", async () => {
  const ids = [];
  for (const name of ["Bulk 1", "Bulk 2"]) {
    ids.push((await api("POST", "/transaction", { as: alice, body: newTransaction({ transaction_name: name }) })).body.transaction_uuid);
  }
  const bobsId = (await api("POST", "/transaction", { as: bob, body: newTransaction({ transaction_name: "Bob's" }) })).body.transaction_uuid;

  const recat = await api("POST", "/transaction/bulk", {
    as: alice,
    body: { action: "categorize", uuids: [...ids, bobsId], category: "transport" },
  });
  assert.equal(recat.body.affected, 2);
  const one = await api("GET", `/transaction/${ids[0]}`, { as: alice });
  const details = typeof one.body.transaction_details === "string" ? JSON.parse(one.body.transaction_details) : one.body.transaction_details;
  assert.equal(details.category, "transport");
  assert.equal(details.transaction_note, "");

  const unknown = await api("POST", "/transaction/bulk", { as: alice, body: { action: "categorize", uuids: ids, category: "nope" } });
  assert.equal(unknown.status, 400);

  const del = await api("POST", "/transaction/bulk", { as: alice, body: { action: "delete", uuids: [...ids, bobsId] } });
  assert.equal(del.body.affected, 2);
  assert.equal((await api("GET", `/transaction/${bobsId}`, { as: bob })).status, 200);
  await api("DELETE", `/transaction/${bobsId}`, { as: bob });
});

test("saves category budgets and categorization rules in preferences", async () => {
  const me = (await api("GET", "/user", { as: alice })).body;
  const prefs = typeof me.preference_json === "string" ? JSON.parse(me.preference_json) : me.preference_json;
  const ok = await api("PUT", `/user/${state.aliceSqid}`, {
    as: alice,
    body: {
      username: me.username,
      preference_json: { ...prefs, budgets: { monthly: 1000, categories: { food: 300 } }, rules: [{ pattern: "grab", category: "transport" }] },
    },
  });
  assert.equal(ok.status, 200);
  const bad = await api("PUT", `/user/${state.aliceSqid}`, {
    as: alice,
    body: { username: me.username, preference_json: { rules: [{ pattern: "x", category: "food" }] } },
  });
  assert.equal(bad.status, 400);
});

test("savings goals track deposits, withdrawals and reaching the target", async () => {
  const created = await api("POST", "/savings", {
    as: alice,
    body: { name: "Bike", target_amount: 500, target_date: "2027-06-01", emoji: "🚲", color: "teal" },
  });
  assert.equal(created.status, 200);
  const uuid = created.body.goal_uuid;
  assert.equal(created.body.target_date, "2027-06-01");
  assert.equal(Number(created.body.saved), 0);

  const first = await api("POST", `/savings/${uuid}/entries`, { as: alice, body: { amount: 300, note: "Bonus" } });
  assert.equal(first.body.reached, false);
  assert.equal(Number(first.body.goal.saved), 300);

  const tooMuch = await api("POST", `/savings/${uuid}/entries`, { as: alice, body: { kind: "withdraw", amount: 400 } });
  assert.equal(tooMuch.status, 400);
  const zero = await api("POST", `/savings/${uuid}/entries`, { as: alice, body: { amount: 0 } });
  assert.equal(zero.status, 400);

  const reach = await api("POST", `/savings/${uuid}/entries`, { as: alice, body: { amount: 250 } });
  assert.equal(reach.body.reached, true);
  assert.ok(reach.body.goal.reached_timestamp);

  // only the first time it's reached
  const again = await api("POST", `/savings/${uuid}/entries`, { as: alice, body: { amount: 10 } });
  assert.equal(again.body.reached, false);

  const withdraw = await api("POST", `/savings/${uuid}/entries`, { as: alice, body: { kind: "withdraw", amount: 60 } });
  assert.equal(Number(withdraw.body.goal.saved), 500);

  const entries = await api("GET", `/savings/${uuid}/entries`, { as: alice });
  assert.equal(entries.body.length, 4);

  // raising the target makes it unfinished again
  const raised = await api("PUT", `/savings/${uuid}`, { as: alice, body: { name: "Bike", target_amount: 900 } });
  assert.equal(raised.body.reached_timestamp, null);

  // entries can be corrected; the total and reached state follow
  const bonus = entries.body.find((e) => e.note === "Bonus");
  const fixed = await api("PUT", `/savings/${uuid}/entries/${bonus.entry_uuid}`, {
    as: alice,
    body: { amount: 700, note: "Bonus + gift", entry_date: "2026-01-15T09:00:00.000Z" },
  });
  assert.equal(fixed.status, 200);
  assert.equal(Number(fixed.body.goal.saved), 900);
  assert.ok(fixed.body.goal.reached_timestamp);
  const overdrawn = await api("PUT", `/savings/${uuid}/entries/${bonus.entry_uuid}`, {
    as: alice,
    body: { kind: "withdraw", amount: 300 },
  });
  assert.equal(overdrawn.status, 400);
  const back = await api("PUT", `/savings/${uuid}/entries/${bonus.entry_uuid}`, { as: alice, body: { amount: 300 } });
  assert.equal(Number(back.body.goal.saved), 500);
  assert.equal(back.body.goal.reached_timestamp, null);
  assert.equal((await api("PUT", `/savings/${uuid}/entries/${bonus.entry_uuid}`, { as: bob, body: { amount: 1 } })).status, 404);

  // other users can't see or touch it
  assert.equal((await api("GET", "/savings", { as: bob })).body.length, 0);
  assert.equal((await api("GET", `/savings/${uuid}/entries`, { as: bob })).status, 404);
  assert.equal((await api("POST", `/savings/${uuid}/entries`, { as: bob, body: { amount: 5 } })).status, 404);
  assert.equal((await api("DELETE", `/savings/${uuid}`, { as: bob })).status, 404);

  assert.equal((await api("DELETE", `/savings/${uuid}`, { as: alice })).status, 200);
  assert.equal((await api("GET", "/savings", { as: alice })).body.length, 0);
});

test("planned purchases are saved per user and can use a savings goal", async () => {
  const goal = (await api("POST", "/savings", { as: alice, body: { name: "Console", target_amount: 600 } })).body;
  const created = await api("POST", "/plans", {
    as: alice,
    body: { name: "PS5", amount: 750, plan_month: "2027-03", goal_uuid: goal.goal_uuid, from_savings: 400 },
  });
  assert.equal(created.status, 200);
  assert.equal(created.body.plan_month, "2027-03");
  assert.equal(Number(created.body.from_savings), 400);
  const uuid = created.body.plan_uuid;

  assert.equal((await api("POST", "/plans", { as: alice, body: { name: "x", amount: 10, plan_month: "2027-13" } })).status, 400);
  assert.equal(
    (await api("POST", "/plans", { as: alice, body: { name: "x", amount: 10, plan_month: "2027-01", from_savings: 20, goal_uuid: goal.goal_uuid } })).status,
    400
  );
  // someone else's goal
  const bobGoal = (await api("POST", "/savings", { as: bob, body: { name: "Bob's", target_amount: 10 } })).body;
  assert.equal(
    (await api("POST", "/plans", { as: alice, body: { name: "x", amount: 10, plan_month: "2027-01", goal_uuid: bobGoal.goal_uuid } })).status,
    400
  );

  const moved = await api("PUT", `/plans/${uuid}`, {
    as: alice,
    body: { name: "PS5 Pro", amount: 900, plan_month: "2027-05", goal_uuid: goal.goal_uuid, from_savings: 400 },
  });
  assert.equal(moved.body.name, "PS5 Pro");
  assert.equal((await api("GET", "/plans", { as: alice })).body.length, 1);
  assert.equal((await api("GET", "/plans", { as: bob })).body.length, 0);
  assert.equal((await api("DELETE", `/plans/${uuid}`, { as: bob })).status, 404);

  // deleting the goal leaves the plan, paid from income instead
  await api("DELETE", `/savings/${goal.goal_uuid}`, { as: alice });
  const [left] = (await api("GET", "/plans", { as: alice })).body;
  assert.equal(left.goal_uuid, null);
  assert.equal(Number(left.from_savings), 0);

  assert.equal((await api("DELETE", `/plans/${uuid}`, { as: alice })).status, 200);
  await api("DELETE", `/savings/${bobGoal.goal_uuid}`, { as: bob });
});

test("changes to an account apply to the next request, even though accounts are cached", async () => {
  const user = `cached-${run}@test.local`;
  const { sqid } = (await createUser(user)).body;
  const post = () => api("POST", "/transaction", { as: user, body: newTransaction({ transaction_details: { category: "aquarium" } }) });
  assert.equal((await post()).status, 400);
  await api("PUT", `/user/${sqid}`, {
    as: user,
    body: {
      username: "cached",
      preference_json: { categories: [{ value: "aquarium", label: "Aquarium", color: "blue.6" }] },
      account_status: { status: "active" },
    },
  });
  assert.equal((await post()).status, 200);

  await api("DELETE", `/user/${sqid}`, { as: user });
  assert.equal((await api("GET", "/user", { as: user })).status, 202);
  assert.equal((await api("GET", `/transaction/user/${sqid}`, { as: user })).status, 403);
});

test("a rule added after the list was read still adds its transaction", async () => {
  const user = `rules-${run}@test.local`;
  const { sqid } = (await createUser(user)).body;
  const names = async () => (await api("GET", `/transaction/user/${sqid}`, { as: user })).body.map((t) => t.transaction_name);
  assert.deepEqual(await names(), []);
  const now = new Date();
  const lastMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)).toISOString().slice(0, 7);
  await api("POST", "/recurring", { as: user, body: { name: "Rent", amount: 900, category: "housing", day_of_month: 1, start_period: lastMonth } });
  assert.ok((await names()).includes("Rent"));
  await api("DELETE", `/user/${sqid}`, { as: user });
});

test("a database error while looking up the user is a 500, not a 401", async () => {
  // simulate a schema problem like a missing column
  await query("ALTER TABLE users RENAME COLUMN email TO email_tmp");
  try {
    const res = await api("GET", "/user", { as: `nobody-${run}@test.local` });
    assert.equal(res.status, 500);
  } finally {
    await query("ALTER TABLE users RENAME COLUMN email_tmp TO email");
  }
});

test("users cannot see or change other users' transactions", async () => {
  const tx = state.aliceTx;
  assert.equal((await api("GET", `/transaction/user/${state.aliceSqid}`, { as: bob })).status, 403);
  assert.equal((await api("GET", `/transaction/${tx}`, { as: bob })).status, 404);
  assert.equal((await api("PUT", `/transaction/${tx}`, { as: bob, body: newTransaction() })).status, 404);
  assert.equal((await api("DELETE", `/transaction/${tx}`, { as: bob })).status, 404);
  assert.equal(
    (await api("POST", "/transaction", { as: bob, body: { ...newTransaction(), sqid: state.aliceSqid } })).status,
    403
  );
});

test("owners can update and delete their transactions", async () => {
  const tx = state.aliceTx;
  const updated = await api("PUT", `/transaction/${tx}`, {
    as: alice,
    body: newTransaction({ transaction_name: "Latte", transaction_amount: 5.2 }),
  });
  assert.equal(updated.status, 200);

  const fetched = await api("GET", `/transaction/${tx}`, { as: alice });
  assert.equal(fetched.body.transaction_name, "Latte");
  assert.equal(Number(fetched.body.transaction_amount), 5.2);

  assert.equal((await api("DELETE", `/transaction/${tx}`, { as: alice })).status, 200);
  assert.equal((await api("GET", `/transaction/${tx}`, { as: alice })).status, 404);
});

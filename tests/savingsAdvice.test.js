import { test } from "node:test";
import assert from "node:assert/strict";
import { averages, monthlyHistory, planFeasibility, savingTips, suggestGoals } from "../shared/savingsAdvice.js";

const now = new Date(2026, 6, 15); // 15 Jul 2026
const tx = (month, day, type, amount, category, name = category, extra = {}) => ({
  type,
  amount,
  category,
  name,
  uuid: `${name}-${month}-${day}-${amount}`,
  createdAt: new Date(2026, month - 1, day, 12).toISOString(),
  ...extra,
});

// Mar–Jun: salary 4000, rent 1500, groceries 300, food 400 (500 in June), coffee x8 a month
const sample = [];
for (const m of [3, 4, 5, 6]) {
  sample.push(tx(m, 1, "income", 4000, "income", "Salary"));
  sample.push(tx(m, 1, "expense", 1500, "housing", "Rent", { recurring: true }));
  sample.push(tx(m, 2, "expense", 300, "groceries"));
  sample.push(tx(m, 3, "expense", m === 6 ? 500 : 400, "food", "Dinners"));
  sample.push(tx(m, 4, "expense", 15, "entertainment", "Streaming", { recurring: true }));
  for (let d = 5; d < 13; d++) sample.push(tx(m, d, "expense", 5, "food", "Coffee"));
  sample.push(tx(m, 20, "expense", 999, "transfers", "To my savings", { ignored: true }));
}
sample.push(tx(7, 2, "expense", 50, "food")); // current month: not counted

test("history covers full months from the first one with data, leaving out ignored ones", () => {
  const history = monthlyHistory(sample, now);
  assert.deepEqual(history.map((h) => h.month), ["2026-03", "2026-04", "2026-05", "2026-06"]);
  assert.equal(history[0].spent, 1500 + 300 + 400 + 15 + 40);
  const avg = averages(history);
  assert.equal(avg.income, 4000);
  assert.equal(avg.essential, 1800);
  assert.equal(Math.round(avg.surplus), 4000 - 2255 - 25);
});

test("suggests an emergency fund from essentials, and skips goals the user already has", () => {
  const avg = averages(monthlyHistory(sample, now));
  const goals = suggestGoals(avg, []);
  const emergency = goals.find((g) => g.key === "emergency");
  assert.equal(emergency.target_amount, 5400);
  assert.ok(emergency.monthly > 0 && emergency.monthly <= 5400);
  assert.equal(goals.some((g) => g.key === "travel"), false); // no travel spending
  assert.equal(suggestGoals(avg, [{ name: "Emergency Fund" }]).some((g) => g.key === "emergency"), false);
  assert.deepEqual(suggestGoals(averages([]), []), []);
});

test("tips: rising categories, frequent small buys, repeating payments, biggest saving first", () => {
  const history = monthlyHistory(sample, now);
  const tips = savingTips(history, sample, (c) => c[0].toUpperCase() + c.slice(1));
  const keys = tips.map((t) => t.key);
  assert.ok(keys.includes("rising-food"), keys.join());
  assert.ok(keys.includes("habit-coffee"));
  assert.ok(keys.includes("subscriptions"));
  assert.equal(keys.includes("trim-food"), false); // already covered by rising
  for (let i = 1; i < tips.length; i++) assert.ok(tips[i - 1].monthly >= tips[i].monthly);
  assert.equal(tips.find((t) => t.key === "habit-coffee").monthly, 20);
  // each tip lists its transactions
  assert.equal(tips.find((t) => t.key === "habit-coffee").ids.length, 32);
  const rising = tips.find((t) => t.key === "rising-food").ids;
  assert.ok(rising.length === 9 && rising.every((id) => id.includes("-6-")), rising.join()); // June's food
  assert.deepEqual(tips.find((t) => t.key === "subscriptions").ids.length, 4); // streaming, not rent
});

test("a planned purchase is affordable, tight or short, counting savings and earlier plans", () => {
  const avg = { surplus: 1000 };
  const goals = [{ goal_uuid: "g1", saved: 300 }];
  const ps5 = { plan_uuid: "p1", amount: 800, plan_month: "2026-07", goal_uuid: "g1", from_savings: 300 };
  const ok = planFeasibility(ps5, { avg, goals, now });
  assert.equal(ok.status, "affordable");
  assert.equal(ok.remainder, 500);

  const tight = planFeasibility({ ...ps5, amount: 1200 }, { avg, goals, now });
  assert.equal(tight.status, "tight");

  const short = planFeasibility({ ...ps5, amount: 2000 }, { avg, goals, now });
  assert.equal(short.status, "short");
  assert.equal(short.shortfall, 700);
  assert.equal(short.earliest, "2026-08");

  // more months to save makes it fit
  assert.equal(planFeasibility({ ...ps5, amount: 2000, plan_month: "2026-09" }, { avg, goals, now }).status, "affordable");

  // another plan already uses the goal's money and this month's spare
  const other = { plan_uuid: "p0", amount: 900, plan_month: "2026-07", goal_uuid: "g1", from_savings: 300, created_timestamp: "2026-07-01T00:00:00Z" };
  const later = { ...ps5, created_timestamp: "2026-07-02T00:00:00Z" };
  const crowded = planFeasibility(later, { avg, goals, plans: [other, later], now });
  assert.equal(crowded.fromSavings, 0);
  assert.equal(crowded.savingsShort, 300);
  assert.equal(crowded.status, "short");
  // the earlier plan isn't affected by the later one
  assert.equal(planFeasibility(other, { avg, goals, plans: [other, later], now }).fromSavings, 300);
  // a plan in a later month doesn't count against an earlier one
  assert.equal(planFeasibility(ps5, { avg, goals, plans: [{ ...other, plan_month: "2026-09" }], now }).status, "affordable");
});

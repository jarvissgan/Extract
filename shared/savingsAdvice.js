// Savings advice worked out from past transactions: suggested goals, ways to spend less,
// and whether a planned purchase fits a month. Pure functions so they can be unit tested.
//
// Transactions are { type: "income"|"expense", amount, category, name, createdAt, recurring?, ignored? }.
// Months are "YYYY-MM". `now` is a Date (or anything new Date() takes).

export const ESSENTIAL = ["housing", "bills", "groceries", "transport", "health"];
const DISCRETIONARY = { food: "eating out", shopping: "shopping", entertainment: "entertainment" };

const monthKey = (date) => {
  const d = new Date(date);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};

export const addMonths = (month, n) => {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return monthKey(d);
};

export const monthsBetween = (from, to) => {
  const [fy, fm] = from.split("-").map(Number);
  const [ty, tm] = to.split("-").map(Number);
  return (ty - fy) * 12 + (tm - fm);
};

const round = (n, step = 1) => Math.round(n / step) * step;
// amounts in advice text; pass the app's currency formatter
const defaultFmt = (n) => String(Math.round(n));
const roundUp = (n, step) => Math.ceil(n / step) * step;

// Full months before the current one (up to `months`), from the first month with any
// transactions, so a new account isn't averaged with empty months.
export const monthlyHistory = (transactions, now = new Date(), months = 6) => {
  const current = monthKey(now);
  const first = addMonths(current, -months);
  const counted = transactions.filter((t) => !t.ignored);
  const byMonth = new Map();
  for (const t of counted) {
    const m = monthKey(t.createdAt);
    if (m < first || m >= current) continue;
    if (!byMonth.has(m)) byMonth.set(m, { month: m, income: 0, spent: 0, byCategory: {} });
    const row = byMonth.get(m);
    if (t.type === "income") row.income += t.amount;
    else {
      row.spent += t.amount;
      row.byCategory[t.category] = (row.byCategory[t.category] || 0) + t.amount;
    }
  }
  if (!byMonth.size) return [];
  const start = [...byMonth.keys()].sort()[0];
  const out = [];
  for (let m = start; m < current; m = addMonths(m, 1)) {
    out.push(byMonth.get(m) ?? { month: m, income: 0, spent: 0, byCategory: {} });
  }
  return out;
};

// Monthly averages over the history.
export const averages = (history) => {
  const n = history.length;
  if (!n) return { months: 0, income: 0, spent: 0, surplus: 0, essential: 0, byCategory: {} };
  const byCategory = {};
  for (const h of history) {
    for (const [c, v] of Object.entries(h.byCategory)) byCategory[c] = (byCategory[c] || 0) + v / n;
  }
  const income = history.reduce((s, h) => s + h.income, 0) / n;
  const spent = history.reduce((s, h) => s + h.spent, 0) / n;
  const essential = ESSENTIAL.reduce((s, c) => s + (byCategory[c] || 0), 0);
  return { months: n, income, spent, surplus: income - spent, essential, byCategory };
};

// Goals worth having, sized from spending. Skips kinds the user already has a goal for.
export const suggestGoals = (avg, goals = [], fmt = defaultFmt) => {
  if (!avg.months || avg.spent <= 0) return [];
  const has = (re) => goals.some((g) => re.test(g.name));
  // up to half of what's usually left over each month, but at least something
  const spare = Math.max(avg.surplus * 0.5, 0);
  const plan = (target, months) => {
    const monthly = spare > 0 ? Math.min(roundUp(target / months, 10), roundUp(spare, 10)) : roundUp(target / months, 10);
    return { monthly, months: Math.ceil(target / monthly) };
  };
  const out = [];

  if (!has(/emergenc|rainy|safety/i)) {
    // three months of the essentials (or of everything, if nothing is categorized as essential)
    const base = avg.essential > 0 ? avg.essential : avg.spent;
    const target = roundUp(base * 3, 100);
    out.push({
      key: "emergency",
      name: "Emergency fund",
      emoji: "🛟",
      color: "teal",
      target_amount: target,
      ...plan(target, 12),
      reason: `Three months of essentials (about ${fmt(base)} a month on rent, bills, groceries, transport and health). Six months (${fmt(roundUp(base * 6, 100))}) is safer if your income varies.`,
    });
  }
  if (!has(/buffer|cushion|next month/i)) {
    const target = roundUp(avg.spent, 50);
    out.push({
      key: "buffer",
      name: "One-month buffer",
      emoji: "🧱",
      color: "blue",
      target_amount: target,
      ...plan(target, 6),
      reason: "A month of your usual spending, so a late payday or a big bill doesn't throw you off.",
    });
  }
  const travel = avg.byCategory.travel || 0;
  if (travel > 0 && !has(/trip|travel|holiday|vacation/i)) {
    const target = roundUp(travel * 12, 50);
    out.push({
      key: "travel",
      name: "Next trip",
      emoji: "✈️",
      color: "violet",
      target_amount: target,
      ...plan(target, 12),
      reason: `You spend about ${fmt(travel)} a month on travel. Saving ahead means trips don't land on one month's budget.`,
    });
  }
  return out;
};

// Ways to spend less, each with a rough monthly saving, biggest first.
// `transactions` should cover the same months as `history`.
export const savingTips = (history, transactions, categoryLabel = (c) => c, fmt = defaultFmt) => {
  const n = history.length;
  if (!n) return [];
  const avg = averages(history);
  const tips = [];
  const covered = new Set();
  const months = new Set(history.map((h) => h.month));
  const expenses = transactions.filter((t) => t.type === "expense" && !t.ignored && months.has(monthKey(t.createdAt)));

  // the transactions behind a tip, so it can show them
  const idsOf = (list) => list.map((t) => t.uuid).filter(Boolean);

  // a category that went up last month compared with the months before
  if (n >= 3) {
    const last = history[n - 1];
    const before = history.slice(0, -1);
    for (const [c, spent] of Object.entries(last.byCategory)) {
      if (c === "housing" || c === "transfers") continue;
      const usual = before.reduce((s, h) => s + (h.byCategory[c] || 0), 0) / before.length;
      const extra = spent - usual;
      if (usual > 0 && extra >= 20 && spent >= usual * 1.15) {
        covered.add(c);
        tips.push({
          key: `rising-${c}`,
          kind: "rising",
          category: c,
          title: `${categoryLabel(c)} went up`,
          detail: `${fmt(spent)} last month against about ${fmt(usual)} usually. Getting back to normal saves the difference.`,
          monthly: round(extra),
          // last month's, where the extra spending is
          ids: idsOf(expenses.filter((t) => t.category === c && monthKey(t.createdAt) === last.month)),
        });
      }
    }
  }

  // small purchases that add up: the same place several times a month
  const groups = new Map();
  for (const t of expenses) {
    if (t.recurring || t.amount > 30 || ESSENTIAL.includes(t.category)) continue;
    const key = t.name.trim().toLowerCase();
    const g = groups.get(key) ?? { name: t.name.trim(), count: 0, total: 0, items: [] };
    g.count += 1;
    g.total += t.amount;
    g.items.push(t);
    groups.set(key, g);
  }
  const frequent = [...groups.values()]
    .map((g) => ({ ...g, perMonth: g.count / n, monthlyTotal: g.total / n }))
    .filter((g) => g.perMonth >= 3 && g.monthlyTotal >= 15)
    .sort((a, b) => b.monthlyTotal - a.monthlyTotal)
    .slice(0, 3);
  for (const g of frequent) {
    tips.push({
      key: `habit-${g.name.toLowerCase()}`,
      kind: "habit",
      title: `${g.name}, ${Math.round(g.perMonth)} times a month`,
      detail: `About ${fmt(g.monthlyTotal)} a month in small amounts. Half as often saves around ${fmt(g.monthlyTotal / 2)}.`,
      monthly: round(g.monthlyTotal / 2),
      ids: idsOf(g.items),
    });
  }

  // repeating payments (subscriptions, plans): worth a review
  const repeating = new Map();
  for (const t of expenses) {
    if (!t.recurring || t.category === "housing") continue;
    const key = t.name.trim().toLowerCase();
    const r = repeating.get(key) ?? { name: t.name.trim(), total: 0, items: [] };
    r.total += t.amount;
    r.items.push(t);
    repeating.set(key, r);
  }
  if (repeating.size) {
    const list = [...repeating.values()].map((r) => ({ ...r, monthly: r.total / n })).sort((a, b) => a.monthly - b.monthly);
    const total = list.reduce((s, r) => s + r.monthly, 0);
    tips.push({
      key: "subscriptions",
      kind: "subscriptions",
      title: `${list.length} repeating payment${list.length === 1 ? "" : "s"}`,
      detail: `${list.map((r) => r.name).slice(0, 4).join(", ")}${list.length > 4 ? "…" : ""}: about ${fmt(total)} a month. Dropping the one you use least saves around ${fmt(list[0].monthly)}.`,
      monthly: round(list[0].monthly),
      ids: idsOf(list.flatMap((r) => r.items)),
    });
  }

  // the flexible categories: a 20% trim
  for (const [c, what] of Object.entries(DISCRETIONARY)) {
    const spent = avg.byCategory[c] || 0;
    if (covered.has(c) || spent < 50) continue;
    tips.push({
      key: `trim-${c}`,
      kind: "trim",
      category: c,
      title: `Spend a fifth less on ${what}`,
      detail: `You average ${fmt(spent)} a month on ${categoryLabel(c).toLowerCase()}.`,
      monthly: round(spent * 0.2),
      ids: idsOf(expenses.filter((t) => t.category === c)),
    });
  }

  return tips.filter((t) => t.monthly > 0).sort((a, b) => b.monthly - a.monthly);
};

// Whether a planned purchase fits. Money for it comes from:
//   - the savings goal (up to what's in it, after other plans that use the same goal),
//   - then what's usually left over each month from now until the plan's month, after
//     earlier plans have had their share.
// status: "affordable" (uses at most 60% of the spare money), "tight" (fits, but only just),
// or "short" (doesn't fit; `shortfall` is how much is missing).
export const planFeasibility = (plan, { avg, plans = [], goals = [], now = new Date() }) => {
  const current = monthKey(now);
  const month = plan.plan_month < current ? current : plan.plan_month;
  const monthsToSave = monthsBetween(current, month) + 1; // this month included
  const spare = Math.max(avg.surplus, 0);

  // other plans that come first: an earlier month, or the same month and added before this
  // one (a plan not saved yet comes after all the others)
  const before = (p) =>
    p.plan_month < plan.plan_month ||
    (p.plan_month === plan.plan_month &&
      (!plan.created_timestamp || (p.created_timestamp && p.created_timestamp < plan.created_timestamp)));
  const others = plans.filter((p) => p.plan_uuid !== plan.plan_uuid && before(p));
  const goal = plan.goal_uuid ? goals.find((g) => g.goal_uuid === plan.goal_uuid) : null;
  const goalClaims = others
    .filter((p) => p.goal_uuid && p.goal_uuid === plan.goal_uuid)
    .reduce((s, p) => s + Number(p.from_savings), 0);
  const goalAvailable = goal ? Math.max(Number(goal.saved) - goalClaims, 0) : 0;
  const fromSavings = Math.min(Number(plan.from_savings) || 0, goalAvailable);
  const savingsShort = (Number(plan.from_savings) || 0) - fromSavings;

  const remainder = Number(plan.amount) - fromSavings;
  const earlierClaims = others.reduce((s, p) => s + Math.max(Number(p.amount) - Number(p.from_savings), 0), 0);
  const available = Math.max(spare * monthsToSave - earlierClaims, 0);
  const perMonth = remainder / monthsToSave;

  const status = remainder <= available * 0.6 ? "affordable" : remainder <= available ? "tight" : "short";
  const shortfall = Math.max(remainder - available, 0);
  // the first month it would fit, saving all the spare money from now on
  let earliest = null;
  if (status === "short" && spare > 0) {
    const months = Math.ceil((remainder + earlierClaims) / spare);
    earliest = addMonths(current, months - 1);
  }
  return {
    status,
    month,
    monthsToSave,
    fromSavings,
    savingsShort,
    remainder,
    perMonth,
    available,
    spare,
    earlierClaims,
    shortfall,
    earliest,
  };
};

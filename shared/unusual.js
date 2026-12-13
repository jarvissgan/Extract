// Spots expenses that are much bigger than usual. Pure functions so they can be unit tested.
//
// Transactions are { uuid, type, amount, category, name, recurring?, ignored? }.
// A transaction is compared, in order, with:
//   1. earlier ones with the same name (3 or more): flagged at 2x their usual amount, and at least 20 more;
//   2. its category (5 or more): flagged at 3x the usual, and at least 50 more;
//   3. all spending (10 or more): flagged at 5x the usual, and at least 100.
// The first comparison that has enough history decides. Repeating and ignored transactions
// are never flagged.

const median = (sorted) => {
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

const counts = (t) => t.type === "expense" && !t.recurring && !t.ignored && t.amount > 0;

export const nameKey = (name) => String(name || "").trim().toLowerCase();

// Usual amounts from past transactions (e.g. the last six months).
export const buildBaseline = (transactions) => {
  const byName = new Map();
  const byCategory = new Map();
  const all = [];
  for (const t of transactions) {
    if (!counts(t)) continue;
    const n = nameKey(t.name);
    if (!byName.has(n)) byName.set(n, []);
    byName.get(n).push(t.amount);
    if (!byCategory.has(t.category)) byCategory.set(t.category, []);
    byCategory.get(t.category).push(t.amount);
    all.push(t.amount);
  }
  const summarize = (list) => ({ count: list.length, usual: median([...list].sort((a, b) => a - b)) });
  return {
    byName: new Map([...byName].map(([k, v]) => [k, summarize(v)])),
    byCategory: new Map([...byCategory].map(([k, v]) => [k, summarize(v)])),
    overall: all.length ? summarize(all) : { count: 0, usual: 0 },
  };
};

// null, or { basis: "name" | "category" | "overall", usual, times }
export const checkUnusual = (t, baseline) => {
  if (!baseline || !counts(t)) return null;
  const verdict = (basis, usual, times, minExtra) =>
    usual > 0 && t.amount >= usual * times && t.amount - usual >= minExtra
      ? { basis, usual, times: t.amount / usual }
      : null;

  const byName = baseline.byName.get(nameKey(t.name));
  if (byName && byName.count >= 3) return verdict("name", byName.usual, 2, 20);
  const byCategory = baseline.byCategory.get(t.category);
  if (byCategory && byCategory.count >= 5) return verdict("category", byCategory.usual, 3, 50);
  if (baseline.overall.count >= 10) {
    const v = verdict("overall", baseline.overall.usual, 5, 0);
    return v && t.amount >= 100 ? v : null;
  }
  return null;
};

// "About 4x what you usually spend on Coffee ($5)"
export const unusualReason = (t, u, { fmt = (n) => String(Math.round(n)), categoryLabel = (c) => c } = {}) => {
  const times = u.times >= 10 ? Math.round(u.times) : Math.round(u.times * 10) / 10;
  if (u.basis === "name") return `About ${times}× what you usually spend on ${t.name.trim()} (${fmt(u.usual)})`;
  if (u.basis === "category") return `About ${times}× a usual ${categoryLabel(t.category)} purchase (${fmt(u.usual)})`;
  return `About ${times}× your usual purchase (${fmt(u.usual)})`;
};

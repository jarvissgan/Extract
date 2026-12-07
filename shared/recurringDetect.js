// Spots transactions that look like they repeat every month (subscriptions, bills, salary)
// but aren't set up as recurring yet, so the app can offer to add them.
//
// A group counts as recurring when the same name and type shows up in at least 3 different
// months, about once a month, for a similar amount, on a similar day, and recently enough
// that it is probably still going.

import { sameName } from "./importDuplicates.js";

const MIN_MONTHS = 3;
const AMOUNT_TOLERANCE = 0.15; // within 15% of the usual amount
const DAY_TOLERANCE = 5; // within 5 days of the usual day of the month
const STALE_DAYS = 45; // the last one must be this recent

// "NETFLIX.COM 8392 SG" -> "netflixcomsg": references and card digits change every month
export const recurringKey = (name) =>
  String(name || "")
    .toLowerCase()
    .replace(/^(refund|cashback)\s*[:(]\s*/, "")
    .replace(/[^a-z]/g, "");

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

const monthOf = (d) => d.getFullYear() * 12 + d.getMonth();

// Distance between two days of the month, treating the 30th and the 2nd as close.
const dayGap = (a, b) => {
  const gap = Math.abs(a - b);
  return Math.min(gap, 31 - gap);
};

// transactions: [{ name, amount, type, date (Date or ISO string), category, recurring }]
// rules: existing recurring rules [{ name, transaction_type }]
// dismissed: keys (recurringKey + "|" + type) the person said aren't recurring
// returns suggestions, most recent first:
//   { key, name, type, amount, category, day_of_month, months, last_date, next_date }
/**
 * @param {Array<{ name: string, amount: number | string, type?: string, date: Date | string, category?: string, recurring?: boolean }>} transactions
 * @param {Array<{ name: string, transaction_type?: string }>} [rules]
 * @param {{ now?: Date, dismissed?: string[] }} [options]
 * @returns {Array<{ key: string, name: string, type: "expense" | "income", amount: number, category: string, day_of_month: number, months: number, last_date: Date, next_date: Date }>}
 */
export function findRecurring(transactions, rules = [], { now = new Date(), dismissed = [] } = {}) {
  const groups = new Map();
  for (const t of transactions) {
    if (t.recurring) continue;
    const key = `${recurringKey(t.name)}|${t.type === "income" ? "income" : "expense"}`;
    if (key.startsWith("|")) continue;
    const date = t.date instanceof Date ? t.date : new Date(t.date);
    if (Number.isNaN(date.getTime()) || date > now) continue;
    const list = groups.get(key) ?? [];
    list.push({ ...t, date, amount: Number(t.amount) || 0 });
    groups.set(key, list);
  }

  const suggestions = [];
  for (const [key, list] of groups) {
    if (dismissed.includes(key)) continue;
    const type = /** @type {"expense" | "income"} */ (key.endsWith("|income") ? "income" : "expense");
    if (rules.some((r) => (r.transaction_type || "expense") === type && sameName(r.name, list[0].name))) continue;

    list.sort((a, b) => a.date - b.date);

    // about once a month: no month with more than one (a daily coffee isn't a subscription)
    const byMonth = new Map();
    for (const t of list) byMonth.set(monthOf(t.date), [...(byMonth.get(monthOf(t.date)) ?? []), t]);
    if (byMonth.size < MIN_MONTHS || [...byMonth.values()].some((m) => m.length > 1)) continue;

    // the latest run of months in a row (a gap of one month is allowed, e.g. a missed bill)
    const months = [...byMonth.keys()].sort((a, b) => a - b);
    let start = months.length - 1;
    while (start > 0 && months[start] - months[start - 1] <= 2) start--;
    const run = months.slice(start).map((m) => byMonth.get(m)[0]);
    if (run.length < MIN_MONTHS) continue;

    const last = run[run.length - 1];
    if ((now - last.date) / 86_400_000 > STALE_DAYS) continue;

    const usualAmount = median(run.map((t) => t.amount));
    if (usualAmount <= 0 || run.some((t) => Math.abs(t.amount - usualAmount) > usualAmount * AMOUNT_TOLERANCE)) continue;

    // the day closest to all of them, going round the month end (30th, 1st, 29th -> 30th)
    const days = run.map((t) => t.date.getDate());
    const spread = (d) => Math.max(...days.map((x) => dayGap(x, d)));
    const usualDay = days.reduce((best, d) => (spread(d) < spread(best) ? d : best), days[0]);
    if (spread(usualDay) > DAY_TOLERANCE) continue;

    // the next one: this month if it hasn't come and its day hasn't passed, otherwise next month
    // (a late one this month will most likely still arrive, or be imported, on its own)
    const thisMonthDone = monthOf(last.date) === monthOf(now) || now.getDate() > usualDay;
    const nextMonth = new Date(now.getFullYear(), now.getMonth() + (thisMonthDone ? 1 : 0), 1);
    const lastDay = new Date(nextMonth.getFullYear(), nextMonth.getMonth() + 1, 0).getDate();
    const next = new Date(nextMonth.getFullYear(), nextMonth.getMonth(), Math.min(usualDay, lastDay));

    suggestions.push({
      key,
      name: last.name,
      type,
      amount: Math.round(last.amount * 100) / 100,
      category: last.category || (type === "income" ? "income" : "other"),
      day_of_month: usualDay,
      months: run.length,
      last_date: last.date,
      next_date: next,
    });
  }

  return suggestions.sort((a, b) => b.last_date - a.last_date);
}

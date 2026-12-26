import { randomUUID } from "node:crypto";
import { TtlCache } from "./cache.js";
import { nextPeriod, occurrenceDate, periodOf } from "../shared/upcoming.js";

export { periodOf };

// Creates any transactions that active recurring rules are due for, up to `now`, and returns
// when the next one is due (null if there are no active rules).
// Safe to call often and concurrently: each (rule, month) can only be inserted once.
export async function generateDueRecurring(query, userId, now = new Date()) {
  const rules = await query(
    "SELECT * FROM recurring_transaction WHERE user_id = ? AND active = TRUE",
    [userId]
  );
  const currentPeriod = periodOf(now);
  let nextDue = null;

  for (const rule of rules) {
    let period = rule.last_generated_period ? nextPeriod(rule.last_generated_period) : rule.start_period;
    const rows = [];
    let lastDone = rule.last_generated_period;

    while (period <= currentPeriod) {
      const when = occurrenceDate(period, rule.day_of_month);
      if (when > now) break;
      rows.push([
        randomUUID(),
        userId,
        rule.name,
        rule.amount,
        JSON.stringify({ category: rule.category, transaction_note: rule.note || "", date_only: true }),
        when,
        rule.recurring_uuid,
        period,
        rule.transaction_type || "expense",
      ]);
      lastDone = period;
      period = nextPeriod(period);
    }
    const next = occurrenceDate(period, rule.day_of_month);
    if (!nextDue || next < nextDue) nextDue = next;

    if (rows.length) {
      await query(
        "INSERT IGNORE INTO `transaction` (transaction_uuid, user_id, transaction_name, transaction_amount, transaction_details, created_timestamp, recurring_uuid, recurring_period, transaction_type) VALUES ?",
        [rows]
      );
      await query(
        "UPDATE recurring_transaction SET last_generated_period = ? WHERE recurring_uuid = ?",
        [lastDone, rule.recurring_uuid]
      );
    }
  }
  return nextDue;
}

// Remembers, per user, that nothing is due yet, so reading transactions doesn't check the rules
// every time. Checked again when the next bill is due, and at least every 10 minutes.
const RECHECK_MS = 10 * 60_000;
const nothingDue = new TtlCache({ max: 500, ttlMs: RECHECK_MS });

export const ensureRecurring = (query, userId) =>
  nothingDue.load(userId, async () => {
    const nextDue = await generateDueRecurring(query, userId);
    return { value: true, ttlMs: nextDue ? Math.min(RECHECK_MS, Math.max(0, nextDue - Date.now())) : RECHECK_MS };
  });

// After the user's rules change.
export const refreshRecurring = (query, userId) => {
  nothingDue.delete(userId);
  return ensureRecurring(query, userId);
};

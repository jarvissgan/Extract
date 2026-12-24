import { randomUUID } from "node:crypto";
import { nextPeriod, occurrenceDate, periodOf } from "../shared/upcoming.js";

export { periodOf };

// Creates any transactions that active recurring rules are due for, up to `now`.
// Safe to call often and concurrently: each (rule, month) can only be inserted once.
export async function generateDueRecurring(query, userId, now = new Date()) {
  const rules = await query(
    "SELECT * FROM recurring_transaction WHERE user_id = ? AND active = TRUE",
    [userId]
  );
  const currentPeriod = periodOf(now);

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
}

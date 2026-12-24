// Monthly bills and salary that haven't happened yet, and what they mean for the budget.
// Pure functions, shared by the API (which adds the transactions on the day) and Home (which
// shows them beforehand), so both always agree on the dates.

// Months are handled as "YYYY-MM" strings in UTC.
export const periodOf = (date) =>
  `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;

export const nextPeriod = (period) => {
  const [y, m] = period.split("-").map(Number);
  return periodOf(new Date(Date.UTC(y, m, 1)));
};

// The rule's date in a given month; days past the end of a month use the last day (31 -> 30 Apr).
export const occurrenceDate = (period, dayOfMonth) => {
  const [y, m] = period.split("-").map(Number);
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1, Math.min(dayOfMonth, lastDay), 12, 0, 0));
};

// What active recurring rules will add after `now`, up to and including `until`, soonest first.
export const upcomingFrom = (rules, now, until) => {
  const upcoming = [];
  for (const rule of rules) {
    if (!rule.active) continue;
    for (let period = periodOf(now); period <= periodOf(until); period = nextPeriod(period)) {
      if (period < rule.start_period || period <= (rule.last_generated_period || "")) continue;
      const date = occurrenceDate(period, rule.day_of_month);
      if (date <= now || date > until) continue;
      upcoming.push({
        key: `${rule.recurring_uuid}|${period}`,
        type: rule.transaction_type === "income" ? "income" : "expense",
        name: rule.name,
        amount: Number(rule.amount) || 0,
        category: rule.category,
        date,
      });
    }
  }
  return upcoming.sort((a, b) => a.date.getTime() - b.date.getTime() || b.amount - a.amount);
};

// Where a month's budget stands once its bills are counted.
//   bills:  repeating expenses already in `spent`
//   toCome: repeating expenses still due this month
//   today:  day of the month (the last day for a past month), of `days`
// Bills are fixed, so only the rest of the budget is expected to be spent evenly: rent on the
// 1st isn't "spending too fast", and money needed for a bill on the 28th isn't free to spend.
export const budgetOutlook = ({ budget, spent, bills = 0, toCome = 0, today, days }) => {
  const free = budget - spent - toCome; // what can really still be spent
  const flexible = Math.max(0, budget - bills - toCome);
  const expected = bills + (flexible * today) / days;
  const flexibleUsed = flexible > 0 ? ((spent - bills) / flexible) * 100 : 100;
  const status =
    spent >= budget
      ? "over"
      : free < 0
        ? "short"
        : flexibleUsed >= 80
          ? "close"
          : spent > expected
            ? "behind"
            : "onPace";
  // today counts as a day that can still be spent on
  const daysLeft = days - today + 1;
  return { free, expected, flexibleUsed, status, daysLeft, perDay: Math.max(0, free) / daysLeft };
};

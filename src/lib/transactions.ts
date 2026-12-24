import dayjs from "dayjs";
import { parseJson, type CategoryOption, type IgnoreRule, type Transaction, type TransactionRow } from "./types";
import { isIgnored } from "../../shared/schemas.js";

// ignore: the user's ignore rules (Settings → Categories); matching transactions get `ignored`
export const toTransaction = (row: TransactionRow, ignore: IgnoreRule[] = []): Transaction => {
  const details = parseJson(row.transaction_details, {});
  return {
    uuid: row.transaction_uuid,
    type: row.transaction_type === "income" ? "income" : "expense",
    name: row.transaction_name,
    amount: Number(row.transaction_amount) || 0,
    category: details.category || "other",
    note: details.transaction_note ?? "",
    createdAt: row.created_timestamp,
    updatedAt: row.updated_timestamp,
    recurring: !!row.recurring_uuid,
    ignored: isIgnored(row.transaction_name, ignore),
    // statements imported before date_only existed were saved at exactly 12:00 local time
    dateOnly:
      !!details.date_only ||
      !!row.recurring_uuid ||
      dayjs(row.created_timestamp).format("HH:mm:ss.SSS") === "12:00:00.000",
  };
};

const UNKNOWN_CATEGORY = { label: "Other", color: "gray.6" };

export const findCategory = (categories: CategoryOption[], value: string) =>
  categories.find((c) => c.value === value) ?? { value, ...UNKNOWN_CATEGORY };

export const makeMoneyFormatter = (currency: string) => {
  let format: Intl.NumberFormat;
  try {
    format = new Intl.NumberFormat("en-US", { style: "currency", currency });
  } catch {
    format = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
  }
  return (value: number) => format.format(value);
};

// "$1.2k", "$800": for chart axes, where there's little room. Uses the short symbol, so
// SGD shows as "$" here ("SGD 1.2k" doesn't fit on a phone); tooltips have the full amount.
export const compactMoney = (value: number, currency: string, hidden = false) => {
  if (hidden) return "••••";
  const options = { style: "currency", currencyDisplay: "narrowSymbol", notation: "compact", minimumFractionDigits: 0, maximumFractionDigits: 2 } as const;
  try {
    return new Intl.NumberFormat("en-US", { ...options, currency }).format(value).replace(/K$/, "k");
  } catch {
    return new Intl.NumberFormat("en-US", { ...options, currency: "USD" }).format(value).replace(/K$/, "k");
  }
};

// lets a long amount break after its currency code ("SGD" / "1,513.40"), not mid-number
export const breakable = (money: string) => money.replace(/\u00a0/g, " ");

// "$", "S$", "€"... for input prefixes
export const currencySymbol = (currency: string) => {
  try {
    return (
      new Intl.NumberFormat("en-US", { style: "currency", currency })
        .formatToParts(0)
        .find((p) => p.type === "currency")?.value ?? "$"
    );
  } catch {
    return "$";
  }
};

export const formatDateTime = (value: string | null) => (value ? dayjs(value).format("D MMM YYYY, h:mm A") : "—");

// a transaction's date, with the time only when it's known
export const formatWhen = (t: { createdAt: string; dateOnly?: boolean }, withYear = true) =>
  dayjs(t.createdAt).format(`D MMM${withYear ? " YYYY" : ""}${t.dateOnly ? "" : ", h:mm A"}`);

export const formatDate = (value: string | null) => (value ? dayjs(value).format("D MMM YYYY") : "—");

export const sumAmounts = (list: Transaction[]) => list.reduce((sum, t) => sum + t.amount, 0);
// ignored transactions never count towards spending or income
export const expensesOf = (list: Transaction[]) => list.filter((t) => t.type === "expense" && !t.ignored);
export const incomeOf = (list: Transaction[]) => list.filter((t) => t.type === "income" && !t.ignored);

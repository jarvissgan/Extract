// JSON columns may arrive as strings or already parsed, depending on the database driver.
type JsonColumn<T> = string | T | null;

export interface CategoryOption {
  value: string;
  label: string;
  color: string;
}

export interface TransactionDetails {
  category?: string;
  transaction_note?: string;
  date_only?: boolean;
}

export type TransactionType = "expense" | "income";

export interface TransactionRow {
  transaction_uuid: string;
  transaction_type?: TransactionType;
  user_id: number;
  transaction_name: string;
  transaction_amount: number | string;
  transaction_details: JsonColumn<TransactionDetails>;
  created_timestamp: string;
  updated_timestamp: string | null;
  recurring_uuid?: string | null;
}

export interface Transaction {
  uuid: string;
  type: TransactionType;
  name: string;
  amount: number;
  category: string;
  note: string;
  createdAt: string;
  updatedAt: string | null;
  recurring: boolean;
  // matches an ignore rule in Settings: listed, but left out of every total
  ignored: boolean;
  // only the day is known; don't show a time
  dateOnly: boolean;
}

export interface CategoryRule {
  pattern: string;
  category: string;
}

export interface IgnoreRule {
  pattern: string;
}

export interface UserPreferences {
  budgets?: { monthly?: number | ""; categories?: Record<string, number> };
  rules?: CategoryRule[];
  ignore?: IgnoreRule[];
  notifications?: { email?: boolean };
  currency?: string;
  categories?: CategoryOption[];
  privacy?: { hide_amounts?: boolean };
}

export interface UserRow {
  user_id: number;
  user_sqid: string;
  username: string;
  email: string;
  preference_json: JsonColumn<UserPreferences>;
  account_status: JsonColumn<{ status: string }>;
}

export interface RecurringRule {
  recurring_uuid: string;
  transaction_type: TransactionType;
  name: string;
  amount: number;
  category: string;
  note: string | null;
  day_of_month: number;
  active: number | boolean;
  start_period: string;
  last_generated_period: string | null;
}

// a bill or salary a recurring rule will add (shared/upcoming.js)
export interface Upcoming {
  key: string;
  rule: string; // its recurring_uuid
  type: TransactionType;
  name: string;
  amount: number;
  category: string;
  date: Date;
}

export const parseJson = <T,>(value: JsonColumn<T> | undefined, fallback: T): T => {
  if (value === null || value === undefined || value === "") return fallback;
  if (typeof value !== "string") return value;
  try {
    return (JSON.parse(value) as T) ?? fallback;
  } catch {
    return fallback;
  }
};

export interface SavingsGoal {
  goal_uuid: string;
  name: string;
  target_amount: number;
  target_date: string | null;
  emoji: string | null;
  color: string;
  reached_timestamp: string | null;
  created_timestamp: string;
  saved: number;
  entry_count: number;
}

// values for a new goal, e.g. from a suggestion
export interface GoalPrefill {
  name: string;
  target_amount: number;
  target_date?: string | null;
  emoji: string;
  color: string;
}

export interface PlannedPurchase {
  plan_uuid: string;
  name: string;
  amount: number;
  plan_month: string;
  goal_uuid: string | null;
  from_savings: number;
  category: string;
  note: string | null;
  created_timestamp: string;
}

export interface SavingsEntry {
  entry_uuid: string;
  amount: number;
  note: string | null;
  created_timestamp: string;
}

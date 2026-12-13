export interface AdviceTransaction {
  uuid?: string;
  type: "income" | "expense";
  amount: number;
  category: string;
  name: string;
  createdAt: string;
  recurring?: boolean;
  ignored?: boolean;
}
export interface MonthTotals {
  month: string;
  income: number;
  spent: number;
  byCategory: Record<string, number>;
}
export interface Averages {
  months: number;
  income: number;
  spent: number;
  surplus: number;
  essential: number;
  byCategory: Record<string, number>;
}
export interface SuggestedGoal {
  key: string;
  name: string;
  emoji: string;
  color: string;
  target_amount: number;
  monthly: number;
  months: number;
  reason: string;
}
export interface SavingTip {
  key: string;
  kind: "rising" | "habit" | "subscriptions" | "trim";
  category?: string;
  title: string;
  detail: string;
  monthly: number;
  // the transactions it's about
  ids: string[];
}
export interface PlanInput {
  plan_uuid?: string;
  amount: number;
  plan_month: string;
  goal_uuid: string | null;
  from_savings: number;
  created_timestamp?: string;
}
export interface Feasibility {
  status: "affordable" | "tight" | "short";
  month: string;
  monthsToSave: number;
  fromSavings: number;
  savingsShort: number;
  remainder: number;
  perMonth: number;
  available: number;
  spare: number;
  earlierClaims: number;
  shortfall: number;
  earliest: string | null;
}
export const ESSENTIAL: string[];
export function addMonths(month: string, n: number): string;
export function monthsBetween(from: string, to: string): number;
export function monthlyHistory(transactions: AdviceTransaction[], now?: Date, months?: number): MonthTotals[];
export function averages(history: MonthTotals[]): Averages;
export function suggestGoals(avg: Averages, goals?: { name: string }[], fmt?: (n: number) => string): SuggestedGoal[];
export function savingTips(
  history: MonthTotals[],
  transactions: AdviceTransaction[],
  categoryLabel?: (c: string) => string,
  fmt?: (n: number) => string
): SavingTip[];
export function planFeasibility(
  plan: PlanInput,
  ctx: { avg: { surplus: number }; plans?: PlanInput[]; goals?: { goal_uuid: string; saved: number }[]; now?: Date }
): Feasibility;

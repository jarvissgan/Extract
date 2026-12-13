import { useCallback, useMemo } from "react";
import dayjs from "dayjs";
import { useCurrentUser } from "../context/UserContext";
import { findCategory } from "../lib/transactions";
import { useRangeTransactions } from "./useMonthTransactions";
import { averages, monthlyHistory } from "../../shared/savingsAdvice.js";

// The last six full months of transactions, summed per month and averaged, for the savings
// planner and ideas. `money` formats whole amounts ("$1,250").
export const useSavingsAdvice = () => {
  const { categories, formatMoney } = useCurrentUser();
  const [start, end] = useMemo(() => {
    const thisMonth = dayjs().startOf("month");
    return [thisMonth.subtract(6, "month"), thisMonth.subtract(1, "millisecond")];
  }, []);
  const { transactions, loading, error } = useRangeTransactions(start, end);
  const history = useMemo(() => monthlyHistory(transactions), [transactions]);
  const avg = useMemo(() => averages(history), [history]);
  const money = useCallback((n: number) => formatMoney(Math.round(n)).replace(/\.00$/, ""), [formatMoney]);
  const label = useCallback((c: string) => findCategory(categories, c).label, [categories]);
  return { transactions, history, avg, loading, error, money, label };
};

export type SavingsAdvice = ReturnType<typeof useSavingsAdvice>;

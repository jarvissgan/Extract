import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import dayjs from "dayjs";
import { useCurrentUser } from "./UserContext";
import { useRangeTransactions } from "../hooks/useMonthTransactions";
import { findCategory } from "../lib/transactions";
import type { Transaction } from "../lib/types";
import { buildBaseline, checkUnusual, unusualReason } from "../../shared/unusual.js";

interface UnusualValue {
  // why a transaction looks unusually big, or null; null too once it's marked as expected
  unusualReason: (t: Transaction) => string | null;
  // marks one as expected (on this device), or flags it again
  setExpected: (uuid: string, expected: boolean) => void;
}

const UnusualContext = createContext<UnusualValue | null>(null);

const STORAGE_KEY = "extract.unusual.expected";
const readExpected = () => {
  try {
    return new Set<string>(JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]"));
  } catch {
    return new Set<string>();
  }
};

// Usual amounts from the last six months, for flagging transactions that are much bigger.
export const UnusualProvider = ({ children }: { children: ReactNode }) => {
  const { categories, formatMoney } = useCurrentUser();
  const [start, end] = useMemo(() => [dayjs().startOf("month").subtract(6, "month"), dayjs().endOf("month")], []);
  const { transactions } = useRangeTransactions(start, end);
  const baseline = useMemo(() => buildBaseline(transactions), [transactions]);
  const [expected, setExpectedSet] = useState(readExpected);

  const setExpected = useCallback((uuid: string, isExpected: boolean) => {
    setExpectedSet((prev) => {
      const next = new Set(prev);
      if (isExpected) next.add(uuid);
      else next.delete(uuid);
      // the most recent few hundred are plenty
      localStorage.setItem(STORAGE_KEY, JSON.stringify([...next].slice(-500)));
      return next;
    });
  }, []);

  const reason = useCallback(
    (t: Transaction) => {
      if (expected.has(t.uuid)) return null;
      const u = checkUnusual(t, baseline);
      if (!u) return null;
      const fmt = (n: number) => formatMoney(Math.round(n)).replace(/\.00$/, "");
      return unusualReason(t, u, { fmt, categoryLabel: (c: string) => findCategory(categories, c).label });
    },
    [baseline, expected, formatMoney, categories]
  );

  const value = useMemo(() => ({ unusualReason: reason, setExpected }), [reason, setExpected]);
  return <UnusualContext.Provider value={value}>{children}</UnusualContext.Provider>;
};

// eslint-disable-next-line react-refresh/only-export-components
export const useUnusual = () => {
  const ctx = useContext(UnusualContext);
  if (!ctx) throw new Error("useUnusual must be used inside <UnusualProvider>");
  return ctx;
};

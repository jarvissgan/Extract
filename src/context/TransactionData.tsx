import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import dayjs from "dayjs";
import api from "../lib/api";
import { toTransaction } from "../lib/transactions";
import type { RecurringRule, Transaction, TransactionRow } from "../lib/types";
import { useCurrentUser } from "./UserContext";
import { isIgnored } from "../../shared/schemas.js";

const MONTHS_BACK = 6;
// opening a page, or coming back to the tab, reloads data older than this in the background
const STALE_MS = 60_000;

interface Loaded {
  sqid: string;
  start: string;
  end: string;
  list: Transaction[];
  at: number;
}

interface TransactionData {
  // what's kept: from six months ago to the end of this month (ISO instants)
  start: string;
  end: string;
  // newest first
  transactions: Transaction[];
  loading: boolean;
  error: boolean;
  // when they were loaded (ms), i.e. up to when due bills are among them; now, until they are
  loadedAt: number;
  // monthly bills and salary; empty if they couldn't be loaded, and rulesError lets pages say so
  rules: RecurringRule[];
  rulesLoading: boolean;
  rulesError: boolean;
  refreshIfStale: () => void;
}

const TransactionDataContext = createContext<TransactionData | null>(null);

const currentWindow = () => ({
  start: dayjs().startOf("month").subtract(MONTHS_BACK, "month").toISOString(),
  end: dayjs().endOf("month").toISOString(),
});

// The signed-in user's recent transactions and recurring rules, loaded once and shared. Home,
// Transactions, Reports, Savings, suggestions and the unusual-spending check all look at parts
// of the same six months, so they read this copy instead of each asking the server for theirs.
// Pages get at it through useRangeTransactions, which fetches anything older separately.
export const TransactionDataProvider = ({ children }: { children: ReactNode }) => {
  const { sqid, transactionsVersion, ignoreRules } = useCurrentUser();
  const [range, setRange] = useState(currentWindow);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState(false);
  const [rules, setRules] = useState<{ sqid: string; list: RecurringRule[]; failed?: boolean } | null>(null);
  const [refreshes, setRefreshes] = useState(0);
  const fetchedAt = useRef(0); // 0: not asked for yet
  const { start, end } = range;

  useEffect(() => {
    if (!sqid) {
      // signed out: don't keep someone's transactions in memory
      setLoaded(null);
      setRules(null);
      fetchedAt.current = 0;
      return;
    }
    let cancelled = false;
    fetchedAt.current = Date.now();
    setError(false);
    api
      .get<TransactionRow[]>(`/transaction/user/${sqid}`, { params: { startDate: start, endDate: end } })
      .then((res) => !cancelled && setLoaded({ sqid, start, end, list: res.data.map((r) => toTransaction(r)), at: Date.now() }))
      .catch((err) => {
        console.error(`Unable to load transactions for ${sqid}`, err);
        if (cancelled) return;
        setError(true);
        fetchedAt.current = 1; // try again at the next chance
      });
    api
      .get<RecurringRule[]>("/recurring")
      .then((res) => !cancelled && setRules({ sqid, list: res.data }))
      .catch((err) => {
        console.error("Unable to load recurring transactions", err);
        // pages work without them
        if (!cancelled) setRules((prev) => (prev?.sqid === sqid ? prev : { sqid, list: [], failed: true }));
      });
    return () => {
      cancelled = true;
    };
  }, [sqid, start, end, transactionsVersion, refreshes]);

  const refreshIfStale = useCallback(() => {
    if (!fetchedAt.current || Date.now() - fetchedAt.current < STALE_MS) return;
    fetchedAt.current = Date.now(); // several parts of a page may ask at once
    // a tab left open past the end of the month moves on to the new one
    setRange((prev) => {
      const next = currentWindow();
      return next.end === prev.end ? prev : next;
    });
    setRefreshes((n) => n + 1);
  }, []);

  useEffect(() => {
    const onVisible = () => document.visibilityState === "visible" && refreshIfStale();
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [refreshIfStale]);

  const current = loaded && loaded.sqid === sqid && loaded.end === end ? loaded : null;
  // ignore rules apply straight away, without refetching
  const transactions = useMemo(
    () => (current?.list ?? []).map((t) => (isIgnored(t.name, ignoreRules) ? { ...t, ignored: true } : t)),
    [current, ignoreRules]
  );

  const value = useMemo(
    () => ({
      start,
      end,
      transactions,
      loading: !current && !error,
      // a failed refresh (say, a phone waking up offline) keeps showing what's there
      error: !current && error,
      loadedAt: current?.at ?? Date.now(),
      rules: rules && rules.sqid === sqid ? rules.list : [],
      rulesLoading: rules?.sqid !== sqid,
      rulesError: rules?.sqid === sqid && !!rules.failed,
      refreshIfStale,
    }),
    [start, end, transactions, current, error, rules, sqid, refreshIfStale]
  );
  return <TransactionDataContext.Provider value={value}>{children}</TransactionDataContext.Provider>;
};

// eslint-disable-next-line react-refresh/only-export-components
export const useTransactionData = () => {
  const ctx = useContext(TransactionDataContext);
  if (!ctx) throw new Error("useTransactionData must be used inside <TransactionDataProvider>");
  return ctx;
};

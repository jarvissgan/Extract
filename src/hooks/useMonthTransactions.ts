import { useEffect, useMemo, useRef, useState } from "react";
import dayjs, { type Dayjs } from "dayjs";
import { useLocation, useSearchParams } from "react-router";
import api from "../lib/api";
import { expensesOf, incomeOf, sumAmounts, toTransaction } from "../lib/transactions";
import type { Transaction, TransactionRow } from "../lib/types";
import { usePageSwipe } from "./usePageSwipe";
import { useCurrentUser } from "../context/UserContext";
import { useTransactionData } from "../context/TransactionData";

// Where a transaction link was opened from (page + ?month=), so Back returns there.
export const useFromHere = () => {
  const { pathname, search } = useLocation();
  return { from: pathname + search };
};

// "?month=YYYY-MM" for the month being looked at, from this page's URL or, on a
// transaction's page, the list it was opened from. Menu links keep it, so moving between
// Home and Transactions (or coming back from a transaction) stays on that month.
export const useMonthQuery = () => {
  const { search, state } = useLocation();
  const from = (state as { from?: string } | null)?.from ?? "";
  const month = /[?&]month=(\d{4}-\d{2})/.exec(search)?.[1] ?? /[?&]month=(\d{4}-\d{2})/.exec(from)?.[1];
  return month ? `?month=${month}` : "";
};

// The selected month lives in the URL (?month=YYYY-MM) so it survives refreshes and links.
export const useSelectedMonth = () => {
  const [params, setParams] = useSearchParams();
  const fromUrl = params.get("month");
  const parsed = fromUrl && /^\d{4}-\d{2}$/.test(fromUrl) ? dayjs(`${fromUrl}-01`) : dayjs();
  const month = parsed.startOf("month");

  const setMonth = (value: string | null) => {
    const next = new URLSearchParams(params);
    if (value) next.set("month", dayjs(value).format("YYYY-MM"));
    else next.delete("month");
    setParams(next, { replace: true });
  };

  // which way the month last moved, so the page can slide the right way
  const key = month.format("YYYY-MM");
  const [moved, setMoved] = useState<{ key: string; direction: "next" | "prev" | null }>({ key, direction: null });
  if (moved.key !== key) setMoved({ key, direction: key > moved.key ? "next" : "prev" });

  // swipe left for the next month (not past this one), right for the previous
  const isCurrent = month.isSame(dayjs(), "month");
  const swipe = usePageSwipe({
    onNext: isCurrent ? undefined : () => setMonth(month.add(1, "month").format("YYYY-MM-DD")),
    onPrev: () => setMonth(month.subtract(1, "month").format("YYYY-MM-DD")),
  });

  return { month, setMonth, direction: moved.direction, swipe };
};

// The signed-in user's transactions between two local-time instants. The last six months come
// from the shared copy (TransactionData); ranges that go further back are fetched here, once
// `enabled`.
export const useRangeTransactions = (start: Dayjs, end: Dayjs, enabled = true) => {
  const { sqid, transactionsVersion, ignoreRules } = useCurrentUser();
  const shared = useTransactionData();
  const { refreshIfStale } = shared;
  // exact instants, so the server (which stores UTC) filters on the user's local time
  const startDate = start.toISOString();
  const endDate = end.toISOString();
  const isShared = startDate >= shared.start && endDate <= shared.end;

  const [rows, setRows] = useState<TransactionRow[]>([]);
  const [fetching, setFetching] = useState(true);
  const [failed, setFailed] = useState(false);
  // the spinner only for a new range; a refresh after an add or edit keeps the page (and
  // anything being typed into it) on screen
  const shownRange = useRef("");

  useEffect(() => {
    if (isShared) refreshIfStale();
  }, [isShared, startDate, endDate, refreshIfStale]);

  useEffect(() => {
    if (!sqid || !enabled) return;
    if (isShared) {
      // let go of an older range once it's no longer shown
      shownRange.current = "";
      setRows((prev) => (prev.length ? [] : prev));
      setFetching(true);
      return;
    }
    let cancelled = false;
    const range = `${sqid}|${startDate}|${endDate}`;
    if (shownRange.current !== range) setFetching(true);
    setFailed(false);

    api
      .get<TransactionRow[]>(`/transaction/user/${sqid}`, { params: { startDate, endDate } })
      .then((res) => {
        if (cancelled) return;
        setRows(res.data);
        shownRange.current = range;
      })
      .catch((err) => {
        console.error(`Unable to load transactions for ${sqid}`, err);
        if (!cancelled) setFailed(true);
      })
      .finally(() => {
        if (!cancelled) setFetching(false);
      });

    return () => {
      cancelled = true;
    };
  }, [sqid, isShared, startDate, endDate, enabled, transactionsVersion]);

  const transactions: Transaction[] = useMemo(
    () =>
      isShared
        ? shared.transactions.filter((t) => t.createdAt >= startDate && t.createdAt <= endDate)
        : // ignore rules apply straight away, without refetching
          rows.map((r) => toTransaction(r, ignoreRules)),
    [isShared, shared.transactions, startDate, endDate, rows, ignoreRules]
  );
  const loading = isShared ? shared.loading : fetching;
  const error = isShared ? shared.error : failed;

  const spent = sumAmounts(expensesOf(transactions));
  const income = sumAmounts(incomeOf(transactions));

  return { transactions, spent, income, loading, error };
};

export const useMonthTransactions = (month: Dayjs) =>
  useRangeTransactions(month.startOf("month"), month.endOf("month"));

import { useEffect, useState } from "react";
import api from "../lib/api";
import type { RecurringRule } from "../lib/types";
import { useCurrentUser } from "../context/UserContext";

// The user's monthly bills and salary. Reloads with the transactions, since adding a
// repeating transaction also adds a rule. If they can't load, the page works without
// them, and `error` lets it say so.
export const useRecurringRules = () => {
  const { sqid, transactionsVersion } = useCurrentUser();
  const [rules, setRules] = useState<RecurringRule[]>([]);
  // only the first load; later ones keep what's on screen
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!sqid) return;
    let cancelled = false;
    api
      .get<RecurringRule[]>("/recurring")
      .then((res) => {
        if (cancelled) return;
        setRules(res.data);
        setError(false);
      })
      .catch((err) => {
        console.error("Unable to load recurring transactions", err);
        if (!cancelled) setError(true);
      })
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [sqid, transactionsVersion]);

  return { rules, loading, error };
};

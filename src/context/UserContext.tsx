import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useAuth0 } from "@auth0/auth0-react";
import api, { setAccessTokenGetter } from "../lib/api";
import { currencySymbol, makeMoneyFormatter } from "../lib/transactions";
import {
  parseJson,
  type CategoryOption,
  type CategoryRule,
  type IgnoreRule,
  type UserPreferences,
  type UserRow,
} from "../lib/types";
import { userCategories } from "../../shared/schemas.js";

// sessionExpired: the login needs renewing (Auth0 couldn't issue a token, or the API rejected it)
type Status = "loading" | "signedOut" | "needsSetup" | "ready" | "error" | "sessionExpired";

const AUTH_ERRORS = ["missing_refresh_token", "login_required", "invalid_grant", "consent_required", "interaction_required"];

const isSessionProblem = (err: unknown) => {
  const e = err as { error?: string; message?: string; response?: { status?: number } };
  return (
    (e.error && AUTH_ERRORS.includes(e.error)) ||
    /refresh token|login required/i.test(e.message ?? "") ||
    e.response?.status === 401
  );
};

interface UserContextValue {
  status: Status;
  user: UserRow | null;
  sqid: string | null;
  preferences: UserPreferences;
  monthlyBudget: number | null;
  categoryBudgets: Record<string, number>;
  rules: CategoryRule[];
  // names left out of every total (Settings → Categories → Ignored transactions)
  ignoreRules: IgnoreRule[];
  categories: CategoryOption[];
  currency: string;
  currencySymbol: string;
  // shows amounts, or a mask like "$••••" while they're hidden
  formatMoney: (value: number) => string;
  hideAmounts: boolean;
  setHideAmounts: (hide: boolean) => void;
  refreshUser: () => Promise<void>;
  // Goes up by one whenever transactions change, so lists know to refetch.
  transactionsVersion: number;
  notifyTransactionsChanged: () => void;
}

const HIDE_KEY = "extract-hide-amounts";

const UserContext = createContext<UserContextValue | null>(null);

export const UserProvider = ({ children }: { children: ReactNode }) => {
  const { isAuthenticated, isLoading, getAccessTokenSilently, user: authUser } = useAuth0();
  const authSub = authUser?.sub;
  const [status, setStatus] = useState<Status>("loading");
  const [user, setUser] = useState<UserRow | null>(null);
  const [transactionsVersion, setTransactionsVersion] = useState(0);

  const refreshUser = useCallback(async () => {
    try {
      const res = await api.get<UserRow>("/user");
      if (res.status === 200 && res.data?.user_sqid) {
        setUser(res.data);
        setStatus("ready");
      } else {
        setUser(null);
        setStatus("needsSetup");
      }
    } catch (err) {
      console.error("Unable to load the signed-in user", err);
      setUser(null);
      setStatus(isSessionProblem(err) ? "sessionExpired" : "error");
    }
  }, []);

  useEffect(() => {
    setAccessTokenGetter(isAuthenticated ? () => getAccessTokenSilently() : null);
  }, [isAuthenticated, getAccessTokenSilently]);

  // Reload the account only when the signed-in person changes, not on every re-render
  // of the auth provider.
  useEffect(() => {
    if (isLoading) return;
    if (!isAuthenticated) {
      setUser(null);
      setStatus("signedOut");
      return;
    }
    setStatus("loading");
    refreshUser();
  }, [isAuthenticated, isLoading, authSub, refreshUser]);

  const notifyTransactionsChanged = useCallback(() => setTransactionsVersion((v) => v + 1), []);

  // The eye button's choice for this visit (kept across reloads in this tab); until it's
  // pressed, the default from Settings applies.
  const [hideOverride, setHideOverride] = useState<boolean | null>(() => {
    try {
      const saved = sessionStorage.getItem(HIDE_KEY);
      return saved === null ? null : saved === "1";
    } catch {
      return null;
    }
  });
  const setHideAmounts = useCallback((hide: boolean) => {
    setHideOverride(hide);
    try {
      sessionStorage.setItem(HIDE_KEY, hide ? "1" : "0");
    } catch {
      // storage unavailable: the choice lasts until the page is reloaded
    }
  }, []);

  const value = useMemo<UserContextValue>(() => {
    const preferences = parseJson<UserPreferences>(user?.preference_json, {});
    const monthly = preferences.budgets?.monthly;
    const currency = preferences.currency || "USD";
    const hideAmounts = hideOverride ?? !!preferences.privacy?.hide_amounts;
    const symbol = currencySymbol(currency);
    const showMoney = makeMoneyFormatter(currency);
    return {
      status,
      user,
      sqid: user?.user_sqid ?? null,
      preferences,
      monthlyBudget: monthly === undefined || monthly === "" || !Number.isFinite(Number(monthly)) ? null : Number(monthly),
      categoryBudgets: preferences.budgets?.categories ?? {},
      // ignore rules pointing at categories that were removed since
      rules: (preferences.rules ?? []).filter((r) =>
        userCategories(preferences).some((c: CategoryOption) => c.value === r.category)
      ),
      ignoreRules: preferences.ignore ?? [],
      categories: userCategories(preferences),
      currency,
      currencySymbol: symbol,
      formatMoney: hideAmounts ? () => `${symbol}••••` : showMoney,
      hideAmounts,
      setHideAmounts,
      refreshUser,
      transactionsVersion,
      notifyTransactionsChanged,
    };
  }, [status, user, refreshUser, transactionsVersion, notifyTransactionsChanged, hideOverride, setHideAmounts]);

  return <UserContext.Provider value={value}>{children}</UserContext.Provider>;
};

// eslint-disable-next-line react-refresh/only-export-components
export const useCurrentUser = () => {
  const ctx = useContext(UserContext);
  if (!ctx) throw new Error("useCurrentUser must be used inside <UserProvider>");
  return ctx;
};

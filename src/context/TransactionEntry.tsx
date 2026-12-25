import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { Button, Group, Text } from "@mantine/core";
import { useHotkeys } from "@mantine/hooks";
import { notifications } from "@mantine/notifications";
import api from "../lib/api";
import type { TransactionType } from "../lib/types";
import { useCurrentUser } from "./UserContext";
import { useTransactionData } from "./TransactionData";
import { buildSuggestions } from "../../shared/suggestions.js";
import AddTransactionModal from "../components/AddTransactionModal";

export interface Suggestion {
  name: string;
  type: TransactionType;
  amount: number;
  category: string;
  note: string;
  uses: number;
}

export interface EntryPrefill {
  type?: TransactionType;
  name?: string;
  amount?: number | string;
  category?: string;
  note?: string;
}

interface TransactionEntryValue {
  openAdd: (prefill?: EntryPrefill) => void;
  suggestions: Suggestion[];
  // shows "Added …" with an Undo button that deletes the new transaction
  confirmAdded: (uuid: string, label: string) => void;
}

const TransactionEntryContext = createContext<TransactionEntryValue | null>(null);

export const TransactionEntryProvider = ({ children }: { children: ReactNode }) => {
  const { status, notifyTransactionsChanged } = useCurrentUser();
  const { transactions } = useTransactionData();
  const suggestions: Suggestion[] = useMemo(() => buildSuggestions(transactions), [transactions]);
  const [opened, setOpened] = useState(false);
  const [prefill, setPrefill] = useState<EntryPrefill | undefined>();
  const ready = status === "ready";

  const openAdd = useCallback((next?: EntryPrefill) => {
    setPrefill(next);
    setOpened(true);
  }, []);

  const confirmAdded = useCallback(
    (uuid: string, label: string) => {
      const id = notifications.show({
        color: "green",
        autoClose: 6000,
        message: (
          <Group justify="space-between" wrap="nowrap" gap="sm">
            <Text size="sm">Added {label}</Text>
            <Button
              size="compact-xs"
              variant="light"
              onClick={async () => {
                notifications.hide(id);
                try {
                  await api.delete(`/transaction/${uuid}`);
                  notifyTransactionsChanged();
                  notifications.show({ message: "Undone.", color: "gray", autoClose: 2500 });
                } catch {
                  notifications.show({ message: "Couldn't undo. Delete it from the list instead.", color: "red" });
                }
              }}
            >
              Undo
            </Button>
          </Group>
        ),
      });
    },
    [notifyTransactionsChanged]
  );

  // N anywhere (outside text fields) opens the add dialog
  useHotkeys(ready ? [["n", () => openAdd()]] : []);

  const value = useMemo(() => ({ openAdd, suggestions, confirmAdded }), [openAdd, suggestions, confirmAdded]);

  return (
    <TransactionEntryContext.Provider value={value}>
      {children}
      {ready && <AddTransactionModal opened={opened} onClose={() => setOpened(false)} prefill={prefill} />}
    </TransactionEntryContext.Provider>
  );
};

// eslint-disable-next-line react-refresh/only-export-components
export const useTransactionEntry = () => {
  const ctx = useContext(TransactionEntryContext);
  if (!ctx) throw new Error("useTransactionEntry must be used inside <TransactionEntryProvider>");
  return ctx;
};

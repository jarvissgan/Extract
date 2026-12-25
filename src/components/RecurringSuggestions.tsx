import { useCallback, useEffect, useMemo, useState } from "react";
import { Button, Card, Divider, Group, Stack, Text } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { IconRepeat } from "@tabler/icons-react";
import dayjs from "dayjs";
import api from "../lib/api";
import { useCurrentUser } from "../context/UserContext";
import { useTransactionData } from "../context/TransactionData";
import { findRecurring } from "../../shared/recurringDetect.js";

// "Not recurring" answers are kept on this device, per account.
const dismissedKey = (sqid: string) => `extract.recurring.dismissed.${sqid}`;
const readDismissed = (sqid: string): string[] => {
  try {
    const list = JSON.parse(localStorage.getItem(dismissedKey(sqid)) || "[]");
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
};

interface Suggestion {
  key: string;
  name: string;
  type: "expense" | "income";
  amount: number;
  category: string;
  day_of_month: number;
  months: number;
  next_date: Date;
}

// Transactions from the last few months that look like monthly bills, subscriptions or
// salary, with a button to make each one recurring. Shows nothing when there are none.
const RecurringSuggestions = ({ onAdded, withCard = true }: { onAdded?: () => void; withCard?: boolean }) => {
  const { transactions, rules } = useTransactionData();
  const { sqid, categories, formatMoney, notifyTransactionsChanged } = useCurrentUser();
  const today = dayjs().endOf("day").toISOString();
  const [dismissed, setDismissed] = useState<string[]>([]);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    if (sqid) setDismissed(readDismissed(sqid));
  }, [sqid]);

  const suggestions: Suggestion[] = useMemo(
    () =>
      findRecurring(
        transactions
          // e.g. a monthly transfer to your own savings account: ignored on purpose
          .filter((t) => !t.ignored && t.createdAt <= today)
          .map((t) => ({ ...t, date: t.createdAt })),
        rules,
        { dismissed }
      ),
    [transactions, rules, dismissed, today]
  );

  const dismiss = useCallback(
    (s: Suggestion) => {
      if (!sqid) return;
      const next = [...readDismissed(sqid), s.key];
      localStorage.setItem(dismissedKey(sqid), JSON.stringify(next));
      setDismissed(next);
    },
    [sqid]
  );

  const makeRecurring = async (s: Suggestion) => {
    setBusy(s.key);
    try {
      await api.post("/recurring", {
        transaction_type: s.type,
        name: s.name,
        amount: s.amount,
        category: categories.some((c) => c.value === s.category) ? s.category : s.type === "income" ? "income" : "other",
        day_of_month: s.day_of_month,
        start_period: dayjs(s.next_date).format("YYYY-MM"),
      });
      notifications.show({ message: `“${s.name}” will be added every month.`, color: "green" });
      notifyTransactionsChanged();
      onAdded?.();
    } catch {
      notifications.show({ message: "Couldn't make it recurring.", color: "red" });
    } finally {
      setBusy(null);
    }
  };

  if (suggestions.length === 0) return null;

  const list = (
    <Stack gap={0}>
      {suggestions.map((s, i) => (
        <div key={s.key}>
          {i > 0 && <Divider />}
          <Group justify="space-between" py="sm" gap="sm">
            <div style={{ minWidth: 0, flex: "1 1 200px" }}>
              <Text fw={600} truncate>
                {s.name}{" "}
                <Text span fw={600} c={s.type === "income" ? "teal" : undefined}>
                  {s.type === "income" ? "+" : ""}
                  {formatMoney(s.amount)}
                </Text>
              </Text>
              <Text size="xs" c="dimmed">
                {s.months} months in a row, around day {s.day_of_month} · next {dayjs(s.next_date).format("D MMM")}
              </Text>
            </div>
            <Group gap="xs" wrap="nowrap">
              <Button variant="subtle" color="gray" size="sm" h={44} onClick={() => dismiss(s)}>
                Not recurring
              </Button>
              <Button variant="light" size="sm" h={44} loading={busy === s.key} onClick={() => makeRecurring(s)}>
                Make recurring
              </Button>
            </Group>
          </Group>
        </div>
      ))}
    </Stack>
  );

  const title = (
    <Group gap="xs" mb={4}>
      <IconRepeat size={18} />
      <Text fw={600}>Looks recurring</Text>
    </Group>
  );
  const blurb = (
    <Text size="sm" c="dimmed">
      These came round every month. Make them recurring and they&apos;re added for you on the day.
    </Text>
  );

  return withCard ? (
    <Card padding="md">
      {title}
      {blurb}
      {list}
    </Card>
  ) : (
    <Stack gap={0} mb="md">
      {title}
      {blurb}
      {list}
    </Stack>
  );
};

export default RecurringSuggestions;

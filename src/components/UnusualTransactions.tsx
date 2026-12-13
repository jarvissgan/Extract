import { Link } from "react-router";
import { Button, Card, Group, Stack, Text, ThemeIcon, UnstyledButton } from "@mantine/core";
import { IconAlertTriangle } from "@tabler/icons-react";
import { useCurrentUser } from "../context/UserContext";
import { useUnusual } from "../context/UnusualContext";
import { useFromHere } from "../hooks/useMonthTransactions";
import { formatWhen } from "../lib/transactions";
import type { Transaction } from "../lib/types";

// Expenses much bigger than usual, at the top of Home so they're hard to miss. Each can be
// opened, or marked as expected to stop flagging it.
const UnusualTransactions = ({ transactions }: { transactions: Transaction[] }) => {
  const { sqid, formatMoney } = useCurrentUser();
  const { unusualReason, setExpected } = useUnusual();
  const fromHere = useFromHere();
  const flagged = transactions
    .map((t) => ({ t, reason: unusualReason(t) }))
    .filter((f): f is { t: Transaction; reason: string } => !!f.reason)
    .sort((a, b) => b.t.amount - a.t.amount);
  if (!flagged.length) return null;

  return (
    <Card
      padding="md"
      aria-label="Unusual transactions"
      style={{ borderColor: "var(--mantine-color-orange-filled)", borderLeftWidth: 4 }}
    >
      <Group gap="xs" mb="xs" wrap="nowrap">
        <ThemeIcon color="orange" variant="light" size={28} radius="md">
          <IconAlertTriangle size={16} />
        </ThemeIcon>
        <Text fw={700}>
          {flagged.length} unusual transaction{flagged.length === 1 ? "" : "s"}
        </Text>
      </Group>
      <Stack gap={0}>
        {flagged.map(({ t, reason }) => (
          <Group key={t.uuid} wrap="nowrap" gap="xs" py={6} style={{ borderTop: "1px solid var(--mantine-color-default-border)" }}>
            <UnstyledButton
              component={Link}
              to={`/transactions/${sqid}/${t.uuid}`}
              state={fromHere}
              style={{ flex: 1, minWidth: 0 }}
              mih={44}
              display="flex"
            >
              <div style={{ flex: 1, minWidth: 0, alignSelf: "center" }}>
                <Group justify="space-between" wrap="nowrap" gap="xs">
                  <Text fw={600} size="sm" truncate>
                    {t.name}
                  </Text>
                  <Text fw={700} c="orange" className="tabular" style={{ flexShrink: 0 }}>
                    {formatMoney(t.amount)}
                  </Text>
                </Group>
                <Text size="xs" c="dimmed">
                  {formatWhen(t, false)} · {reason}
                </Text>
              </div>
            </UnstyledButton>
            <Button variant="subtle" color="gray" size="xs" onClick={() => setExpected(t.uuid, true)} aria-label={`${t.name} is expected`}>
              Expected
            </Button>
          </Group>
        ))}
      </Stack>
    </Card>
  );
};

export default UnusualTransactions;

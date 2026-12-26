import { useState } from "react";
import { Box, Button, Card, Group, SimpleGrid, Text, UnstyledButton } from "@mantine/core";
import type { Dayjs } from "dayjs";
import { Link } from "react-router";
import { useCurrentUser } from "../context/UserContext";
import type { Transaction } from "../lib/types";
import { expensesOf, sumAmounts } from "../lib/transactions";

// Where the month's money went, largest first. A category with a budget shows its bar
// against that budget (amber near it, red over it); the rest are compared with the
// biggest category. Each row opens its transactions.
// compact: one column, for a narrow side panel
const CategoryBreakdown = ({ transactions, month, compact = false }: { transactions: Transaction[]; month: Dayjs; compact?: boolean }) => {
  const { sqid, categories, categoryBudgets, formatMoney } = useCurrentUser();
  const expenses = expensesOf(transactions);
  const rows = categories
    .map((c) => {
      const spent = sumAmounts(expenses.filter((t) => t.category === c.value));
      const budget = categoryBudgets[c.value] > 0 ? categoryBudgets[c.value] : null;
      return { key: c.value, label: c.label, color: c.color, spent, budget };
    })
    .filter((r) => r.spent > 0 || r.budget)
    .sort((a, b) => b.spent - a.spent);
  const biggest = Math.max(...rows.map((r) => r.spent), 1);
  // the biggest few, so the card stays short; the rest are a tap away
  const [showAll, setShowAll] = useState(false);
  const limit = compact ? Infinity : 4;
  const shown = showAll || rows.length <= limit + 1 ? rows : rows.slice(0, limit);

  return (
    <Card padding="md">
      <Text fw={600} mb="sm">
        Where it went
      </Text>
      {rows.length === 0 ? (
        <Text c="dimmed">Nothing spent yet this month. Add a transaction and it shows up here by category.</Text>
      ) : (
        <SimpleGrid cols={compact ? 1 : { base: 1, md: 2 }} spacing="xl" verticalSpacing={{ base: 0, sm: "sm" }}>
          {shown.map((r) => {
            const percent = r.budget ? (r.spent / r.budget) * 100 : (r.spent / biggest) * 100;
            const barColor = !r.budget
              ? `var(--mantine-color-${r.color.replace(".", "-")})`
              : percent > 100
                ? "var(--mantine-color-red-filled)"
                : percent >= 80
                  ? "var(--mantine-color-yellow-filled)"
                  : "var(--mantine-primary-color-filled)";
            return (
              <UnstyledButton
                key={r.key}
                component={Link}
                to={`/transactions/${sqid}?month=${month.format("YYYY-MM")}&category=${r.key}`}
                data-testid="category-row"
                mih={{ base: 44, sm: 0 }}
                style={{ display: "flex", flexDirection: "column", justifyContent: "center", gap: 4 }}
              >
                <Group justify="space-between" gap="xs" wrap="nowrap" w="100%">
                  <Text size="sm" fw={500} truncate>
                    {r.label}
                  </Text>
                  <Text size="sm" className="tabular" c={r.budget && percent > 100 ? "red" : undefined} style={{ flexShrink: 0 }}>
                    {formatMoney(r.spent)}
                    {r.budget && (
                      <Text span c="dimmed">
                        {" "}
                        of {formatMoney(r.budget)}
                      </Text>
                    )}
                  </Text>
                </Group>
                <Box
                  h={6}
                  w="100%"
                  style={{ borderRadius: 999, background: "var(--mantine-color-default-border)", overflow: "hidden" }}
                  role="progressbar"
                  aria-label={r.budget ? `${r.label} budget used` : `${r.label} share of spending`}
                  aria-valuenow={Math.round(Math.min(100, percent))}
                >
                  <Box h="100%" w={`${Math.min(100, percent)}%`} style={{ background: barColor, borderRadius: 999 }} />
                </Box>
              </UnstyledButton>
            );
          })}
        </SimpleGrid>
      )}
      {rows.length > limit + 1 && (
        <Button variant="subtle" size="sm" mt={4} ml={-12} onClick={() => setShowAll((v) => !v)}>
          {showAll ? "Show less" : `Show ${rows.length - limit} more`}
        </Button>
      )}
    </Card>
  );
};

export default CategoryBreakdown;

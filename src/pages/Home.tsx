import { useAuth0 } from "@auth0/auth0-react";
import { Card, Center, Grid, Group, Loader, SimpleGrid, Stack, Text } from "@mantine/core";
import { IconArrowDownRight, IconArrowUpRight } from "@tabler/icons-react";
import dayjs from "dayjs";
import { useMediaQuery } from "@mantine/hooks";
import BudgetPace from "../components/BudgetPace";
import CategoryBreakdown from "../components/CategoryBreakdown";
import MonthHeader from "../components/MonthHeader";
import QuickAddBar from "../components/QuickAddBar";
import RecurringSuggestions from "../components/RecurringSuggestions";
import TransactionTable from "../components/TransactionTable";
import { useCurrentUser } from "../context/UserContext";
import { useMonthTransactions, useSelectedMonth } from "../hooks/useMonthTransactions";
import { expensesOf, findCategory, sumAmounts } from "../lib/transactions";

// One figure in the totals row under the budget.
const Figure = ({ label, value, color, note }: { label: string; value: string; color?: string; note?: React.ReactNode }) => (
  <Stack gap={4}>
    <Text size="sm" c="dimmed" fw={500}>
      {label}
    </Text>
    <Text className="amount" fz={{ base: 20, sm: 26 }} fw={700} c={color}>
      {value}
    </Text>
    {note}
  </Stack>
);

// Home: the budget answer first, then adding a transaction, the month's totals, where the
// money went, and the transactions themselves.
const Home = () => {
  const { user: authUser } = useAuth0();
  const { user, categoryBudgets, categories, formatMoney } = useCurrentUser();
  // the name chosen in setup or Settings; the login's name only until the account exists
  const firstName = user?.username?.trim().split(/\s+/)[0] || authUser?.given_name || authUser?.name || "there";
  const { month, setMonth } = useSelectedMonth();
  // lg and up (1200px): a side column for where the money went
  const wide = useMediaQuery("(min-width: 75em)", false, { getInitialValueInEffect: false });
  const { transactions, spent, income, loading, error } = useMonthTransactions(month);
  const previous = useMonthTransactions(month.subtract(1, "month"));

  const isCurrentMonth = month.isSame(dayjs(), "month");
  const expenses = expensesOf(transactions);
  const net = income - spent;

  // compare with the same point in the previous month when looking at the current month
  const dayOfMonth = isCurrentMonth ? dayjs().date() : month.daysInMonth();
  const previousSoFar = sumAmounts(
    expensesOf(previous.transactions).filter((t) => dayjs(t.createdAt).date() <= dayOfMonth)
  );
  const change = previousSoFar > 0 ? ((spent - previousSoFar) / previousSoFar) * 100 : null;

  const overCategories = Object.entries(categoryBudgets)
    .filter(([key, budget]) => budget > 0 && sumAmounts(expenses.filter((t) => t.category === key)) >= budget)
    .map(([key]) => findCategory(categories, key).label);

  return (
    <Stack p={{ base: "sm", sm: "md", lg: "lg" }} gap="md" maw={1500}>
      <MonthHeader title={`Hello, ${firstName}`} month={month} onMonthChange={setMonth} />

      {loading ? (
        <Center py="xl">
          <Loader />
        </Center>
      ) : error ? (
        <Text c="red">Couldn&apos;t load your transactions. Check your connection and refresh the page.</Text>
      ) : (
        // wide screens: the money and the list on the left, where it went beside them
        <Grid gutter="md">
          <Grid.Col span={wide ? 8 : 12}>
            <Stack gap="md">
              <BudgetPace month={month} spent={spent} overCategories={overCategories} />
              <QuickAddBar />

              <Card padding="md">
                <SimpleGrid cols={3} spacing={{ base: "sm", sm: "xl" }}>
                  <Figure
                    label="Spent"
                    value={formatMoney(spent)}
                    note={
                      change !== null ? (
                        <Group gap={2} c={change > 0 ? "red" : "teal"} wrap="nowrap">
                          {change > 0 ? <IconArrowUpRight size={14} /> : <IconArrowDownRight size={14} />}
                          <Text size="xs" c="inherit">
                            {Math.abs(Math.round(change))}%<Text span inherit visibleFrom="xs"> vs last month</Text>
                          </Text>
                        </Group>
                      ) : (
                        <Text size="xs" c="dimmed">
                          {expenses.length} expense{expenses.length === 1 ? "" : "s"}
                        </Text>
                      )
                    }
                  />
                  <Figure label="Income" value={`+${formatMoney(income)}`} color="teal" />
                  <Figure label="Net" value={`${net < 0 ? "" : "+"}${formatMoney(net)}`} color={net < 0 ? "red" : undefined} />
                </SimpleGrid>
              </Card>

              {!wide && isCurrentMonth && <RecurringSuggestions />}
              {!wide && <CategoryBreakdown transactions={transactions} />}

              <TransactionTable transactions={transactions} emptyText={`No transactions in ${month.format("MMMM YYYY")} yet.`} />
            </Stack>
          </Grid.Col>
          {wide && (
            <Grid.Col span={4}>
              <Stack gap="md" pos="sticky" top={76}>
                <CategoryBreakdown transactions={transactions} compact />
                {isCurrentMonth && <RecurringSuggestions />}
              </Stack>
            </Grid.Col>
          )}
        </Grid>
      )}
    </Stack>
  );
};

export default Home;

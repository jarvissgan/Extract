import { useMemo } from "react";
import { Badge, Button, Card, Center, Group, Loader, SimpleGrid, Stack, Text, ThemeIcon, Title } from "@mantine/core";
import { IconArrowUpRight, IconCoffee, IconPlus, IconRepeat, IconScissors } from "@tabler/icons-react";
import type { GoalPrefill, SavingsGoal } from "../../lib/types";
import type { SavingsAdvice } from "../../hooks/useSavingsAdvice";
import { savingTips, suggestGoals, type SavingTip } from "../../../shared/savingsAdvice.js";

const TIP_ICON: Record<SavingTip["kind"], typeof IconCoffee> = {
  rising: IconArrowUpRight,
  habit: IconCoffee,
  subscriptions: IconRepeat,
  trim: IconScissors,
};

// Goals worth starting, sized from spending, and where money could be saved.
const Ideas = ({
  advice,
  goals,
  onCreateGoal,
}: {
  advice: SavingsAdvice;
  goals: SavingsGoal[];
  onCreateGoal: (prefill: GoalPrefill) => void;
}) => {
  const { avg, history, transactions, money, label, loading } = advice;
  const suggested = useMemo(() => suggestGoals(avg, goals, money), [avg, goals, money]);
  const tips = useMemo(() => savingTips(history, transactions, label, money), [history, transactions, label, money]);
  const total = tips.reduce((s, t) => s + t.monthly, 0);

  if (loading) {
    return (
      <Center py="xl">
        <Loader />
      </Center>
    );
  }
  if (avg.months === 0) {
    return (
      <Card padding="lg">
        <Text fw={600}>Ideas show up after a full month</Text>
        <Text c="dimmed" size="sm" mt={4}>
          Once there&apos;s at least one full month of income and spending, this suggests goals sized to your spending and
          places you could spend less.
        </Text>
      </Card>
    );
  }

  return (
    <Stack gap="lg">
      {suggested.length > 0 && (
        <Stack gap="xs">
          <Title order={4}>Suggested goals</Title>
          <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }} spacing={{ base: "xs", sm: "md" }}>
            {suggested.map((g) => (
              <Card key={g.key} padding="md" aria-label={`Suggested goal ${g.name}`}>
                <Group gap="sm" wrap="nowrap" mb="xs">
                  <ThemeIcon variant="light" color={g.color} size={40} radius="md">
                    <span style={{ fontSize: 20 }}>{g.emoji}</span>
                  </ThemeIcon>
                  <div style={{ minWidth: 0 }}>
                    <Text fw={700}>{g.name}</Text>
                    <Text size="sm" className="tabular">
                      {money(g.target_amount)}{" "}
                      <Text span size="xs" c="dimmed">
                        · {money(g.monthly)} a month for {g.months} month{g.months === 1 ? "" : "s"}
                      </Text>
                    </Text>
                  </div>
                </Group>
                <Text size="sm" c="dimmed" mb="sm">
                  {g.reason}
                </Text>
                <Button
                  variant="light"
                  color={g.color}
                  leftSection={<IconPlus size={16} />}
                  mt="auto"
                  onClick={() =>
                    onCreateGoal({ name: g.name, target_amount: g.target_amount, emoji: g.emoji, color: g.color })
                  }
                >
                  Create goal
                </Button>
              </Card>
            ))}
          </SimpleGrid>
        </Stack>
      )}

      <Stack gap="xs">
        <Group justify="space-between" align="baseline">
          <Title order={4}>Ways to spend less</Title>
          {total > 0 && (
            <Text size="sm" c="dimmed">
              up to{" "}
              <Text span fw={700} c="teal">
                {money(total)}
              </Text>{" "}
              a month ({money(total * 12)} a year)
            </Text>
          )}
        </Group>
        {tips.length === 0 ? (
          <Card padding="md">
            <Text c="dimmed" size="sm">
              Nothing stands out. Your spending looks steady over the last {avg.months} month
              {avg.months === 1 ? "" : "s"}.
            </Text>
          </Card>
        ) : (
          <Card padding={0}>
            {tips.map((t, i) => {
              const Icon = TIP_ICON[t.kind];
              return (
                <Group
                  key={t.key}
                  wrap="nowrap"
                  align="flex-start"
                  gap="sm"
                  px="md"
                  py="sm"
                  style={i ? { borderTop: "1px solid var(--mantine-color-default-border)" } : undefined}
                  data-testid="saving-tip"
                >
                  <ThemeIcon variant="light" color="gray" size={32} radius="md">
                    <Icon size={18} />
                  </ThemeIcon>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <Text fw={600} size="sm">
                      {t.title}
                    </Text>
                    <Text size="xs" c="dimmed">
                      {t.detail}
                    </Text>
                  </div>
                  <Stack gap={0} align="flex-end" style={{ flexShrink: 0 }}>
                    <Badge color="teal" variant="light" className="tabular">
                      {money(t.monthly)}/mo
                    </Badge>
                    <Text size="xs" c="dimmed" className="tabular">
                      {money(t.monthly * 12)}/yr
                    </Text>
                  </Stack>
                </Group>
              );
            })}
          </Card>
        )}
        <Text size="xs" c="dimmed">
          Based on the last {avg.months} full month{avg.months === 1 ? "" : "s"}, leaving out ignored transactions.
          Estimates, not promises.
        </Text>
      </Stack>
    </Stack>
  );
};

export default Ideas;

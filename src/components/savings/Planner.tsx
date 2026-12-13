import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import {
  ActionIcon,
  Badge,
  Button,
  Card,
  Center,
  Group,
  Loader,
  Menu,
  Modal,
  NumberInput,
  Progress,
  Select,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
} from "@mantine/core";
import { MonthPickerInput } from "@mantine/dates";
import { modals } from "@mantine/modals";
import { notifications } from "@mantine/notifications";
import { IconCheck, IconDots, IconPencil, IconPlus, IconShoppingBag, IconTrash } from "@tabler/icons-react";
import dayjs from "dayjs";
import api from "../../lib/api";
import { REFRESH_EVENT } from "../../lib/events";
import type { PlannedPurchase, SavingsGoal } from "../../lib/types";
import { useCurrentUser } from "../../context/UserContext";
import { useIsMobile } from "../../hooks/useIsMobile";
import type { SavingsAdvice } from "../../hooks/useSavingsAdvice";
import { fieldErrors, plannedPurchaseSchema } from "../../../shared/schemas.js";
import { planFeasibility, type Feasibility } from "../../../shared/savingsAdvice.js";

const STATUS = {
  affordable: { label: "Affordable", color: "teal" },
  tight: { label: "Tight", color: "yellow" },
  short: { label: "Not enough", color: "red" },
} as const;

const monthLabel = (m: string) => dayjs(`${m}-01`).format("MMM YYYY");
const thisMonth = () => dayjs().format("YYYY-MM");

// Where the money for a plan comes from, and whether that's enough.
const Breakdown = ({ f, price, money }: { f: Feasibility; price: number; money: (n: number) => string }) => {
  const pct = (n: number) => (price > 0 ? (n / price) * 100 : 0);
  const fromIncome = Math.min(f.remainder, f.available);
  const lines: string[] = [];
  if (f.status === "short") {
    lines.push(
      f.earliest
        ? `${money(f.shortfall)} short. It fits by ${monthLabel(f.earliest)} if you put aside what's left over each month until then.`
        : `${money(f.shortfall)} short, and you usually spend what you earn, so it needs cutting back elsewhere first.`
    );
  } else if (f.monthsToSave > 1) {
    lines.push(`Put aside ${money(f.perMonth)} a month until ${monthLabel(f.month)}.`);
  } else {
    lines.push(`Comes out of ${monthLabel(f.month)}'s money, leaving about ${money(Math.max(f.available - f.remainder, 0))} spare.`);
  }
  if (f.savingsShort > 0) {
    lines.push(`Only ${money(f.fromSavings)} of the savings is free; other plans use the rest.`);
  }
  return (
    <Stack gap={6}>
      <Progress.Root size={10} aria-label="Where the money comes from">
        {f.fromSavings > 0 && <Progress.Section value={pct(f.fromSavings)} color="blue" />}
        {fromIncome > 0 && <Progress.Section value={pct(fromIncome)} color={STATUS[f.status].color} />}
        {f.shortfall > 0 && <Progress.Section value={pct(f.shortfall)} color="red" striped />}
      </Progress.Root>
      <Group gap="md" wrap="wrap">
        {f.fromSavings > 0 && (
          <Text size="xs" c="dimmed">
            <Text span c="blue" fw={600}>●</Text> {money(f.fromSavings)} savings
          </Text>
        )}
        {fromIncome > 0 && (
          <Text size="xs" c="dimmed">
            <Text span c={STATUS[f.status].color} fw={600}>●</Text> {money(fromIncome)} income
          </Text>
        )}
        {f.shortfall > 0 && (
          <Text size="xs" c="dimmed">
            <Text span c="red" fw={600}>●</Text> {money(f.shortfall)} missing
          </Text>
        )}
      </Group>
      {lines.map((l) => (
        <Text key={l} size="sm">
          {l}
        </Text>
      ))}
    </Stack>
  );
};

const PlanModal = ({
  opened,
  plan,
  plans,
  goals,
  advice,
  onClose,
  onSaved,
}: {
  opened: boolean;
  plan: PlannedPurchase | null;
  plans: PlannedPurchase[];
  goals: SavingsGoal[];
  advice: SavingsAdvice;
  onClose: () => void;
  onSaved: () => void;
}) => {
  const { categories, currencySymbol } = useCurrentUser();
  const isMobile = useIsMobile();
  const [name, setName] = useState("");
  const [amount, setAmount] = useState<number | string>("");
  const [month, setMonth] = useState(thisMonth());
  const [category, setCategory] = useState("shopping");
  const [goalUuid, setGoalUuid] = useState<string | null>(null);
  const [fromSavings, setFromSavings] = useState<number | string>("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!opened) return;
    setName(plan?.name ?? "");
    setAmount(plan ? Number(plan.amount) : "");
    setMonth(plan?.plan_month ?? thisMonth());
    setCategory(plan?.category ?? "shopping");
    setGoalUuid(plan?.goal_uuid ?? null);
    setFromSavings(plan && Number(plan.from_savings) > 0 ? Number(plan.from_savings) : "");
    setErrors({});
  }, [opened, plan]);

  const goal = goals.find((g) => g.goal_uuid === goalUuid) ?? null;
  const price = Number(amount) || 0;
  const preview = useMemo(
    () =>
      price > 0
        ? planFeasibility(
            {
              plan_uuid: plan?.plan_uuid,
              amount: price,
              plan_month: month,
              goal_uuid: goalUuid,
              from_savings: goalUuid ? Number(fromSavings) || 0 : 0,
            },
            { avg: advice.avg, plans, goals }
          )
        : null,
    [price, month, goalUuid, fromSavings, plan, plans, goals, advice.avg]
  );

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const parsed = plannedPurchaseSchema.safeParse({
      name,
      amount,
      plan_month: month,
      category,
      goal_uuid: goalUuid,
      from_savings: goalUuid ? fromSavings : 0,
    });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setSaving(true);
    try {
      if (plan) await api.put(`/plans/${plan.plan_uuid}`, parsed.data);
      else await api.post("/plans", parsed.data);
      onSaved();
      onClose();
    } catch {
      notifications.show({ color: "red", message: "Couldn't save the plan. Try again later." });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={plan ? "Edit plan" : "Plan a purchase"}
      centered
      fullScreen={isMobile}
    >
      <form onSubmit={submit} noValidate>
        <Stack gap="sm">
          <TextInput
            label="What is it?"
            placeholder="PS5, new phone, flights…"
            value={name}
            onChange={(e) => setName(e.currentTarget.value)}
            error={errors.name}
            data-autofocus
          />
          <Group grow align="flex-start">
            <NumberInput
              label="Price"
              prefix={currencySymbol}
              thousandSeparator=","
              decimalScale={2}
              allowNegative={false}
              value={amount}
              onChange={setAmount}
              error={errors.amount}
            />
            <MonthPickerInput
              label="Month"
              value={`${month}-01`}
              onChange={(v) => v && setMonth(dayjs(v).format("YYYY-MM"))}
              minDate={dayjs().startOf("month").format("YYYY-MM-DD")}
              valueFormat="MMM YYYY"
              dropdownType={isMobile ? "modal" : "popover"}
              error={errors.plan_month}
            />
          </Group>
          <Select
            label="Category"
            data={categories.filter((c) => c.value !== "income").map((c) => ({ value: c.value, label: c.label }))}
            value={category}
            onChange={(v) => v && setCategory(v)}
            allowDeselect={false}
          />
          <Group grow align="flex-start">
            <Select
              label="Use savings from"
              placeholder="None"
              data={goals.map((g) => ({ value: g.goal_uuid, label: `${g.emoji ?? ""} ${g.name}`.trim() }))}
              value={goalUuid}
              onChange={(v) => {
                setGoalUuid(v);
                const g = goals.find((x) => x.goal_uuid === v);
                if (g && fromSavings === "") setFromSavings(Math.min(Number(g.saved), price || Number(g.saved)));
              }}
              clearable
              error={errors.goal_uuid}
            />
            {goal && (
              <NumberInput
                label="Amount from savings"
                prefix={currencySymbol}
                thousandSeparator=","
                decimalScale={2}
                allowNegative={false}
                value={fromSavings}
                onChange={setFromSavings}
                description={`${advice.money(Number(goal.saved))} saved`}
                // the note under the box, so both boxes in the row line up
                inputWrapperOrder={["label", "input", "description", "error"]}
                error={errors.from_savings}
              />
            )}
          </Group>

          {preview && (
            <Card withBorder padding="sm" aria-label="Can I afford it?">
              <Group justify="space-between" mb={6}>
                <Text fw={600} size="sm">
                  Can I afford it?
                </Text>
                <Badge color={STATUS[preview.status].color} variant="light">
                  {STATUS[preview.status].label}
                </Badge>
              </Group>
              {advice.avg.months === 0 ? (
                <Text size="sm" c="dimmed">
                  Add a full month of income and spending to see whether it fits.
                </Text>
              ) : (
                <Breakdown f={preview} price={price} money={advice.money} />
              )}
            </Card>
          )}

          <Group justify="flex-end" mt="xs">
            <Button variant="default" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              {plan ? "Save changes" : "Add plan"}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
};

// Planned purchases against what's usually left over each month.
const Planner = ({
  goals,
  advice,
  onGoalsChanged,
}: {
  goals: SavingsGoal[];
  advice: SavingsAdvice;
  onGoalsChanged: () => void;
}) => {
  const { sqid, notifyTransactionsChanged } = useCurrentUser();
  const { avg, money, label } = advice;
  const [plans, setPlans] = useState<PlannedPurchase[] | null>(null);
  const [editing, setEditing] = useState<PlannedPurchase | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      setPlans((await api.get<PlannedPurchase[]>("/plans")).data);
    } catch {
      setPlans([]);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  // pull to refresh
  useEffect(() => {
    const reload = () => load();
    window.addEventListener(REFRESH_EVENT, reload);
    return () => window.removeEventListener(REFRESH_EVENT, reload);
  }, [load]);

  const results = useMemo(
    () => new Map((plans ?? []).map((p) => [p.plan_uuid, planFeasibility(p, { avg, plans: plans ?? [], goals })])),
    [plans, avg, goals]
  );

  const open = (p: PlannedPurchase | null) => {
    setEditing(p);
    setModalOpen(true);
  };

  const remove = (p: PlannedPurchase) =>
    modals.openConfirmModal({
      title: `Delete the plan for ${p.name}?`,
      labels: { confirm: "Delete", cancel: "Cancel" },
      confirmProps: { color: "red" },
      onConfirm: async () => {
        await api.delete(`/plans/${p.plan_uuid}`);
        load();
      },
    });

  // records the purchase: an expense today, the savings taken out of the goal, and the plan removed
  const bought = (p: PlannedPurchase) => {
    const f = results.get(p.plan_uuid);
    const fromGoal = f?.fromSavings ?? 0;
    const goal = goals.find((g) => g.goal_uuid === p.goal_uuid);
    modals.openConfirmModal({
      title: `Bought ${p.name}?`,
      children: (
        <Text size="sm">
          This adds a {money(Number(p.amount))} expense today
          {fromGoal > 0 && goal ? `, takes ${money(fromGoal)} out of ${goal.name},` : ""} and removes the plan.
        </Text>
      ),
      labels: { confirm: "Yes, I bought it", cancel: "Not yet" },
      onConfirm: async () => {
        try {
          await api.post("/transaction", {
            sqid,
            transaction_type: "expense",
            transaction_name: p.name,
            transaction_amount: Number(p.amount),
            transaction_details: { category: p.category, transaction_note: p.note ?? "" },
            transaction_date: new Date().toISOString(),
          });
          if (fromGoal > 0 && goal) {
            await api.post(`/savings/${goal.goal_uuid}/entries`, { kind: "withdraw", amount: fromGoal, note: `For ${p.name}` });
          }
          await api.delete(`/plans/${p.plan_uuid}`);
          notifications.show({ color: "green", message: `${p.name} added to your spending.` });
          notifyTransactionsChanged();
          onGoalsChanged();
          load();
        } catch {
          notifications.show({ color: "red", message: "Couldn't record it. Try again later." });
        }
      },
    });
  };

  return (
    <Stack gap="md">
      <Card padding="md">
        <Group justify="space-between" align="flex-end" wrap="wrap" gap="sm">
          <div>
            <Text size="sm" c="dimmed" fw={500}>
              Usually left over each month
            </Text>
            {advice.loading ? (
              <Loader size="sm" mt={6} />
            ) : avg.months === 0 ? (
              <Text size="sm" mt={4}>
                Add a full month of income and spending to see this.
              </Text>
            ) : (
              <>
                <Text className="amount" fz={{ base: 24, sm: 28 }} fw={700} c={avg.surplus < 0 ? "red" : undefined}>
                  {money(avg.surplus)}
                </Text>
                <Text size="xs" c="dimmed">
                  {money(avg.income)} in, {money(avg.spent)} out, over the last {avg.months} month{avg.months === 1 ? "" : "s"}
                </Text>
              </>
            )}
          </div>
          <Button leftSection={<IconPlus size={16} />} onClick={() => open(null)}>
            Plan a purchase
          </Button>
        </Group>
      </Card>

      {!plans ? (
        <Center py="xl">
          <Loader />
        </Center>
      ) : plans.length === 0 ? (
        <Card padding="lg">
          <Stack align="center" gap="xs" py="md">
            <IconShoppingBag size={32} stroke={1.5} />
            <Text fw={600}>Nothing planned yet</Text>
            <Text c="dimmed" size="sm" ta="center" maw={420}>
              Thinking of a PS5, a new phone or a trip? Pick the month, say how much comes from savings, and see whether
              that month can take the rest.
            </Text>
          </Stack>
        </Card>
      ) : (
        <SimpleGrid cols={{ base: 1, sm: 2, xl: 3 }} spacing={{ base: "xs", sm: "md" }}>
          {plans.map((p) => {
            const f = results.get(p.plan_uuid)!;
            const goal = goals.find((g) => g.goal_uuid === p.goal_uuid);
            return (
              <Card key={p.plan_uuid} padding="md" aria-label={`Plan ${p.name}`}>
                <Group justify="space-between" align="flex-start" wrap="nowrap" mb="xs">
                  <div style={{ minWidth: 0 }}>
                    <Text fw={700} truncate>
                      {p.name}
                    </Text>
                    <Text size="xs" c="dimmed" truncate>
                      {monthLabel(p.plan_month)} · {label(p.category)}
                      {goal ? ` · from ${goal.name}` : ""}
                    </Text>
                  </div>
                  <Group gap={4} wrap="nowrap">
                    <Text fw={700} className="tabular">
                      {money(Number(p.amount))}
                    </Text>
                    <Menu position="bottom-end" withinPortal>
                      <Menu.Target>
                        <ActionIcon variant="subtle" color="gray" size="lg" aria-label={`More options for ${p.name}`}>
                          <IconDots size={18} />
                        </ActionIcon>
                      </Menu.Target>
                      <Menu.Dropdown>
                        <Menu.Item leftSection={<IconCheck size={14} />} onClick={() => bought(p)}>
                          I bought it
                        </Menu.Item>
                        <Menu.Item leftSection={<IconPencil size={14} />} onClick={() => open(p)}>
                          Edit plan
                        </Menu.Item>
                        <Menu.Item leftSection={<IconTrash size={14} />} color="red" onClick={() => remove(p)}>
                          Delete plan
                        </Menu.Item>
                      </Menu.Dropdown>
                    </Menu>
                  </Group>
                </Group>
                <Badge color={STATUS[f.status].color} variant="light" mb="xs">
                  {STATUS[f.status].label}
                </Badge>
                {avg.months === 0 ? (
                  <Text size="sm" c="dimmed">
                    Needs a full month of history to check.
                  </Text>
                ) : (
                  <Breakdown f={f} price={Number(p.amount)} money={money} />
                )}
              </Card>
            );
          })}
        </SimpleGrid>
      )}

      <PlanModal
        opened={modalOpen}
        plan={editing}
        plans={plans ?? []}
        goals={goals}
        advice={advice}
        onClose={() => setModalOpen(false)}
        onSaved={load}
      />
    </Stack>
  );
};

export default Planner;

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Checkbox,
  Code,
  ColorSwatch,
  Divider,
  Group,
  NumberInput,
  Paper,
  Select,
  SimpleGrid,
  Stack,
  Switch,
  Table,
  Tabs,
  Text,
  TextInput,
  Title,
  UnstyledButton,
  useMantineTheme,
} from "@mantine/core";
import { modals } from "@mantine/modals";
import { notifications } from "@mantine/notifications";
import { useAuth0 } from "@auth0/auth0-react";
import { useSearchParams } from "react-router";
import {
  IconCheck,
  IconDatabase,
  IconDownload,
  IconPalette,
  IconPencil,
  IconPlus,
  IconRepeat,
  IconTags,
  IconTarget,
  IconTrash,
  IconUser,
} from "@tabler/icons-react";
import { APPEARANCES, useAppearance, type Appearance } from "../theme/Appearance";
import dayjs from "dayjs";
import api from "../lib/api";
import { findCategory } from "../lib/transactions";
import { type RecurringRule, type TransactionRow, type TransactionType } from "../lib/types";
import { downloadFile } from "../lib/csv";
import { useIsMobile } from "../hooks/useIsMobile";
import { useCurrentUser } from "../context/UserContext";
import { getRemember, setRemember } from "../auth/remember";
import RecurringRuleModal from "../components/RecurringRuleModal";
import RecurringSuggestions from "../components/RecurringSuggestions";
import { useSaveAccount } from "../hooks/useSaveAccount";
import { APP_BUILT_AT, APP_VERSION, formatBuiltAt, shortVersion } from "../lib/version";
import {
  BUILTIN_CATEGORIES,
  CATEGORY_COLORS,
  CURRENCIES,
  fieldErrors,
  MAX_IGNORE_RULES,
  MAX_RULES,
  recurringSchema,
} from "../../shared/schemas.js";

// the Add button at the end of a row of inputs: level with the boxes (below their labels) on
// wider screens, a full-width row of its own on phones
const ADD_BUTTON = { mt: { base: 0, sm: 25 }, w: { base: "100%", sm: "auto" } } as const;

const Section = ({ title, description, children }: { title: string; description: string; children: React.ReactNode }) => (
  <Paper withBorder shadow="xs" p={{ base: "md", sm: "lg" }}>
    <Title order={4}>{title}</Title>
    <Text size="sm" c="dimmed" mb="md">
      {description}
    </Text>
    {children}
  </Paper>
);

const slug = (label: string) =>
  label.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);

const AccountSection = () => {
  const { user, preferences, monthlyBudget, currency, currencySymbol } = useCurrentUser();
  const save = useSaveAccount();
  const [username, setUsername] = useState(user?.username ?? "");
  const [budget, setBudget] = useState<number | string>(monthlyBudget ?? "");
  const [newCurrency, setNewCurrency] = useState(currency);
  const [emailNotifications, setEmailNotifications] = useState(!!preferences.notifications?.email);
  const [saving, setSaving] = useState(false);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const ok = await save({
      username: username.trim(),
      preferences: {
        budgets: { ...preferences.budgets, monthly: budget === "" ? "" : Number(budget) },
        currency: newCurrency,
        notifications: { email: emailNotifications },
      },
    });
    setSaving(false);
    if (ok) notifications.show({ message: "Settings saved.", color: "green" });
  };

  return (
    <Section title="Account" description="Your name, monthly budget and currency.">
      <form onSubmit={onSubmit}>
        <Stack maw={420}>
          <TextInput
            label="Name"
            description="Shown in the app, e.g. in the greeting on Home and the sidebar."
            value={username}
            onChange={(e) => setUsername(e.currentTarget.value)}
            maxLength={255}
            required
          />
          <TextInput label="Email" value={user?.email ?? ""} readOnly description="Comes from your login and can't be changed here." />
          <Group grow align="flex-start">
            <NumberInput
              label="Monthly budget"
              prefix={currencySymbol}
              thousandSeparator=","
              decimalScale={2}
              allowNegative={false}
              value={budget}
              onChange={setBudget}
              placeholder="No budget"
            />
            <Select
              label="Currency"
              data={CURRENCIES}
              value={newCurrency}
              onChange={(v) => setNewCurrency(v || "USD")}
              allowDeselect={false}
              searchable
            />
          </Group>
          <Checkbox
            label="Email me notifications"
            checked={emailNotifications}
            onChange={(e) => setEmailNotifications(e.currentTarget.checked)}
          />
          <Group>
            <Button type="submit" loading={saving}>
              Save
            </Button>
          </Group>
        </Stack>
      </form>
    </Section>
  );
};

const CategoriesSection = () => {
  const theme = useMantineTheme();
  const { preferences } = useCurrentUser();
  const save = useSaveAccount();
  const custom = preferences.categories ?? [];
  const { categories } = useCurrentUser();
  const [label, setLabel] = useState("");
  const [labelError, setLabelError] = useState<string | null>(null);
  const [color, setColor] = useState(CATEGORY_COLORS[custom.length % CATEGORY_COLORS.length]);

  const swatch = (c: string) => {
    const [name, shade] = c.split(".");
    return theme.colors[name]?.[Number(shade)] ?? theme.colors.gray[6];
  };

  const add = async (e: FormEvent) => {
    e.preventDefault();
    const value = slug(label);
    if (!value) return;
    // built-in and existing names (e.g. "Travel" or "travel ") would be dropped or rejected
    const existing = categories.find((c) => c.value === value || c.label.toLowerCase() === label.trim().toLowerCase());
    if (existing) {
      setLabelError(`You already have a “${existing.label}” category.`);
      return;
    }
    if (await save({ preferences: { categories: [...custom, { value, label: label.trim(), color }] } })) {
      setLabel("");
      setColor(CATEGORY_COLORS[(custom.length + 1) % CATEGORY_COLORS.length]);
    }
  };

  const remove = (value: string) =>
    modals.openConfirmModal({
      title: "Remove category",
      centered: true,
      children: (
        <Text size="sm">
          Existing transactions in this category will show as &quot;Other&quot; until you change them.
        </Text>
      ),
      labels: { confirm: "Remove", cancel: "Cancel" },
      confirmProps: { color: "red" },
      onConfirm: () => save({ preferences: { categories: custom.filter((c) => c.value !== value) } }),
    });

  return (
    <Section title="Categories" description="Built-in categories are always available. Add your own below.">
      <Group gap="xs" mb="md">
        {BUILTIN_CATEGORIES.map((c) => (
          <Badge key={c.value} variant="light" color={c.color}>
            {c.label}
          </Badge>
        ))}
        {custom.map((c) => (
          <Badge
            key={c.value}
            variant="light"
            color={c.color}
            rightSection={
              <ActionIcon size="xs" variant="transparent" color={c.color} aria-label={`Remove ${c.label}`} onClick={() => remove(c.value)}>
                <IconTrash size={12} />
              </ActionIcon>
            }
          >
            {c.label}
          </Badge>
        ))}
      </Group>
      <form onSubmit={add}>
        <Group align="flex-start" gap="sm">
          <TextInput
            label="New category"
            placeholder="e.g. Kids"
            value={label}
            onChange={(e) => {
              setLabel(e.currentTarget.value);
              setLabelError(null);
            }}
            error={labelError}
            style={{ flex: "1 1 150px" }}
            maw={{ sm: 240 }}
          />
          <Select
            label="Color"
            data={CATEGORY_COLORS.map((c) => ({ value: c, label: c.split(".")[0] }))}
            value={color}
            onChange={(v) => setColor(v || CATEGORY_COLORS[0])}
            leftSection={<ColorSwatch color={swatch(color)} size={14} />}
            allowDeselect={false}
            style={{ flex: "1 1 110px" }}
            maw={{ sm: 150 }}
          />
          <Button type="submit" {...ADD_BUTTON} leftSection={<IconPlus size={16} />} disabled={!slug(label)}>
            Add
          </Button>
        </Group>
      </form>
    </Section>
  );
};

const RecurringSection = () => {
  const { categories, currencySymbol, formatMoney, notifyTransactionsChanged } = useCurrentUser();
  const isMobile = useIsMobile();
  const [rules, setRules] = useState<RecurringRule[]>([]);
  const [editing, setEditing] = useState<RecurringRule | null>(null);
  const [type, setType] = useState<TransactionType>("expense");
  const [name, setName] = useState("");
  const [amount, setAmount] = useState<number | string>("");
  const [category, setCategory] = useState("other");
  const [day, setDay] = useState<number | string>(1);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    const res = await api.get<RecurringRule[]>("/recurring");
    setRules(res.data);
  }, []);

  useEffect(() => {
    load().catch(() =>
      notifications.show({ message: "Couldn't load recurring transactions.", color: "red" })
    );
  }, [load]);

  const toBody = (r: RecurringRule, changes: Partial<RecurringRule> = {}) => {
    const merged = { ...r, ...changes };
    return {
      transaction_type: merged.transaction_type,
      name: merged.name,
      amount: merged.amount,
      category: merged.category,
      note: merged.note ?? "",
      day_of_month: merged.day_of_month,
      active: !!merged.active,
    };
  };

  const add = async (e: FormEvent) => {
    e.preventDefault();
    const parsed = recurringSchema.safeParse({ transaction_type: type, name, amount, category, day_of_month: day });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    try {
      await api.post("/recurring", parsed.data);
      setName("");
      setAmount("");
      await load();
      notifyTransactionsChanged();
      notifications.show({ message: "Recurring transaction added.", color: "green" });
    } catch {
      notifications.show({ message: "Couldn't add the recurring transaction.", color: "red" });
    }
  };

  const toggle = async (rule: RecurringRule) => {
    await api.put(`/recurring/${rule.recurring_uuid}`, toBody(rule, { active: !rule.active }));
    await load();
    notifyTransactionsChanged();
  };

  const remove = (rule: RecurringRule) =>
    modals.openConfirmModal({
      title: "Delete recurring transaction",
      centered: true,
      children: <Text size="sm">Stop repeating “{rule.name}”? Transactions it already added are kept.</Text>,
      labels: { confirm: "Delete", cancel: "Cancel" },
      confirmProps: { color: "red" },
      onConfirm: async () => {
        await api.delete(`/recurring/${rule.recurring_uuid}`);
        await load();
        notifyTransactionsChanged(); // Home's list of bills to come
      },
    });

  return (
    <Section
      title="Recurring transactions"
      description="Bills, subscriptions and salary added automatically every month on the chosen day (the last day of shorter months). Paused rules skip months while paused."
    >
      {/* remounts (re-reading the rules) when one is added or deleted here */}
      <RecurringSuggestions key={rules.length} withCard={false} onAdded={() => load().catch(() => {})} />
      {rules.length > 0 && isMobile && (
        <Stack gap={0} mb="md">
          {rules.map((r, i) => {
            const c = findCategory(categories, r.category);
            return (
              <div key={r.recurring_uuid}>
                {i > 0 && <Divider />}
                <Group justify="space-between" wrap="nowrap" py="sm" gap="sm">
                  <div style={{ minWidth: 0 }}>
                    <Text fw={600} truncate>
                      {r.name}
                    </Text>
                    <Text size="xs" c="dimmed">
                      {/* on this line so a long name can't push it out of sight */}
                      <Text span inherit fw={600} c={r.transaction_type === "income" ? "teal" : "var(--mantine-color-text)"}>
                        {r.transaction_type === "income" ? "+" : ""}
                        {formatMoney(Number(r.amount))}
                      </Text>{" "}
                      · {c.label} · day {r.day_of_month}
                    </Text>
                  </div>
                  <Group gap={4} wrap="nowrap">
                    <Switch checked={!!r.active} onChange={() => toggle(r)} aria-label={`${r.name} active`} />
                    <ActionIcon variant="subtle" color="gray" size={44} onClick={() => setEditing(r)} aria-label={`Edit ${r.name}`}>
                      <IconPencil size={18} />
                    </ActionIcon>
                    <ActionIcon variant="subtle" color="red" size={44} onClick={() => remove(r)} aria-label={`Delete ${r.name}`}>
                      <IconTrash size={18} />
                    </ActionIcon>
                  </Group>
                </Group>
              </div>
            );
          })}
        </Stack>
      )}
      {rules.length > 0 && !isMobile && (
        <Table.ScrollContainer minWidth={520} mb="md">
          <Table verticalSpacing="xs">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Name</Table.Th>
                <Table.Th>Category</Table.Th>
                <Table.Th ta="right">Amount</Table.Th>
                <Table.Th>Day</Table.Th>
                <Table.Th>Active</Table.Th>
                <Table.Th />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {rules.map((r) => {
                const c = findCategory(categories, r.category);
                return (
                  <Table.Tr key={r.recurring_uuid}>
                    <Table.Td>{r.name}</Table.Td>
                    <Table.Td>
                      <Badge variant="light" color={c.color}>
                        {c.label}
                      </Badge>
                    </Table.Td>
                    <Table.Td ta="right" c={r.transaction_type === "income" ? "teal" : undefined}>
                      {r.transaction_type === "income" ? "+" : ""}
                      {formatMoney(Number(r.amount))}
                    </Table.Td>
                    <Table.Td>{r.day_of_month}</Table.Td>
                    <Table.Td>
                      <Switch checked={!!r.active} onChange={() => toggle(r)} aria-label={`${r.name} active`} />
                    </Table.Td>
                    <Table.Td>
                      <Group gap={4} wrap="nowrap" justify="flex-end">
                        <ActionIcon variant="subtle" color="gray" onClick={() => setEditing(r)} aria-label={`Edit ${r.name}`}>
                          <IconPencil size={16} />
                        </ActionIcon>
                        <ActionIcon variant="subtle" color="red" onClick={() => remove(r)} aria-label={`Delete ${r.name}`}>
                          <IconTrash size={16} />
                        </ActionIcon>
                      </Group>
                    </Table.Td>
                  </Table.Tr>
                );
              })}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      )}

      <RecurringRuleModal rule={editing} onClose={() => setEditing(null)} onSaved={() => load().catch(() => {})} />

      <form onSubmit={add} noValidate>
        <Group align="flex-start" gap="sm">
          <Select
            label="Type"
            data={[
              { value: "expense", label: "Expense" },
              { value: "income", label: "Income" },
            ]}
            value={type}
            onChange={(v) => {
              const next = (v as TransactionType) || "expense";
              setType(next);
              setCategory(next === "income" ? "income" : "other");
            }}
            allowDeselect={false}
            style={{ flex: "1 1 100px" }}
            maw={{ sm: 120 }}
          />
          <TextInput
            label="Name"
            placeholder={type === "income" ? "e.g. Salary" : "e.g. Rent"}
            value={name}
            onChange={(e) => setName(e.currentTarget.value)}
            error={errors.name}
            style={{ flex: "1 1 160px" }}
            maw={{ sm: 200 }}
          />
          <NumberInput
            label="Amount"
            prefix={currencySymbol}
            thousandSeparator=","
            decimalScale={2}
            allowNegative={false}
            value={amount}
            onChange={setAmount}
            error={errors.amount}
            style={{ flex: "1 1 120px" }}
            maw={{ sm: 140 }}
          />
          <Select
            label="Category"
            data={categories.map(({ value, label }) => ({ value, label }))}
            value={category}
            onChange={(v) => setCategory(v || "other")}
            allowDeselect={false}
            style={{ flex: "1 1 140px" }}
            maw={{ sm: 170 }}
          />
          <NumberInput
            label="Day of month"
            min={1}
            max={31}
            value={day}
            onChange={setDay}
            error={errors.day_of_month}
            style={{ flex: "1 1 90px" }}
            maw={{ sm: 120 }}
          />
          <Button type="submit" {...ADD_BUTTON} leftSection={<IconPlus size={16} />}>
            Add
          </Button>
        </Group>
      </form>
    </Section>
  );
};

const PREVIEW: Record<Appearance, { bg: string; card: string; accent: string; text: string }> = {
  light: { bg: "#f3f5f2", card: "#ffffff", accent: "#12795b", text: "#17201c" },
  dark: { bg: "#15201b", card: "#1d2924", accent: "#46ae85", text: "#e4ece7" },
  a: { bg: "#fff8db", card: "#fffdf5", accent: "#f06595", text: "#4a3426" },
};

const AppearanceSection = () => {
  const { appearance, setAppearance } = useAppearance();
  return (
    <Section title="Appearance" description="Saved on this device. You can also switch from the top-right of the screen.">
      <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="md">
        {APPEARANCES.map((a) => {
          const p = PREVIEW[a.value];
          const active = appearance === a.value;
          return (
            <UnstyledButton
              key={a.value}
              onClick={() => setAppearance(a.value)}
              aria-pressed={active}
              aria-label={`${a.label} appearance`}
              style={{
                borderRadius: 12,
                border: `2px solid ${active ? "var(--mantine-primary-color-filled)" : "var(--mantine-color-default-border)"}`,
                overflow: "hidden",
              }}
            >
              <div style={{ background: p.bg, padding: 12, height: 86 }}>
                <div style={{ background: p.card, borderRadius: 8, padding: 8, boxShadow: "0 1px 3px rgba(0,0,0,.08)" }}>
                  <div style={{ width: "55%", height: 6, borderRadius: 3, background: p.text, opacity: 0.6 }} />
                  <div style={{ width: "35%", height: 10, borderRadius: 4, background: p.accent, marginTop: 8 }} />
                  {a.value === "a" && <div style={{ width: "70%", height: 4, borderRadius: 2, background: "#ffe066", marginTop: 6 }} />}
                </div>
              </div>
              <Group justify="space-between" px="sm" py={8}>
                <div>
                  <Text size="sm" fw={600}>
                    {a.label}
                  </Text>
                  <Text size="xs" c="dimmed">
                    {a.description}
                  </Text>
                </div>
                {active && <IconCheck size={18} color="var(--mantine-primary-color-filled)" />}
              </Group>
            </UnstyledButton>
          );
        })}
      </SimpleGrid>
    </Section>
  );
};

const BudgetsSection = () => {
  const { categories, categoryBudgets, preferences, currencySymbol } = useCurrentUser();
  const save = useSaveAccount();
  const spendingCategories = categories.filter((c) => c.value !== "income");
  const [values, setValues] = useState<Record<string, number | string>>(() =>
    Object.fromEntries(spendingCategories.map((c) => [c.value, categoryBudgets[c.value] ?? ""]))
  );
  const [saving, setSaving] = useState(false);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const next = Object.fromEntries(
      Object.entries(values)
        .filter(([, v]) => v !== "" && Number(v) > 0)
        .map(([k, v]) => [k, Number(v)])
    );
    setSaving(true);
    const ok = await save({ preferences: { budgets: { ...preferences.budgets, categories: next } } });
    setSaving(false);
    if (ok) notifications.show({ message: "Category budgets saved.", color: "green" });
  };

  return (
    <Section title="Category budgets" description="Optional monthly limits per category, shown on the dashboard. Leave blank for no limit.">
      <form onSubmit={onSubmit}>
        <SimpleGrid cols={{ base: 2, sm: 3, md: 4 }} spacing="sm" mb="md">
          {spendingCategories.map((c) => (
            <NumberInput
              key={c.value}
              label={c.label}
              placeholder="No limit"
              prefix={currencySymbol}
              thousandSeparator=","
              decimalScale={2}
              allowNegative={false}
              value={values[c.value] ?? ""}
              onChange={(v) => setValues((prev) => ({ ...prev, [c.value]: v }))}
            />
          ))}
        </SimpleGrid>
        <Button type="submit" loading={saving}>
          Save budgets
        </Button>
      </form>
    </Section>
  );
};

// Names left out of every total: transfers between your own accounts, money paid for
// someone else and paid back... The transactions stay in the lists, marked as ignored.
const IgnoreSection = () => {
  const { ignoreRules } = useCurrentUser();
  const save = useSaveAccount();
  const [pattern, setPattern] = useState("");
  const [error, setError] = useState<string | null>(null);

  const add = async (e: FormEvent) => {
    e.preventDefault();
    const clean = pattern.trim().toLowerCase();
    if (clean.length < 2) return;
    if (ignoreRules.some((r) => r.pattern === clean)) {
      setError("That's already ignored.");
      return;
    }
    if (await save({ preferences: { ignore: [...ignoreRules, { pattern: clean }] } })) setPattern("");
  };

  return (
    <Section
      title="Ignored transactions"
      description="Transactions whose name contains one of these are left out of spending, income, budgets and reports every month: transfers between your own accounts, money you pay for others and get back. They still show in your lists, crossed out."
    >
      {ignoreRules.length > 0 && (
        <Group gap="xs" mb="md">
          {ignoreRules.map((r) => (
            <Badge
              key={r.pattern}
              variant="light"
              color="gray"
              size="lg"
              tt="none"
              rightSection={
                <ActionIcon
                  size="sm"
                  variant="transparent"
                  color="gray"
                  aria-label={`Stop ignoring ${r.pattern}`}
                  onClick={() => save({ preferences: { ignore: ignoreRules.filter((x) => x.pattern !== r.pattern) } })}
                >
                  <IconTrash size={14} />
                </ActionIcon>
              }
            >
              <Text span ff="monospace" size="sm">
                {r.pattern}
              </Text>
            </Badge>
          ))}
        </Group>
      )}
      <form onSubmit={add}>
        <Group align="flex-start" gap="sm">
          <TextInput
            label="Ignore names containing"
            placeholder="e.g. transfer to savings"
            value={pattern}
            onChange={(e) => {
              setPattern(e.currentTarget.value);
              setError(null);
            }}
            error={error}
            style={{ flex: "1 1 200px" }}
            maw={{ sm: 320 }}
          />
          <Button
            type="submit"
            {...ADD_BUTTON}
            leftSection={<IconPlus size={16} />}
            disabled={pattern.trim().length < 2 || ignoreRules.length >= MAX_IGNORE_RULES}
          >
            Ignore
          </Button>
        </Group>
      </form>
    </Section>
  );
};

const RulesSection = () => {
  const { categories, rules } = useCurrentUser();
  const save = useSaveAccount();
  const [pattern, setPattern] = useState("");
  const [category, setCategory] = useState(categories[0]?.value ?? "other");

  const add = async (e: FormEvent) => {
    e.preventDefault();
    const clean = pattern.trim().toLowerCase();
    if (clean.length < 2) return;
    // newest first, so it wins over older rules that also match
    if (await save({ preferences: { rules: [{ pattern: clean, category }, ...rules.filter((r) => r.pattern !== clean)] } })) {
      setPattern("");
    }
  };

  return (
    <Section
      title="Categorization rules"
      description="When a transaction's name contains the text, it gets that category automatically, when adding or importing. The first matching rule wins. You'll also be offered a rule when you change a transaction's category."
    >
      {rules.length > 0 && (
        <Table verticalSpacing="xs" mb="md">
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Name contains</Table.Th>
              <Table.Th>Category</Table.Th>
              <Table.Th />
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {rules.map((r) => {
              const c = findCategory(categories, r.category);
              return (
                <Table.Tr key={r.pattern}>
                  <Table.Td>
                    <Text ff="monospace" size="sm">
                      {r.pattern}
                    </Text>
                  </Table.Td>
                  <Table.Td>
                    <Badge variant="light" color={c.color}>
                      {c.label}
                    </Badge>
                  </Table.Td>
                  <Table.Td ta="right">
                    <ActionIcon
                      variant="subtle"
                      color="red"
                      aria-label={`Delete rule ${r.pattern}`}
                      onClick={() => save({ preferences: { rules: rules.filter((x) => x.pattern !== r.pattern) } })}
                    >
                      <IconTrash size={16} />
                    </ActionIcon>
                  </Table.Td>
                </Table.Tr>
              );
            })}
          </Table.Tbody>
        </Table>
      )}
      <form onSubmit={add}>
        <Group align="flex-start" gap="sm">
          <TextInput
            label="Name contains"
            placeholder="e.g. grab"
            value={pattern}
            onChange={(e) => setPattern(e.currentTarget.value)}
            style={{ flex: "1 1 150px" }}
            maw={{ sm: 240 }}
          />
          <Select
            label="Category"
            data={categories.map(({ value, label }) => ({ value, label }))}
            value={category}
            onChange={(v) => setCategory(v || "other")}
            allowDeselect={false}
            style={{ flex: "1 1 130px" }}
            maw={{ sm: 180 }}
          />
          <Button type="submit" {...ADD_BUTTON} leftSection={<IconPlus size={16} />} disabled={pattern.trim().length < 2 || rules.length >= MAX_RULES}>
            Add rule
          </Button>
        </Group>
      </form>
    </Section>
  );
};

const DataSection = () => {
  const { user, sqid } = useCurrentUser();
  const { logout } = useAuth0();
  const [exporting, setExporting] = useState(false);
  const [confirmText, setConfirmText] = useState("");

  const exportAll = async () => {
    setExporting(true);
    try {
      const [account, transactions, recurring] = await Promise.all([
        api.get("/user"),
        api.get<TransactionRow[]>(`/transaction/user/${sqid}`),
        api.get<RecurringRule[]>("/recurring"),
      ]);
      const data = {
        exported_at: new Date().toISOString(),
        account: account.data,
        transactions: transactions.data,
        recurring_transactions: recurring.data,
      };
      downloadFile(`extract-data-${dayjs().format("YYYY-MM-DD")}.json`, JSON.stringify(data, null, 2), "application/json");
    } catch {
      notifications.show({ message: "Couldn't export your data. Try again later.", color: "red" });
    } finally {
      setExporting(false);
    }
  };

  const deleteAccount = () =>
    modals.openConfirmModal({
      title: "Delete your account",
      centered: true,
      children: (
        <Text size="sm">
          This permanently deletes your account, all transactions and recurring rules. Download your data first if you
          want a copy.
        </Text>
      ),
      labels: { confirm: "Delete everything", cancel: "Cancel" },
      confirmProps: { color: "red" },
      onConfirm: async () => {
        try {
          await api.delete(`/user/${sqid}`);
          notifications.show({ message: "Your account was deleted.", color: "green" });
          logout({ logoutParams: { returnTo: window.location.origin } });
        } catch {
          notifications.show({ message: "Couldn't delete your account. Try again later.", color: "red" });
        }
      },
    });

  return (
    <Section title="Your data" description="Download everything you've stored, or delete your account.">
      <Stack gap="md" maw={480}>
        <Group>
          <Button variant="default" leftSection={<IconDownload size={16} />} onClick={exportAll} loading={exporting}>
            Download all data (JSON)
          </Button>
        </Group>
        <Alert color="red" variant="light" title="Delete account">
          <Stack gap="xs">
            <Text size="sm">Type your email to confirm.</Text>
            <Group align="flex-end" gap="sm">
              <TextInput
                aria-label="Confirm email"
                placeholder={user?.email}
                value={confirmText}
                onChange={(e) => setConfirmText(e.currentTarget.value)}
                w={{ base: "100%", xs: 260 }}
              />
              <Button color="red" disabled={confirmText.trim().toLowerCase() !== user?.email?.toLowerCase()} onClick={deleteAccount}>
                Delete account
              </Button>
            </Group>
          </Stack>
        </Alert>
      </Stack>
    </Section>
  );
};

// The version this page was built from, and the one the server is running. They differ
// for a moment after a deploy, until the page is refreshed.
const AboutSection = () => {
  const [server, setServer] = useState<{ version: string } | null>(null);
  useEffect(() => {
    api
      .get<{ version: string }>("/version")
      .then((res) => setServer(res.data))
      .catch(() => setServer(null));
  }, []);
  const outdated = server && server.version !== APP_VERSION;

  return (
    <Section
      title="About"
      description="Which version you're using. After a deploy, the version and update time change here."
    >
      <Stack gap={6}>
        <Group gap="xs">
          <Text size="sm" w={110} c="dimmed">
            Version
          </Text>
          <Code data-testid="app-version">{shortVersion(APP_VERSION)}</Code>
        </Group>
        <Group gap="xs">
          <Text size="sm" w={110} c="dimmed">
            Last updated
          </Text>
          <Text size="sm" data-testid="app-built-at">
            {formatBuiltAt(APP_BUILT_AT) ?? "Running from source"}
          </Text>
        </Group>
        {outdated && (
          <Alert color="blue" variant="light" mt="xs">
            A newer version ({shortVersion(server.version)}) is live.{" "}
            <UnstyledButton onClick={() => window.location.reload()} fz="sm" fw={600} td="underline">
              Refresh to update
            </UnstyledButton>
          </Alert>
        )}
      </Stack>
    </Section>
  );
};

// Account-wide default for the eye button in the header.
const PrivacySection = () => {
  const { preferences, setHideAmounts } = useCurrentUser();
  const save = useSaveAccount();
  const hideByDefault = !!preferences.privacy?.hide_amounts;
  return (
    <Section title="Privacy" description="Useful if people can see your screen. The eye button at the top shows or hides amounts at any time.">
      <Switch
        label="Hide amounts by default"
        description="Balances, totals, budgets and chart values start hidden on every device you sign in to."
        checked={hideByDefault}
        onChange={async (e) => {
          const hide = e.currentTarget.checked;
          if (await save({ preferences: { privacy: { hide_amounts: hide } } })) {
            setHideAmounts(hide); // apply it now as well
            notifications.show({ message: hide ? "Amounts will start hidden." : "Amounts will start shown.", color: "green" });
          }
        }}
      />
    </Section>
  );
};

// Saved on this device only: whether to stay logged in after the browser closes.
const LoginSection = () => {
  const [remember, setRememberState] = useState(getRemember);
  return (
    <Section title="Login" description="Saved on this device.">
      <Switch
        label="Remember me on this device"
        description={
          remember
            ? "You stay logged in after closing the browser."
            : "You'll be logged out the next time the browser starts. Good for shared computers."
        }
        checked={remember}
        onChange={(e) => {
          setRemember(e.currentTarget.checked);
          setRememberState(e.currentTarget.checked);
        }}
      />
    </Section>
  );
};

const TABS = [
  { value: "account", label: "Account", Icon: IconUser, content: () => (<><AccountSection /><LoginSection /><PrivacySection /></>) },
  { value: "appearance", label: "Appearance", Icon: IconPalette, content: () => <AppearanceSection /> },
  { value: "budgets", label: "Budgets", Icon: IconTarget, content: () => <BudgetsSection /> },
  { value: "categories", label: "Categories", Icon: IconTags, content: () => (<><CategoriesSection /><RulesSection /><IgnoreSection /></>) },
  { value: "recurring", label: "Recurring", Icon: IconRepeat, content: () => <RecurringSection /> },
  { value: "data", label: "Data & about", Icon: IconDatabase, content: () => (<><DataSection /><AboutSection /></>) },
] as const;

// Settings in categories: a list on the left on wider screens, scrollable tabs on phones.
// The open category is in the URL (?tab=recurring) so links and refreshes keep it.
const Settings = () => {
  const isMobile = useIsMobile();
  const [params, setParams] = useSearchParams();
  const tab = TABS.find((t) => t.value === params.get("tab"))?.value ?? "account";

  return (
    <Stack p={{ base: "sm", sm: "md", lg: "lg" }} gap="md" maw={1100}>
      <Title order={2}>Settings</Title>
      <Tabs
        value={tab}
        onChange={(v) => v && setParams({ tab: v }, { replace: true })}
        orientation={isMobile ? "horizontal" : "vertical"}
        variant="pills"
        keepMounted={false}
        classNames={{ list: "settings-tabs" }}
      >
        <Tabs.List mb={isMobile ? "md" : 0} mr={isMobile ? 0 : "lg"}>
          {TABS.map(({ value, label, Icon }) => (
            <Tabs.Tab key={value} value={value} leftSection={<Icon size={16} />}>
              {label}
            </Tabs.Tab>
          ))}
        </Tabs.List>
        {TABS.map(({ value, content: Content }) => (
          <Tabs.Panel key={value} value={value} style={{ minWidth: 0 }}>
            <Stack gap="md">
              <Content />
            </Stack>
          </Tabs.Panel>
        ))}
      </Tabs>
    </Stack>
  );
};

export default Settings;

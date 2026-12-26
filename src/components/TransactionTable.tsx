import { useMemo, useState } from "react";
import { Anchor, Badge, Box, Button, Card, Checkbox, CloseButton, ColorSwatch, Divider, Group, NativeSelect, Stack, Table, Text, ThemeIcon, Tooltip, UnstyledButton, useMantineTheme } from "@mantine/core";
import { IconAlertTriangle, IconChevronDown, IconChevronUp, IconCopy, IconEyeOff, IconReceipt, IconRepeat, IconSelector, IconTrash } from "@tabler/icons-react";
import { Link, useNavigate } from "react-router";
import { findCategory, formatDate, formatWhen } from "../lib/transactions";
import type { Transaction } from "../lib/types";
import { useCurrentUser } from "../context/UserContext";
import { useUnusual } from "../context/UnusualContext";
import { useTransactionEntry } from "../context/TransactionEntry";
import { notifications } from "@mantine/notifications";
import api from "../lib/api";
import SwipeRow from "./SwipeRow";

// set once the swipe tip has been seen (or a row swiped)
const HINT_KEY = "extract.swipeHint";
import { useAppearance } from "../theme/Appearance";
import { useIsMobile } from "../hooks/useIsMobile";
import { HoneyPot } from "./Pooh";
import { useFromHere } from "../hooks/useMonthTransactions";

type SortKey = "name" | "category" | "amount" | "date";

interface Props {
  transactions: Transaction[];
  emptyText: string;
  // pass both to show checkboxes for bulk actions
  selected?: Set<string>;
  onSelectedChange?: (selected: Set<string>) => void;
  // show at most this many, after sorting
  limit?: number;
  // for lists covering more than one month: phones show the year instead of the time
  withYear?: boolean;
}

// an expense much bigger than usual; the reason shows on hover and on the transaction's page
const UnusualBadge = ({ reason }: { reason: string }) => (
  <Tooltip label={reason} withArrow multiline maw={260} events={{ hover: true, focus: true, touch: false }}>
    <Badge
      color="orange"
      variant="light"
      size="sm"
      leftSection={<IconAlertTriangle size={12} />}
      style={{ flexShrink: 0 }}
      aria-label={`Unusual: ${reason}`}
    >
      Unusual
    </Badge>
  </Tooltip>
);

const SortHeader = ({
  label,
  sortKey,
  sort,
  onSort,
  align,
}: {
  label: string;
  sortKey: SortKey;
  sort: { key: SortKey; desc: boolean };
  onSort: (key: SortKey) => void;
  align?: "right";
}) => {
  const active = sort.key === sortKey;
  const Icon = active ? (sort.desc ? IconChevronDown : IconChevronUp) : IconSelector;
  return (
    <Table.Th
      ta={align}
      aria-sort={active ? (sort.desc ? "descending" : "ascending") : "none"}
    >
      <UnstyledButton onClick={() => onSort(sortKey)} fw={700} fz="sm">
        <Group gap={4} justify={align === "right" ? "flex-end" : "flex-start"} wrap="nowrap">
          {label}
          <Icon size={14} />
        </Group>
      </UnstyledButton>
    </Table.Th>
  );
};

const TransactionTable = ({ transactions, emptyText, selected, onSelectedChange, limit, withYear = false }: Props) => {
  const selectable = !!selected && !!onSelectedChange;
  const navigate = useNavigate();
  const fromHere = useFromHere();
  const { sqid, categories, formatMoney } = useCurrentUser();
  const { unusualReason } = useUnusual();
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: "date", desc: true });
  const { appearance } = useAppearance();
  const isMobile = useIsMobile();
  const theme = useMantineTheme();

  const onSort = (key: SortKey) =>
    setSort((s) => ({ key, desc: s.key === key ? !s.desc : key === "date" || key === "amount" }));

  // phones: swipe a row to delete it (with undo) or add it again
  const { openAdd } = useTransactionEntry();
  const { notifyTransactionsChanged } = useCurrentUser();
  const [removed, setRemoved] = useState<Set<string>>(() => new Set());
  const [showHint, setShowHint] = useState(() => !localStorage.getItem(HINT_KEY));
  const hideHint = () => {
    localStorage.setItem(HINT_KEY, "1");
    setShowHint(false);
  };
  const unhide = (uuid: string) =>
    setRemoved((prev) => {
      const next = new Set(prev);
      next.delete(uuid);
      return next;
    });
  const remove = async (t: Transaction) => {
    setRemoved((prev) => new Set(prev).add(t.uuid));
    try {
      await api.delete(`/transaction/${t.uuid}`);
      notifyTransactionsChanged();
    } catch {
      unhide(t.uuid);
      notifications.show({ color: "red", message: `Couldn't delete ${t.name}. Try again.` });
      return;
    }
    const id = notifications.show({
      color: "gray",
      autoClose: 6000,
      message: (
        <Group justify="space-between" wrap="nowrap" gap="sm">
          <Text size="sm">Deleted {t.name}</Text>
          <Button
            size="compact-xs"
            variant="light"
            onClick={async () => {
              notifications.hide(id);
              try {
                // puts it back as it was (as a new entry)
                await api.post("/transaction", {
                  sqid,
                  transaction_type: t.type,
                  transaction_name: t.name,
                  transaction_amount: t.amount,
                  transaction_details: { category: t.category, transaction_note: t.note, ...(t.dateOnly ? { date_only: true } : {}) },
                  transaction_date: t.createdAt,
                });
                notifyTransactionsChanged();
              } catch {
                notifications.show({ color: "red", message: "Couldn't bring it back." });
              }
            }}
          >
            Undo
          </Button>
        </Group>
      ),
    });
  };

  const sorted = useMemo(() => {
    const value = (t: Transaction) =>
      sort.key === "amount"
        ? t.amount
        : sort.key === "date"
          ? t.createdAt
          : sort.key === "category"
            ? findCategory(categories, t.category).label.toLowerCase()
            : t.name.toLowerCase();
    const list = transactions.filter((t) => !removed.has(t.uuid)).sort((a, b) => {
      const [x, y] = [value(a), value(b)];
      const cmp = x < y ? -1 : x > y ? 1 : 0;
      return sort.desc ? -cmp : cmp;
    });
    return limit ? list.slice(0, limit) : list;
  }, [transactions, sort, categories, removed, limit]);

  if (!transactions.length) {
    return (
      <Card padding="xl">
        <Stack align="center" gap="xs" py="lg">
          {appearance === "a" ? (
            <HoneyPot size={64} fill={0} title="An empty honey pot" />
          ) : (
            <ThemeIcon size={52} radius="xl" variant="light">
              <IconReceipt size={28} />
            </ThemeIcon>
          )}
          <Text c="dimmed" ta="center">
            {emptyText}
          </Text>
        </Stack>
      </Card>
    );
  }

  const headerProps = { sort, onSort };
  const allSelected = selectable && sorted.every((t) => selected!.has(t.uuid));
  const someSelected = selectable && sorted.some((t) => selected!.has(t.uuid));
  const toggle = (uuid: string) => {
    const next = new Set(selected);
    if (next.has(uuid)) next.delete(uuid);
    else next.add(uuid);
    onSelectedChange!(next);
  };

  // phones: a tappable list instead of a table that would scroll sideways
  if (isMobile) {
    const swatch = (color: string) => {
      const [name, shade] = color.split(".");
      return theme.colors[name]?.[Number(shade ?? 6)] ?? theme.colors.gray[6];
    };
    const SORTS = [
      { value: "date-desc", label: "Newest first" },
      { value: "date-asc", label: "Oldest first" },
      { value: "amount-desc", label: "Largest first" },
      { value: "name-asc", label: "Name A–Z" },
    ];
    return (
      <Card padding={0} shadow="xs">
        <Group justify="space-between" px="md" py="xs" wrap="nowrap">
          {selectable ? (
            <Checkbox
              label="Select all"
              checked={allSelected}
              indeterminate={someSelected && !allSelected}
              onChange={() => onSelectedChange!(allSelected ? new Set() : new Set(sorted.map((t) => t.uuid)))}
            />
          ) : (
            <Text size="sm" c="dimmed">
              {transactions.length} transaction{transactions.length === 1 ? "" : "s"}
            </Text>
          )}
          <NativeSelect
            aria-label="Sort"
            size="xs"
            variant="unstyled"
            data={SORTS}
            value={`${sort.key}-${sort.desc ? "desc" : "asc"}`}
            onChange={(e) => {
              const [key, dir] = e.currentTarget.value.split("-");
              setSort({ key: key as SortKey, desc: dir === "desc" });
            }}
          />
        </Group>
        <Divider />
        {showHint && (
          <>
            <Group justify="space-between" wrap="nowrap" px="md" py={6} gap="xs" bg="var(--mantine-primary-color-light)">
              <Text size="xs">Tip: swipe a transaction left to delete it, or right to add it again.</Text>
              <CloseButton size="sm" aria-label="Hide tip" onClick={hideHint} />
            </Group>
            <Divider />
          </>
        )}
        {sorted.map((t, i) => {
          const to = `/transactions/${sqid}/${t.uuid}`;
          const category = findCategory(categories, t.category);
          const isSelected = selectable && selected!.has(t.uuid);
          const unusual = unusualReason(t);
          return (
            <Box key={t.uuid} style={{ background: "inherit" }}>
              {i > 0 && <Divider />}
              <SwipeRow
                // paused while picking rows for a bulk action
                disabled={selectable && selected!.size > 0}
                onSwiped={hideHint}
                right={{
                  label: "Add again",
                  icon: <IconCopy size={18} />,
                  color: "teal",
                  onAction: () =>
                    openAdd({ type: t.type, name: t.name, amount: t.amount, category: t.category, note: t.note }),
                }}
                left={{ label: "Delete", icon: <IconTrash size={18} />, color: "red", removes: true, onAction: () => remove(t) }}
              >
              <Group gap={0} wrap="nowrap" pl={selectable ? "md" : 0} bg={isSelected ? "var(--mantine-primary-color-light)" : undefined}>
                {selectable && (
                  <Checkbox aria-label={`Select ${t.name}`} checked={isSelected} onChange={() => toggle(t.uuid)} />
                )}
                <UnstyledButton
                  component={Link}
                  to={to}
                  state={fromHere}
                  data-testid="transaction-item"
                  px="md"
                  py={6}
                  mih={52}
                  style={{ flex: 1, minWidth: 0, display: "flex", alignItems: "center", gap: 12 }}
                >
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <Group gap={6} wrap="nowrap">
                      <Text fw={600} truncate>
                        {t.name}
                      </Text>
                      {t.recurring && <IconRepeat size={14} aria-label="Recurring" style={{ flexShrink: 0 }} />}
                      {t.ignored && <IconEyeOff size={14} aria-label="Ignored in totals" style={{ flexShrink: 0 }} />}
                      {unusual && <UnusualBadge reason={unusual} />}
                    </Group>
                    <Group gap={6} wrap="nowrap">
                      <ColorSwatch color={swatch(category.color)} size={8} withShadow={false} />
                      <Text size="xs" c="dimmed" truncate>
                        {category.label} · {withYear ? formatDate(t.createdAt) : formatWhen(t, false)}
                      </Text>
                    </Group>
                  </div>
                  <Text
                    fw={700}
                    c={t.ignored ? "dimmed" : unusual ? "orange" : t.type === "income" ? "teal" : undefined}
                    td={t.ignored ? "line-through" : undefined}
                    className="tabular"
                    style={{ flexShrink: 0 }}
                  >
                    {t.type === "income" ? "+" : ""}
                    {formatMoney(t.amount)}
                  </Text>
                </UnstyledButton>
              </Group>
              </SwipeRow>
            </Box>
          );
        })}
      </Card>
    );
  }

  return (
    <Card padding={0} shadow="xs">
    <Table.ScrollContainer minWidth={560}>
      <Table highlightOnHover verticalSpacing="sm" horizontalSpacing="md">
        <Table.Thead>
          <Table.Tr>
            {selectable && (
              <Table.Th w={40}>
                <Checkbox
                  aria-label="Select all"
                  checked={allSelected}
                  indeterminate={someSelected && !allSelected}
                  onChange={() => onSelectedChange!(allSelected ? new Set() : new Set(sorted.map((t) => t.uuid)))}
                />
              </Table.Th>
            )}
            <SortHeader label="Name" sortKey="name" {...headerProps} />
            <SortHeader label="Category" sortKey="category" {...headerProps} />
            <SortHeader label="Amount" sortKey="amount" align="right" {...headerProps} />
            <SortHeader label="Date" sortKey="date" {...headerProps} />
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {sorted.map((t) => {
            const to = `/transactions/${sqid}/${t.uuid}`;
            const category = findCategory(categories, t.category);
            const unusual = unusualReason(t);
            return (
              // the row is clickable with a mouse; the name link makes it reachable by keyboard
              <Table.Tr
                key={t.uuid}
                style={{ cursor: "pointer" }}
                onClick={() => navigate(to, { state: fromHere })}
                bg={selectable && selected!.has(t.uuid) ? "var(--mantine-primary-color-light)" : undefined}
              >
                {selectable && (
                  <Table.Td onClick={(e) => e.stopPropagation()}>
                    <Checkbox aria-label={`Select ${t.name}`} checked={selected!.has(t.uuid)} onChange={() => toggle(t.uuid)} />
                  </Table.Td>
                )}
                <Table.Td>
                  <Group gap={6} wrap="nowrap">
                    <Anchor component={Link} to={to} state={fromHere} c="inherit" fz="sm" onClick={(e) => e.stopPropagation()}>
                      {t.name}
                    </Anchor>
                    {t.recurring && (
                      <Tooltip label="Recurring">
                        <IconRepeat size={14} aria-label="Recurring" />
                      </Tooltip>
                    )}
                    {t.ignored && (
                      <Tooltip label="Ignored: left out of totals (Settings → Categories)">
                        <IconEyeOff size={14} aria-label="Ignored in totals" />
                      </Tooltip>
                    )}
                    {unusual && <UnusualBadge reason={unusual} />}
                  </Group>
                </Table.Td>
                <Table.Td>
                  <Badge variant="light" color={category.color}>
                    {category.label}
                  </Badge>
                </Table.Td>
                <Table.Td
                  ta="right"
                  c={t.ignored ? "dimmed" : unusual ? "orange" : t.type === "income" ? "teal" : undefined}
                  fw={unusual ? 700 : undefined}
                  td={t.ignored ? "line-through" : undefined}
                  style={{ fontVariantNumeric: "tabular-nums" }}
                >
                  {t.type === "income" ? "+" : ""}
                  {formatMoney(t.amount)}
                </Table.Td>
                <Table.Td>{formatWhen(t)}</Table.Td>
              </Table.Tr>
            );
          })}
        </Table.Tbody>
      </Table>
    </Table.ScrollContainer>
    </Card>
  );
};

export default TransactionTable;

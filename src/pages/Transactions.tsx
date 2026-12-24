import { useMemo, useState } from "react";
import {
  ActionIcon,
  Button,
  Card,
  Center,
  Group,
  Loader,
  Menu,
  MultiSelect,
  Paper,
  SegmentedControl,
  Select,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
  Title,
} from "@mantine/core";
import { BarChart } from "@mantine/charts";
import { useDisclosure } from "@mantine/hooks";
import { useSearchParams } from "react-router";
import { modals } from "@mantine/modals";
import { notifications } from "@mantine/notifications";
import {
  IconBulb,
  IconCalendarStats,
  IconDots,
  IconDownload,
  IconReceipt2,
  IconSearch,
  IconTrash,
  IconUpload,
} from "@tabler/icons-react";
import api from "../lib/api";
import dayjs from "dayjs";
import StatementImportModal from "../components/StatementImportModal";
import MonthHeader from "../components/MonthHeader";
import QuickAddBar from "../components/QuickAddBar";
import StatCard from "../components/StatCard";
import TransactionTable from "../components/TransactionTable";
import { useCurrentUser } from "../context/UserContext";
import { useIsMobile } from "../hooks/useIsMobile";
import { useMonthTransactions, useRangeTransactions, useSelectedMonth } from "../hooks/useMonthTransactions";
import { slideClass } from "../hooks/usePageSwipe";
import { downloadFile, transactionsToCsv } from "../lib/csv";
import { breakable, compactMoney, expensesOf, findCategory, incomeOf, sumAmounts } from "../lib/transactions";

// "Search all months": everything, showing the first MAX_ROWS matches
const ALL_START = dayjs("2000-01-01");
const ALL_END = dayjs("2100-01-01");
const MAX_ROWS = 200;

const Transactions = () => {
  const { categories, currency, formatMoney, hideAmounts, notifyTransactionsChanged } = useCurrentUser();
  const { month, setMonth, direction, swipe } = useSelectedMonth();
  const isMobile = useIsMobile();
  const { transactions, loading, error } = useMonthTransactions(month);
  const [search, setSearch] = useState("");
  // the category filter is in the URL, so Home can link to it and Back keeps it
  const [params, setParams] = useSearchParams();
  const categoryParam = params.get("category") ?? "";
  const selectedCategories = useMemo(
    () => categoryParam.split(",").filter((key) => categories.some((c) => c.value === key)),
    [categoryParam, categories],
  );
  const setSelectedCategories = (keys: string[]) => {
    const next = new URLSearchParams(params);
    if (keys.length) next.set("category", keys.join(","));
    else next.delete("category");
    setParams(next, { replace: true });
  };
  const [typeFilter, setTypeFilter] = useState("all");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [importOpened, importModal] = useDisclosure(false);
  const monthName = month.format("MMMM YYYY");
  const searchOrCategory = !!search.trim() || selectedCategories.length > 0;
  // the month "Search all months" was pressed on: changing month goes back to one month
  const [allFrom, setAllFrom] = useState<string | null>(null);
  const wantAll = searchOrCategory && allFrom === monthName;
  const all = useRangeTransactions(ALL_START, ALL_END, wantAll);
  // this month's matches stay on screen until the rest arrive
  const showAll = wantAll && !all.loading && !all.error;
  const period = showAll ? "all months" : monthName;
  // after an import, show the newest imported month if none of it is in the month on screen
  const showImported = (dates: string[]) => {
    if (!dates.length || dates.some((d) => dayjs(d).isSame(month, "month"))) return;
    setMonth(dates.reduce((a, b) => (a > b ? a : b)));
  };

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return (showAll ? all.transactions : transactions).filter(
      (t) =>
        (!needle || t.name.toLowerCase().includes(needle) || t.note.toLowerCase().includes(needle)) &&
        (!selectedCategories.length || selectedCategories.includes(t.category)) &&
        (typeFilter === "all" || t.type === typeFilter),
    );
  }, [transactions, all.transactions, showAll, search, selectedCategories, typeFilter]);

  // only act on rows that are still visible
  const visibleSelected = new Set(filtered.filter((t) => selected.has(t.uuid)).map((t) => t.uuid));

  const filteredExpenses = expensesOf(filtered);
  const filteredIncome = incomeOf(filtered);
  const income = sumAmounts(filteredIncome);
  // the Income filter switches the cards from spending to income
  const showIncome = typeFilter === "income";
  const focus = showIncome ? filteredIncome : filteredExpenses;
  const total = sumAmounts(focus);
  const measure = showIncome ? "income" : "spending";
  const countLabel = `${focus.length} ${showIncome ? "payment" : "expense"}${focus.length === 1 ? "" : "s"}`;

  const runBulk = async (body: { action: "delete" } | { action: "categorize"; category: string }) => {
    try {
      const res = await api.post<{ affected: number }>("/transaction/bulk", { ...body, uuids: [...visibleSelected] });
      notifications.show({
        message: `${body.action === "delete" ? "Deleted" : "Updated"} ${res.data.affected} transaction${res.data.affected === 1 ? "" : "s"}.`,
        color: "green",
      });
      setSelected(new Set());
      notifyTransactionsChanged();
    } catch {
      notifications.show({ message: "Couldn't update those transactions. Try again later.", color: "red" });
    }
  };

  const confirmBulkDelete = () =>
    modals.openConfirmModal({
      title: "Delete transactions",
      centered: true,
      children: <Text size="sm">Delete {visibleSelected.size} selected transactions? This can&apos;t be undone.</Text>,
      labels: { confirm: "Delete", cancel: "Cancel" },
      confirmProps: { color: "red" },
      onConfirm: () => runBulk({ action: "delete" }),
    });

  const seriesName = showIncome ? "Received" : "Spent";
  // a bar for each day of the month or, over all months, for each of the last 12 months
  const firstBar = dayjs().startOf("month").subtract(11, "month");
  const labels = showAll
    ? Array.from({ length: 12 }, (_, i) => firstBar.add(i, "month").format("MMM"))
    : Array.from({ length: month.daysInMonth() }, (_, i) => String(i + 1));
  const totals = Array<number>(labels.length).fill(0);
  focus.forEach((t) => {
    const d = dayjs(t.createdAt);
    const bar = showAll ? d.startOf("month").diff(firstBar, "month") : d.isSame(month, "month") ? d.date() - 1 : -1;
    if (bar >= 0 && bar < totals.length) totals[bar] += t.amount;
  });
  const bars = totals.map((value, i) => ({ label: labels[i], [seriesName]: value }));
  const largest = focus.reduce<(typeof filtered)[number] | null>(
    (max, t) => (!max || t.amount > max.amount ? t : max),
    null,
  );
  const topCategory = categories
    .map((c) => ({
      label: c.label,
      value: sumAmounts(focus.filter((t) => t.category === c.value)),
    }))
    .sort((a, b) => b.value - a.value)[0];
  const average = focus.length ? total / focus.length : 0;

  const exportCsv = () =>
    downloadFile(`transactions-${showAll ? "all" : month.format("YYYY-MM")}.csv`, transactionsToCsv(filtered, categories));

  return (
    // swipe sideways to change month
    <Stack p={{ base: "sm", sm: "md", lg: "lg" }} gap="md" {...swipe}>
      <MonthHeader title="Transactions" month={month} onMonthChange={setMonth} />
      <QuickAddBar />

      <Stack gap="md" key={month.format("YYYY-MM")} className={slideClass(direction)}>
      {loading ? (
        <Center py="xl">
          <Loader />
        </Center>
      ) : error ? (
        <Text c="red">Unable to load transactions. Please try again later.</Text>
      ) : (
        <>
          {/* phones: one line, so the list starts near the top; trends live on Reports */}
          <Card hiddenFrom="sm" padding="md" py="xs" aria-label="Total">
            <Group justify="space-between" align="baseline" wrap="nowrap" gap="sm">
              <Text fw={700} fz={20} className="amount" c={showIncome ? "teal" : undefined} style={{ flexShrink: 0 }}>
                {formatMoney(total)}
              </Text>
              <Text size="sm" c="dimmed" ta="right">
                {searchOrCategory ? "Filtered · " : ""}
                {countLabel}
                {!showIncome && income > 0 && (
                  <Text span c="teal" inherit>
                    {" "}
                    · +{formatMoney(income)}
                  </Text>
                )}
              </Text>
            </Group>
          </Card>
          <SimpleGrid cols={3} spacing="md" visibleFrom="sm">
            <StatCard
              label={`${searchOrCategory ? `Filtered ${measure}` : showIncome ? "Income" : "Spending"} for ${period}`}
              icon={<IconReceipt2 size={20} />}
              color={showIncome ? "teal" : undefined}
            >
              <Title order={2} c={showIncome ? "teal" : undefined}>
                {breakable(formatMoney(total))}
              </Title>
              <Text size="sm" c="dimmed">
                {countLabel}
                {!showIncome && income > 0 && (
                  <Text span c="teal" size="sm">
                    {" "}
                    · +{formatMoney(income)} income
                  </Text>
                )}
              </Text>
            </StatCard>

            <StatCard
              label={showAll ? `Monthly ${measure}, last 12 months` : `Daily ${measure}`}
              icon={<IconCalendarStats size={20} />}
              color={showIncome ? "teal" : "gray"}
            >
              <BarChart
                h={90}
                data={bars}
                dataKey="label"
                series={[{ name: seriesName, color: showIncome ? "teal.6" : "gray.6" }]}
                gridAxis="x"
                tickLine="none"
                yAxisProps={{ width: 44, tickCount: 3, tickFormatter: (v: number) => compactMoney(v, currency, hideAmounts) }}
                xAxisProps={{ interval: "preserveStartEnd", minTickGap: 8 }}
                valueFormatter={formatMoney}
              />
            </StatCard>
            <StatCard label="Insights" icon={<IconBulb size={20} />} color="yellow">
              {focus.length ? (
                <Stack gap={4}>
                  <Text size="sm">
                    Largest: <b>{largest?.name}</b> ({formatMoney(largest?.amount ?? 0)})
                  </Text>
                  <Text size="sm">
                    Top category: <b>{topCategory.label}</b> ({formatMoney(topCategory.value)})
                  </Text>
                  <Text size="sm">
                    Average per transaction: <b>{formatMoney(average)}</b>
                  </Text>
                </Stack>
              ) : (
                <Text c="dimmed">No insights yet for {period}.</Text>
              )}
            </StatCard>
          </SimpleGrid>

          <Group justify="space-between" align="flex-end" gap="sm">
            <Group align="flex-end" gap="sm" w={{ base: "100%", md: "auto" }}>
              <Group gap="xs" wrap="nowrap" w={{ base: "100%", xs: "auto" }}>
                <SegmentedControl
                  aria-label="Type"
                  style={{ flex: isMobile ? 1 : undefined }}
                  value={typeFilter}
                  onChange={setTypeFilter}
                  data={[
                    { value: "all", label: "All" },
                    { value: "expense", label: "Expenses" },
                    { value: "income", label: "Income" },
                  ]}
                />
                {isMobile && (
                  <Menu position="bottom-end" withinPortal>
                    <Menu.Target>
                      <ActionIcon variant="default" size={44} aria-label="Import or export">
                        <IconDots size={20} />
                      </ActionIcon>
                    </Menu.Target>
                    <Menu.Dropdown>
                      <Menu.Item mih={44} leftSection={<IconUpload size={16} />} onClick={importModal.open}>
                        Import a statement or CSV
                      </Menu.Item>
                      <Menu.Item
                        mih={44}
                        leftSection={<IconDownload size={16} />}
                        onClick={exportCsv}
                        disabled={!filtered.length}
                      >
                        Export CSV
                      </Menu.Item>
                    </Menu.Dropdown>
                  </Menu>
                )}
              </Group>
              <TextInput
                aria-label="Search transactions"
                placeholder={isMobile ? "Search" : "Search name or note"}
                leftSection={<IconSearch size={16} />}
                value={search}
                onChange={(e) => setSearch(e.currentTarget.value)}
                // phones: search and category share a row
                w={{ base: "calc(50% - 6px)", xs: 220 }}
              />
              <MultiSelect
                aria-label="Filter by category"
                placeholder={selectedCategories.length ? undefined : isMobile ? "Categories" : "All categories"}
                data={categories.map(({ value, label }) => ({ value, label }))}
                value={selectedCategories}
                onChange={setSelectedCategories}
                clearable
                w={{ base: "calc(50% - 6px)", xs: 260 }}
              />
            </Group>
            {!isMobile && (
              <Group gap="xs" wrap="nowrap">
                <Button variant="default" leftSection={<IconUpload size={16} />} onClick={importModal.open}>
                  Import
                </Button>
                <Button
                  variant="default"
                  leftSection={<IconDownload size={16} />}
                  onClick={exportCsv}
                  disabled={!filtered.length}
                >
                  Export CSV
                </Button>
              </Group>
            )}
          </Group>

          {searchOrCategory && (
            <Group justify="space-between" wrap="nowrap" gap="xs">
              <Text size="sm" c={wantAll && all.error ? "red" : "dimmed"} aria-live="polite">
                {wantAll && all.error
                  ? "Couldn't search all months."
                  : `${filtered.length} match${filtered.length === 1 ? "" : "es"} in ${period}`}
              </Text>
              <Button
                variant="light"
                size="sm"
                h={{ base: 44, sm: 36 }}
                style={{ flexShrink: 0 }}
                loading={wantAll && all.loading}
                onClick={() => setAllFrom(wantAll ? null : monthName)}
              >
                {wantAll ? `Only ${month.format("MMM YYYY")}` : "Search all months"}
              </Button>
            </Group>
          )}

          {visibleSelected.size > 0 && (
            <Paper withBorder p="sm" shadow="sm">
              <Group justify="space-between" gap="xs">
                <Text size="sm" fw={500}>
                  {visibleSelected.size} selected
                </Text>
                <Group gap="xs" w={{ base: "100%", xs: "auto" }} wrap="nowrap">
                  <Select
                    aria-label="Move to category"
                    placeholder="Move to category…"
                    data={categories.map(({ value, label }) => ({ value, label }))}
                    value={null}
                    onChange={(value) => value && runBulk({ action: "categorize", category: value })}
                    style={{ flex: 1 }}
                    w={{ base: "auto", xs: 200 }}
                  />
                  <Button color="red" variant="light" leftSection={<IconTrash size={16} />} onClick={confirmBulkDelete}>
                    Delete
                  </Button>
                  <Button variant="subtle" onClick={() => setSelected(new Set())}>
                    Clear
                  </Button>
                </Group>
              </Group>
            </Paper>
          )}

          <TransactionTable
            selected={visibleSelected}
            onSelectedChange={setSelected}
            transactions={filtered}
            limit={showAll ? MAX_ROWS : undefined}
            withYear={showAll}
            emptyText={
              searchOrCategory || typeFilter !== "all"
                ? `No transactions in ${period} match your filters.`
                : `No transactions for ${monthName}.`
            }
          />
          {showAll && filtered.length > MAX_ROWS && (
            <Text size="xs" c="dimmed">
              Showing {MAX_ROWS} of {filtered.length}. Export the CSV to get them all.
            </Text>
          )}
          {selectedCategories.length > 0 && (
            <Text size="xs" c="dimmed">
              Showing {selectedCategories.map((c) => findCategory(categories, c).label).join(", ")}
            </Text>
          )}
        </>
      )}
      </Stack>

      <StatementImportModal opened={importOpened} onClose={importModal.close} onImported={showImported} />
    </Stack>
  );
};

export default Transactions;

import { Anchor, Box, Card, Group, Stack, Text, Tooltip } from "@mantine/core";
import { Link } from "react-router";
import type { Dayjs } from "dayjs";
import dayjs from "dayjs";
import { useCurrentUser } from "../context/UserContext";
import { budgetOutlook } from "../../shared/upcoming.js";

interface Props {
  month: Dayjs;
  spent: number;
  // repeating expenses this month: already in `spent`, and still to come
  bills: number;
  toCome: number;
  toComeCount: number;
  // the recurring bills couldn't be loaded, so none are set aside
  billsMissing?: boolean;
  overCategories: string[];
}

type Status = "over" | "short" | "close" | "behind" | "onPace";
const STATUS_COLOR: Record<Status, string> = {
  over: "var(--mantine-color-red-filled)",
  short: "var(--mantine-color-red-filled)",
  close: "var(--mantine-color-yellow-filled)",
  behind: "var(--mantine-color-yellow-filled)",
  onPace: "var(--mantine-primary-color-filled)",
};

// The answer to "how much can I still spend?": what's left of the monthly budget once the
// bills still to come are paid, and how much that is a day. The bar shows what's used, then
// what's set aside for those bills (striped), with a marker for how much you'd expect to have
// spent by today: the bills so far, plus an even share of the rest. Spending past the marker
// means you're running ahead of your budget.
const BudgetPace = ({ month, spent, bills, toCome, toComeCount, billsMissing = false, overCategories }: Props) => {
  const { monthlyBudget, formatMoney, hideAmounts } = useCurrentUser();
  const isCurrent = month.isSame(dayjs(), "month");
  const days = month.daysInMonth();
  const today = isCurrent ? dayjs().date() : days;

  if (monthlyBudget === null || monthlyBudget <= 0) {
    return (
      <Card padding="lg" p={{ base: "md", sm: "lg" }}>
        <Text c="dimmed" fw={500}>
          Spent in {month.format("MMMM")}
        </Text>
        <Text className="amount" fz={{ base: 34, sm: 52 }} fw={700} mt={4}>
          {formatMoney(spent)}
        </Text>
        <Text mt="sm" c="dimmed">
          Set a monthly budget to see how much is left and whether you&apos;re on pace.{" "}
          <Anchor component={Link} to="/settings" fw={600}>
            Set a budget
          </Anchor>
        </Text>
      </Card>
    );
  }

  const outlook = budgetOutlook({ budget: monthlyBudget, spent, bills, toCome, today, days });
  const { expected, flexible, flexibleUsed, daysLeft, perDay } = outlook;
  const status = outlook.status as Status;
  // over budget: by how much already, leaving out what's still due (mentioned below)
  const free = status === "over" ? monthlyBudget - spent : outlook.free;
  const usedPercent = (spent / monthlyBudget) * 100;
  const toComePercent = Math.min(100 - Math.min(100, usedPercent), (toCome / monthlyBudget) * 100);
  const expectedPercent = Math.min(100, (expected / monthlyBudget) * 100);
  const hasBills = bills + toCome > 0;

  const headline = {
    over: "Over budget",
    short: "Not enough left for your bills",
    close: "Close to your budget",
    behind: "Spending faster than planned",
    onPace: "On pace",
  }[status];
  const detail =
    status === "over"
      ? `${formatMoney(spent - monthlyBudget)} more than your ${formatMoney(monthlyBudget)} budget${isCurrent ? " this month" : ""}.`
      : status === "short"
        ? `${formatMoney(monthlyBudget - spent)} is left of your budget, and ${formatMoney(toCome)} is still due.`
        : status === "close" && flexible === 0
          ? "Your bills take up all of it."
          : status === "close"
          ? `You've used ${Math.round(flexibleUsed)}% of ${hasBills ? "what's left after bills" : "your budget"}${isCurrent ? ` with ${daysLeft} day${daysLeft === 1 ? "" : "s"} to go` : ""}.`
          : status === "behind"
            ? `${formatMoney(spent - expected)} ahead of an even spend.`
            : isCurrent
              ? `${formatMoney(expected - spent)} under an even spend.`
              : "You stayed within your budget.";

  return (
    <Card padding="lg" p={{ base: "md", sm: "lg" }} aria-label="Budget">
      <Group justify="space-between" align="flex-end" wrap="wrap" gap="xs">
        <Stack gap={4}>
          <Text c="dimmed" fw={500}>
            {free >= 0
              ? isCurrent
                ? `Left to spend${toCome > 0 ? " after bills" : ""}`
                : "Left over"
              : status === "short"
                ? "Short by"
                : "Over by"}
          </Text>
          <Text
            className="amount"
            fz={{ base: 34, sm: 52 }}
            fw={700}
            c={free < 0 ? "red" : undefined}
            data-testid="left-to-spend"
          >
            {formatMoney(Math.abs(free))}
          </Text>
        </Stack>
        <Text c="dimmed" pb={6}>
          {isCurrent && free > 0 && (
            <Text span fw={600} c="var(--mantine-color-text)" data-testid="per-day">
              {daysLeft === 1 ? "for today" : `${formatMoney(perDay)} a day`}
            </Text>
          )}
          {isCurrent && free > 0 ? " · " : ""}
          {formatMoney(monthlyBudget)} budget
        </Text>
      </Group>

      {/* the bar: used so far, with today's even-spend marker */}
      <Box pos="relative" mt="md" mb={isCurrent ? 26 : 4}>
        <Box
          h={14}
          style={{ borderRadius: 999, background: "var(--mantine-color-default-border)", overflow: "hidden", display: "flex" }}
          role="progressbar"
          aria-label="Budget used"
          aria-valuenow={Math.round(usedPercent)}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <Box
            h="100%"
            w={`${Math.min(100, usedPercent)}%`}
            style={{ background: STATUS_COLOR[status], borderRadius: 999, transition: "width 300ms ease", flexShrink: 0 }}
          />
          {toComePercent > 0 && <Box h="100%" w={`${toComePercent}%`} className="bills-to-come" />}
        </Box>
        {isCurrent && !hideAmounts && (
          <Tooltip label={`Spending evenly, you'd be at ${formatMoney(expected)} today`} withArrow>
            <Box
              pos="absolute"
              top={-4}
              left={`${expectedPercent}%`}
              style={{ transform: "translateX(-50%)", textAlign: "center" }}
            >
              <Box w={2} h={22} mx="auto" style={{ background: "var(--mantine-color-text)", borderRadius: 1 }} />
              <Text size="xs" c="dimmed" mt={2}>
                Today
              </Text>
            </Box>
          </Tooltip>
        )}
      </Box>

      <Text mt="xs">
        <Text span fw={700} c={status === "over" || status === "short" ? "red" : status === "onPace" ? "teal" : "yellow"}>
          {headline}.
        </Text>{" "}
        {detail}
        {toCome > 0 &&
          status !== "short" &&
          ` ${formatMoney(toCome)} is ${status === "over" ? "still due" : "set aside"} for ${toComeCount === 1 ? "a bill" : `${toComeCount} bills`}${status === "over" ? "" : " due"} this month.`}
        {billsMissing && " Your recurring bills couldn't be loaded, so they aren't counted here. Refresh to try again."}
        {overCategories.length > 0 && ` Over budget in ${overCategories.join(", ")}.`}
      </Text>
    </Card>
  );
};

export default BudgetPace;

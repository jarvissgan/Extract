import { useId, useState } from "react";
import { Anchor, Button, Card, Collapse, Group, Stack, Text, UnstyledButton } from "@mantine/core";
import { IconCalendarEvent, IconChevronDown } from "@tabler/icons-react";
import dayjs from "dayjs";
import { Link } from "react-router";
import { useCurrentUser } from "../context/UserContext";
import { useIsMobile } from "../hooks/useIsMobile";
import { useMotion } from "../hooks/useMotion";
import type { Upcoming } from "../lib/types";

const LIMIT = 5;

const inDays = (date: Date) => {
  const days = dayjs(date).startOf("day").diff(dayjs().startOf("day"), "day");
  return days <= 0 ? "today" : days === 1 ? "tomorrow" : `in ${days} days`;
};

// Bills and salary due in the next 30 days. On phones it's one line that opens on tap, so it
// doesn't push the transactions further down.
const ComingUp = ({ upcoming }: { upcoming: Upcoming[] }) => {
  const { formatMoney } = useCurrentUser();
  const isMobile = useIsMobile();
  const { reduced } = useMotion();
  const [opened, setOpened] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const listId = useId();
  if (!upcoming.length) return null;

  const bills = upcoming.filter((u) => u.type === "expense");
  const total = bills.reduce((sum, u) => sum + u.amount, 0);
  const next = upcoming[0];
  const shown = showAll || upcoming.length <= LIMIT + 1 ? upcoming : upcoming.slice(0, LIMIT);

  const summary = bills.length
    ? `${bills.length} bill${bills.length === 1 ? "" : "s"}, ${formatMoney(total)} in the next 30 days`
    : "In the next 30 days";

  const list = (
    <>
      <Stack gap={0} mt="xs">
        {shown.map((u) => (
          <Group
            key={u.key}
            wrap="nowrap"
            gap="sm"
            py={8}
            style={{ borderTop: "1px solid var(--mantine-color-default-border)" }}
            data-testid="upcoming-item"
          >
            <Stack gap={0} align="center" w={34} style={{ flexShrink: 0 }}>
              <Text fw={700} lh={1.1} className="tabular">
                {dayjs(u.date).format("D")}
              </Text>
              <Text size="xs" c="dimmed" lh={1.2}>
                {dayjs(u.date).format("MMM")}
              </Text>
            </Stack>
            <div style={{ flex: 1, minWidth: 0 }}>
              <Text size="sm" fw={600} truncate>
                {u.name}
              </Text>
              <Text size="xs" c="dimmed">
                {inDays(u.date).replace(/^./, (c) => c.toUpperCase())}
              </Text>
            </div>
            <Text size="sm" fw={600} className="tabular" c={u.type === "income" ? "teal" : undefined} style={{ flexShrink: 0 }}>
              {u.type === "income" ? "+" : ""}
              {formatMoney(u.amount)}
            </Text>
          </Group>
        ))}
      </Stack>
      <Group justify="space-between" mt={4}>
        <Anchor component={Link} to="/settings?tab=recurring" size="sm" fw={600} mih={{ base: 44, sm: 0 }} style={{ display: "inline-flex", alignItems: "center" }}>
          Manage
        </Anchor>
        {upcoming.length > LIMIT + 1 && (
          <Button variant="subtle" size="sm" mr={-12} onClick={() => setShowAll((v) => !v)}>
            {showAll ? "Show less" : `Show ${upcoming.length - LIMIT} more`}
          </Button>
        )}
      </Group>
    </>
  );

  if (!isMobile) {
    return (
      <Card padding="md" component="section" aria-label="Coming up">
        <Text fw={600}>Coming up</Text>
        <Text size="sm" c="dimmed">
          {summary}
        </Text>
        {list}
      </Card>
    );
  }

  return (
    <Card padding="md" py="xs" component="section" aria-label="Coming up">
      <UnstyledButton mih={44} w="100%" onClick={() => setOpened((v) => !v)} aria-expanded={opened} aria-controls={listId}>
        <Group wrap="nowrap" gap="sm">
          <IconCalendarEvent size={20} style={{ flexShrink: 0 }} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <Text size="sm" fw={600} truncate>
              {next.name} {inDays(next.date)}
            </Text>
            <Text size="xs" c="dimmed" truncate>
              {summary}
            </Text>
          </div>
          <IconChevronDown
            size={18}
            style={{
              flexShrink: 0,
              transform: opened ? "rotate(180deg)" : undefined,
              transition: reduced ? undefined : "transform 200ms ease",
            }}
          />
        </Group>
      </UnstyledButton>
      {/* reduced motion: fades in at full height instead of unrolling */}
      <div id={listId}>
        {reduced ? (
          opened && <div style={{ animation: "fade-in 180ms ease" }}>{list}</div>
        ) : (
          <Collapse in={opened} transitionDuration={200}>
            {list}
          </Collapse>
        )}
      </div>
    </Card>
  );
};

export default ComingUp;

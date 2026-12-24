import type { ReactNode } from "react";
import { Card, SimpleGrid, Stack, Text } from "@mantine/core";
import { breakable } from "../lib/transactions";

// One labelled number inside a <Figures> row.
export const Figure = ({ label, value, color, note }: { label: string; value: ReactNode; color?: string; note?: ReactNode }) => (
  <Stack gap={4} miw={0}>
    <Text size="sm" c="dimmed" fw={500} truncate>
      {label}
    </Text>
    <Text className="amount" fz={{ base: 17, xs: 20, sm: 26 }} fw={700} c={color} style={{ overflowWrap: "anywhere" }}>
      {typeof value === "string" ? breakable(value) : value}
    </Text>
    {typeof note === "string" ? (
      <Text size="xs" c="dimmed">
        {note}
      </Text>
    ) : (
      note
    )}
  </Stack>
);

// A row of headline numbers in one card: three across even on a phone, so it costs one row, not three cards.
const Figures = ({ children }: { children: ReactNode }) => (
  <Card padding="md">
    <SimpleGrid cols={3} spacing={{ base: "sm", sm: "xl" }}>
      {children}
    </SimpleGrid>
  </Card>
);

export default Figures;

import { useEffect, useState, type FormEvent } from "react";
import { Button, Group, Modal, NumberInput, Select, Stack, Text, TextInput } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import api from "../lib/api";
import type { RecurringRule } from "../lib/types";
import { useCurrentUser } from "../context/UserContext";
import { useIsMobile } from "../hooks/useIsMobile";
import { useMotion } from "../hooks/useMotion";
import { fieldErrors, recurringSchema } from "../../shared/schemas.js";

interface Props {
  // the rule being edited; null closes the dialog
  rule: RecurringRule | null;
  onClose: () => void;
  onSaved?: () => void;
}

// Changes a repeating bill or salary, e.g. when a subscription's price goes up. Transactions
// it already added keep their old values.
const RecurringRuleModal = ({ rule, onClose, onSaved }: Props) => {
  const { categories, currencySymbol, notifyTransactionsChanged } = useCurrentUser();
  const isMobile = useIsMobile();
  const motion = useMotion();
  const [name, setName] = useState("");
  const [amount, setAmount] = useState<number | string>("");
  const [category, setCategory] = useState("other");
  const [day, setDay] = useState<number | string>(1);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!rule) return;
    setName(rule.name);
    setAmount(Number(rule.amount));
    setCategory(rule.category);
    setDay(rule.day_of_month);
    setErrors({});
  }, [rule]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!rule) return;
    const parsed = recurringSchema.safeParse({
      transaction_type: rule.transaction_type,
      name,
      amount,
      category,
      note: rule.note ?? "",
      day_of_month: day,
      active: !!rule.active,
    });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    setSaving(true);
    try {
      await api.put(`/recurring/${rule.recurring_uuid}`, parsed.data);
      notifications.show({ message: `${parsed.data.name} updated.`, color: "green" });
      notifyTransactionsChanged();
      onSaved?.();
      onClose();
    } catch {
      notifications.show({ message: "Couldn't save the changes. Try again later.", color: "red" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      opened={!!rule}
      onClose={onClose}
      title="Edit recurring transaction"
      centered
      fullScreen={isMobile}
      transitionProps={motion.sheet}
    >
      <form onSubmit={submit} noValidate>
        <Stack>
          <TextInput label="Name" value={name} onChange={(e) => setName(e.currentTarget.value)} error={errors.name} />
          <Group grow align="flex-start">
            <NumberInput
              label="Amount"
              prefix={currencySymbol}
              thousandSeparator=","
              decimalScale={2}
              allowNegative={false}
              inputMode="decimal"
              hideControls={isMobile}
              value={amount}
              onChange={setAmount}
              error={errors.amount}
              data-autofocus
            />
            <NumberInput
              label="Day of month"
              min={1}
              max={31}
              allowDecimal={false}
              inputMode="numeric"
              hideControls={isMobile}
              value={day}
              onChange={setDay}
              error={errors.day_of_month}
            />
          </Group>
          <Select
            label="Category"
            data={categories.map(({ value, label }) => ({ value, label }))}
            value={category}
            onChange={(v) => setCategory(v || "other")}
            allowDeselect={false}
            error={errors.category}
          />
          <Text size="sm" c="dimmed">
            Used from the next one on. Transactions already added stay as they are.
          </Text>
          <Group justify="flex-end" grow={isMobile}>
            <Button variant="default" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              Save
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
};

export default RecurringRuleModal;

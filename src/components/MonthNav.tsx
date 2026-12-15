import { ActionIcon, Button, Group } from "@mantine/core";
import { MonthPickerInput } from "@mantine/dates";
import { IconChevronLeft, IconChevronRight } from "@tabler/icons-react";
import dayjs from "dayjs";

/**
 * Selector de mes ("YYYY-MM") con flechas. No deja pasar del mes actual, salvo con `future`
 * (para planificar, como las vacaciones); entonces, fuera del mes actual sale «Este mes» para volver.
 */
export default function MonthNav({
  month,
  onChange,
  future = false,
}: {
  month: string;
  onChange: (m: string) => void;
  future?: boolean;
}) {
  const current = dayjs().format("YYYY-MM");
  const isCurrent = month === current;
  const shift = (n: number) => onChange(dayjs(`${month}-01`).add(n, "month").format("YYYY-MM"));
  return (
    <Group gap="xs" wrap="nowrap">
      <ActionIcon variant="default" size="lg" onClick={() => shift(-1)} aria-label="Mes anterior">
        <IconChevronLeft size={18} />
      </ActionIcon>
      <MonthPickerInput
        value={`${month}-01`}
        onChange={(v) => v && onChange(v.slice(0, 7))}
        valueFormat="MMMM YYYY"
        maxDate={future ? undefined : dayjs().format("YYYY-MM-DD")}
        w={170}
        styles={{ input: { textTransform: "capitalize" } }}
      />
      <ActionIcon
        variant="default"
        size="lg"
        onClick={() => shift(1)}
        disabled={isCurrent && !future}
        aria-label="Mes siguiente"
      >
        <IconChevronRight size={18} />
      </ActionIcon>
      {future && !isCurrent && (
        <Button variant="subtle" onClick={() => onChange(current)}>
          Este mes
        </Button>
      )}
    </Group>
  );
}

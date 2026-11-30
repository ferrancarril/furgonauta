import { ActionIcon, Group } from "@mantine/core";
import { MonthPickerInput } from "@mantine/dates";
import { IconChevronLeft, IconChevronRight } from "@tabler/icons-react";
import dayjs from "dayjs";

/** Selector de mes ("YYYY-MM") con flechas; no deja pasar del mes actual. */
export default function MonthNav({ month, onChange }: { month: string; onChange: (m: string) => void }) {
  const isCurrent = month === dayjs().format("YYYY-MM");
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
        maxDate={dayjs().format("YYYY-MM-DD")}
        w={170}
        styles={{ input: { textTransform: "capitalize" } }}
      />
      <ActionIcon variant="default" size="lg" onClick={() => shift(1)} disabled={isCurrent} aria-label="Mes siguiente">
        <IconChevronRight size={18} />
      </ActionIcon>
    </Group>
  );
}

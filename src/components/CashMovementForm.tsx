import { useState } from "react";
import { Alert, Button, Group, NumberInput, SegmentedControl, SimpleGrid, Stack, TextInput } from "@mantine/core";
import { DateInput } from "@mantine/dates";
import { useForm } from "@mantine/form";

import { api, errorMessage, type CashKind } from "../api";
import { todayIso } from "../lib/format";
import type { Option } from "./TicketForm";
import { CreatableSelect } from "./CreatableSelect";

interface FormValues {
  employeeId: string | null;
  movementDate: string | null;
  kind: CashKind;
  amount: number | string;
  notes: string;
}

const QUICK_AMOUNTS = [50, 100, 150];

export default function CashMovementForm({
  employees,
  employeeId,
  kind = "entrega",
  onSaved,
  onCancel,
  onCreated,
}: {
  employees: Option[];
  employeeId?: number;
  kind?: CashKind;
  onSaved: () => void;
  onCancel: () => void;
  /** Tras dar de alta algo desde una de sus listas, para que la pantalla las recargue. */
  onCreated?: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const form = useForm<FormValues>({
    initialValues: {
      employeeId: employeeId != null ? String(employeeId) : null,
      movementDate: todayIso(),
      kind,
      amount: kind === "entrega" ? 50 : "",
      notes: "",
    },
    validate: {
      employeeId: (v) => (v ? null : "Elige el trabajador"),
      movementDate: (v) => (v ? null : "Indica la fecha"),
      amount: (v) => (v === "" || Number(v) <= 0 ? "Indica el importe" : null),
    },
  });

  async function submit(v: FormValues) {
    setSaving(true);
    setError(null);
    try {
      await api.createCashMovement({
        employeeId: Number(v.employeeId),
        movementDate: v.movementDate!,
        kind: v.kind,
        amountCents: Math.round(Number(v.amount) * 100),
        notes: v.notes || null,
      });
      onSaved();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={form.onSubmit(submit)}>
      <Stack>
        <SegmentedControl
          fullWidth
          data={[
            { value: "entrega", label: "Le entrego dinero" },
            { value: "devolucion", label: "Me devuelve dinero" },
          ]}
          {...form.getInputProps("kind")}
        />
        <SimpleGrid cols={2}>
          <CreatableSelect create="trabajador" onCreated={onCreated} label="Trabajador" data={employees} searchable selectFirstOptionOnChange required {...form.getInputProps("employeeId")} />
          <DateInput label="Fecha" valueFormat="DD/MM/YYYY" maxDate={todayIso()} required {...form.getInputProps("movementDate")} />
        </SimpleGrid>
        <div>
          <NumberInput
            label="Importe"
            required
            thousandSeparator="."
            decimalSeparator=","
            decimalScale={2}
            allowNegative={false}
            hideControls
            suffix=" €"
            data-autofocus
            {...form.getInputProps("amount")}
          />
          {form.values.kind === "entrega" && (
            <Group gap={6} mt={6}>
              {QUICK_AMOUNTS.map((a) => (
                <Button key={a} size="compact-sm" variant="light" onClick={() => form.setFieldValue("amount", a)}>
                  {a} €
                </Button>
              ))}
            </Group>
          )}
        </div>
        <TextInput label="Notas" {...form.getInputProps("notes")} />
        {error && <Alert color="red">{error}</Alert>}
        <Group justify="flex-end">
          <Button variant="default" onClick={onCancel} data-tour="formulario-cancelar">
            Cancelar
          </Button>
          <Button type="submit" loading={saving}>
            Guardar
          </Button>
        </Group>
      </Stack>
    </form>
  );
}

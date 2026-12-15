import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, Button, Card, Group, Loader, NumberInput, Stack, Table, Text } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { IconCopy, IconDeviceFloppy } from "@tabler/icons-react";
import dayjs from "dayjs";

import { api, errorMessage, type PayrollRow } from "../api";
import { confirmDiscard, useDirty } from "../lib/dirty";
import { fmtEuros } from "../lib/format";
import { ROLE_LABEL } from "../lib/labels";
import MonthNav from "./MonthNav";

type Value = number | "";

/** Hoja mensual para copiar el coste de cada nómina del resumen de la gestoría. */
export default function PayrollSheet() {
  const [month, setMonth] = useState(dayjs().subtract(1, "month").format("YYYY-MM"));
  const [rows, setRows] = useState<PayrollRow[] | null>(null);
  const [values, setValues] = useState<Record<number, Value>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (m: string) => {
    setRows(null);
    setError(null);
    try {
      const data = await api.payrollSheet(m);
      setRows(data);
      setValues(Object.fromEntries(data.map((r) => [r.employeeId, r.costCents == null ? "" : r.costCents / 100])));
    } catch (e) {
      setError(errorMessage(e));
    }
  }, []);

  useEffect(() => {
    load(month);
  }, [month, load]);

  const original = (r: PayrollRow): Value => (r.costCents == null ? "" : r.costCents / 100);
  const changed = useMemo(() => (rows ?? []).filter((r) => (values[r.employeeId] ?? "") !== original(r)), [rows, values]);
  useDirty("nominas", changed.length > 0);
  const changeMonth = async (m: string) => {
    if (m === month) return;
    if (!(await confirmDiscard("Hay nóminas apuntadas en este mes que todavía no se han guardado."))) return;
    setMonth(m);
  };

  const total = (rows ?? []).reduce((s, r) => {
    const v = values[r.employeeId];
    return s + (v === "" || v == null ? 0 : Math.round(v * 100));
  }, 0);

  function fillEstimates() {
    setValues((s) => {
      const next = { ...s };
      (rows ?? []).forEach((r) => {
        if ((next[r.employeeId] ?? "") === "" && r.estimateCents != null) next[r.employeeId] = r.estimateCents / 100;
      });
      return next;
    });
  }

  async function save() {
    setSaving(true);
    setError(null);
    try {
      await api.savePayroll(
        month,
        changed.map((r) => {
          const v = values[r.employeeId];
          return { employeeId: r.employeeId, costCents: v === "" || v == null ? null : Math.round(v * 100) };
        }),
      );
      notifications.show({ color: "teal", message: "Nóminas guardadas" });
      await load(month);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Stack gap="md">
      <Group justify="space-between" data-tour="trabajadores-nominas-cabecera">
        <Text c="dimmed" size="sm" maw={560}>
          Copia aquí el coste empresa de cada nómina del resumen mensual de la gestoría (incluye pagas extra y
          horas). Si un mes no se rellena, los análisis usan el coste habitual de la ficha.
        </Text>
        <MonthNav month={month} onChange={changeMonth} />
      </Group>

      {error && <Alert color="red">{error}</Alert>}

      <Card withBorder padding={0} data-tour="trabajadores-nominas-hoja">
        {rows === null ? (
          <Group p="xl" justify="center">
            <Loader />
          </Group>
        ) : rows.length === 0 ? (
          <Text p="xl" c="dimmed" ta="center">
            No hay trabajadores activos.
          </Text>
        ) : (
          <Table verticalSpacing="xs" horizontalSpacing="md">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Trabajador</Table.Th>
                <Table.Th>Puesto</Table.Th>
                <Table.Th className="num">Coste habitual</Table.Th>
                <Table.Th w={200}>Coste del mes</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {rows.map((r) => (
                <Table.Tr key={r.employeeId}>
                  <Table.Td>
                    <Text size="sm" fw={600}>
                      {r.name}
                    </Text>
                  </Table.Td>
                  <Table.Td>
                    <Text size="sm">{ROLE_LABEL[r.role]}</Text>
                  </Table.Td>
                  <Table.Td className="num">
                    <Text size="sm" c="dimmed">
                      {fmtEuros(r.estimateCents)}
                    </Text>
                  </Table.Td>
                  <Table.Td>
                    <NumberInput
                      value={values[r.employeeId] ?? ""}
                      onChange={(v) => setValues((s) => ({ ...s, [r.employeeId]: v === "" ? "" : Number(v) }))}
                      thousandSeparator="."
                      decimalSeparator=","
                      decimalScale={2}
                      fixedDecimalScale
                      allowNegative={false}
                      hideControls
                      suffix=" €"
                      placeholder="Sin apuntar"
                    />
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
            <Table.Tfoot>
              <Table.Tr>
                <Table.Th colSpan={3}>Total del mes</Table.Th>
                <Table.Th className="num" style={{ textAlign: "left" }}>
                  {fmtEuros(total)}
                </Table.Th>
              </Table.Tr>
            </Table.Tfoot>
          </Table>
        )}
      </Card>

      <Group justify="flex-end" data-tour="trabajadores-nominas-botones">
        <Button variant="default" leftSection={<IconCopy size={16} />} onClick={fillEstimates} disabled={!rows?.length}>
          Rellenar huecos con el coste habitual
        </Button>
        <Button leftSection={<IconDeviceFloppy size={18} />} onClick={save} loading={saving} disabled={changed.length === 0}>
          Guardar{changed.length > 0 ? ` (${changed.length})` : ""}
        </Button>
      </Group>
    </Stack>
  );
}

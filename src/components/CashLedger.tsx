import { useCallback, useEffect, useState } from "react";
import { ActionIcon, Alert, Badge, Loader, Table, Text, Tooltip } from "@mantine/core";
import { IconTrash } from "@tabler/icons-react";

import { api, errorMessage, type LedgerEntry } from "../api";
import { fmtDate, fmtEuros } from "../lib/format";
import { deleteWithUndo } from "../lib/undo";

const KIND = {
  entrega: { label: "Entrega", color: "indigo" },
  devolucion: { label: "Devolución", color: "gray" },
  ticket: { label: "Ticket", color: "orange" },
  gasto: { label: "Gasto", color: "grape" },
} as const;

/** Historial de efectivo de un trabajador con el saldo después de cada apunte. */
export default function CashLedger({ employeeId, onChanged }: { employeeId: number; onChanged: () => void }) {
  const [rows, setRows] = useState<LedgerEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    api.employeeLedger(employeeId).then(setRows).catch((e) => setError(errorMessage(e)));
  }, [employeeId]);

  useEffect(load, [load]);

  async function remove(e: LedgerEntry) {
    if (e.movementId == null) return;
    const id = e.movementId;
    await deleteWithUndo(() => api.deleteCashMovement(id), "Movimiento", () => {
      load();
      onChanged();
    });
  }

  if (error) return <Alert color="red">{error}</Alert>;
  if (!rows) return <Loader />;
  if (rows.length === 0) return <Text c="dimmed">Sin movimientos de efectivo.</Text>;

  return (
    <Table verticalSpacing="xs" striped>
      <Table.Thead>
        <Table.Tr>
          <Table.Th>Fecha</Table.Th>
          <Table.Th>Concepto</Table.Th>
          <Table.Th className="num">Importe</Table.Th>
          <Table.Th className="num">Saldo</Table.Th>
          <Table.Th w={36} />
        </Table.Tr>
      </Table.Thead>
      <Table.Tbody>
        {rows.map((e, i) => (
          <Table.Tr key={`${e.kind}-${e.movementId ?? e.ticketId ?? e.expenseId}-${i}`}>
            <Table.Td>
              <Text size="sm">{fmtDate(e.date)}</Text>
            </Table.Td>
            <Table.Td>
              <Badge size="xs" variant="light" color={KIND[e.kind].color} mr={6}>
                {KIND[e.kind].label}
              </Badge>
              <Text span size="sm">
                {e.description}
              </Text>
            </Table.Td>
            <Table.Td className="num">
              <Text size="sm">{e.amountCents > 0 ? `+${fmtEuros(e.amountCents)}` : fmtEuros(e.amountCents)}</Text>
            </Table.Td>
            <Table.Td className="num">
              <Text size="sm" fw={600}>
                {fmtEuros(e.balanceCents)}
              </Text>
            </Table.Td>
            <Table.Td>
              {e.movementId != null && (
                <Tooltip label="Borrar movimiento">
                  <ActionIcon variant="subtle" color="red" size="sm" onClick={() => remove(e)} aria-label="Borrar movimiento">
                    <IconTrash size={14} />
                  </ActionIcon>
                </Tooltip>
              )}
            </Table.Td>
          </Table.Tr>
        ))}
      </Table.Tbody>
    </Table>
  );
}

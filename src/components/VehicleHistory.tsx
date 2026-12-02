import { useCallback, useEffect, useState } from "react";
import { ActionIcon, Alert, Badge, Loader, Table, Text, Tooltip } from "@mantine/core";
import { IconTrash } from "@tabler/icons-react";

import { api, errorMessage, type Reading } from "../api";
import { fmtDate, fmtKm } from "../lib/format";
import { deleteWithUndo } from "../lib/undo";

export default function VehicleHistory({ vehicleId, onChanged }: { vehicleId: number; onChanged: () => void }) {
  const [rows, setRows] = useState<Reading[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    api
      .vehicleReadings(vehicleId)
      .then(setRows)
      .catch((e) => setError(errorMessage(e)));
  }, [vehicleId]);

  useEffect(load, [load]);

  async function remove(r: Reading) {
    await deleteWithUndo(() => api.deleteReading(r.id), "Lectura", () => {
      load();
      onChanged();
    });
  }

  if (error) return <Alert color="red">{error}</Alert>;
  if (!rows) return <Loader />;
  if (rows.length === 0) return <Text c="dimmed">Todavía no hay lecturas.</Text>;

  return (
    <Table striped verticalSpacing="xs">
      <Table.Thead>
        <Table.Tr>
          <Table.Th>Fecha</Table.Th>
          <Table.Th className="num">Cuentakilómetros</Table.Th>
          <Table.Th className="num">Recorridos</Table.Th>
          <Table.Th w={40} />
        </Table.Tr>
      </Table.Thead>
      <Table.Tbody>
        {rows.map((r) => (
          <Table.Tr key={r.id}>
            <Table.Td>
              {fmtDate(r.readingDate)}
              {r.reset && (
                <Badge size="xs" color="orange" variant="light" ml={6}>
                  Cuentakilómetros nuevo
                </Badge>
              )}
            </Table.Td>
            <Table.Td className="num">{fmtKm(r.km)}</Table.Td>
            <Table.Td className="num">{r.delta == null ? "—" : fmtKm(r.delta)}</Table.Td>
            <Table.Td>
              <Tooltip label="Borrar lectura">
                <ActionIcon variant="subtle" color="red" onClick={() => remove(r)} aria-label="Borrar lectura">
                  <IconTrash size={16} />
                </ActionIcon>
              </Tooltip>
            </Table.Td>
          </Table.Tr>
        ))}
      </Table.Tbody>
    </Table>
  );
}

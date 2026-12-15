import { useCallback, useEffect, useState } from "react";
import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Card,
  Drawer,
  Group,
  Loader,
  Menu,
  Modal,
  Stack,
  Switch,
  Table,
  Text,
  Title,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import {
  IconArchive,
  IconArchiveOff,
  IconDots,
  IconFileDescription,
  IconHistory,
  IconPencil,
  IconPlus,
  IconRotate2,
  IconTruck,
} from "@tabler/icons-react";
import dayjs from "dayjs";

import { api, errorMessage, type Ownership, type VehicleListItem } from "../api";
import VehicleForm from "../components/VehicleForm";
import VehicleHistory from "../components/VehicleHistory";
import OdometerResetModal from "../components/OdometerResetModal";
import ArchiveModal from "../components/ArchiveModal";
import type { NavIntent, Page } from "../App";
import { ageFrom, fmtDate, fmtEuros, fmtKm } from "../lib/format";
import { FUEL_LABEL } from "../lib/labels";

const OWNERSHIP: Record<Ownership, { label: string; color: string }> = {
  renting: { label: "Renting", color: "indigo" },
  leasing: { label: "Leasing", color: "grape" },
  propio: { label: "Propio", color: "gray" },
};

const KIND_LABEL = { camion: "Camión", furgoneta: "Furgoneta", otro: "Otro" } as const;

/** El vencimiento más cercano entre ITV, seguro, tacógrafo y fin de contrato. */
function nextDue(v: VehicleListItem): { label: string; date: string } | null {
  const candidates = [
    { label: "ITV", date: v.itvDue },
    { label: "Seguro", date: v.insuranceDue },
    { label: "Tacógrafo", date: v.tachographDue },
    { label: v.ownership === "propio" ? "Última letra" : "Fin contrato", date: v.contractEnd },
  ].filter((c): c is { label: string; date: string } => !!c.date);
  candidates.sort((a, b) => a.date.localeCompare(b.date));
  return candidates[0] ?? null;
}

function DueCell({ v }: { v: VehicleListItem }) {
  const due = nextDue(v);
  if (!due) return <Text c="dimmed">—</Text>;
  const days = dayjs(due.date).diff(dayjs().startOf("day"), "day");
  const color = days < 0 ? "red" : days <= 30 ? "orange" : undefined;
  return (
    <div>
      <Text size="sm" c={color} fw={color ? 600 : undefined}>
        {due.label} · {fmtDate(due.date)}
      </Text>
      <Text size="xs" c="dimmed">
        {days < 0 ? `vencido hace ${-days} días` : days === 0 ? "hoy" : `en ${days} días`}
      </Text>
    </div>
  );
}

export default function VehiclesPage({
  intent,
  onNavigate,
}: {
  intent?: NavIntent;
  onNavigate: (p: Page, i?: NavIntent) => void;
}) {
  const [items, setItems] = useState<VehicleListItem[] | null>(null);
  const [showInactive, setShowInactive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<VehicleListItem | "new" | null>(null);
  const [history, setHistory] = useState<VehicleListItem | null>(null);
  const [resetting, setResetting] = useState<VehicleListItem | null>(null);
  const [retiring, setRetiring] = useState<VehicleListItem | null>(null);

  const load = useCallback(() => {
    api
      .listVehicles(showInactive)
      .then(setItems)
      .catch((e) => setError(errorMessage(e)));
  }, [showInactive]);

  useEffect(load, [load]);

  // Desde un aviso de Inicio se abre directamente la ficha del vehículo (o un alta nueva).
  const [intentDone, setIntentDone] = useState(false);
  useEffect(() => {
    if (intentDone || !items || !intent) return;
    if (intent.action === "new") setEditing("new");
    const target = intent.vehicleId != null ? items.find((v) => v.id === intent.vehicleId) : undefined;
    if (target) setEditing(target);
    setIntentDone(true);
  }, [intent, items, intentDone]);

  async function toggleActive(v: VehicleListItem) {
    if (v.active) {
      setRetiring(v);
      return;
    }
    try {
      await api.setVehicleActive(v.id, true);
      notifications.show({ color: "teal", message: `${v.plate} vuelve a la flota` });
      load();
    } catch (e) {
      notifications.show({ color: "red", title: "No se pudo reactivar", message: errorMessage(e) });
    }
  }

  return (
    <Stack gap="lg">
      <Group justify="space-between" align="flex-end">
        <div data-tour="vehiculos-cabecera">
          <Title order={2}>Vehículos</Title>
          <Text c="dimmed">Flota, contratos, seguros y revisiones.</Text>
        </div>
        <Group>
          <Switch
            wrapperProps={{ "data-tour": "vehiculos-retirados" }}
            label="Mostrar retirados"
            checked={showInactive}
            onChange={(e) => setShowInactive(e.currentTarget.checked)}
          />
          <Button data-tour="vehiculos-nuevo" leftSection={<IconPlus size={18} />} size="md" onClick={() => setEditing("new")}>
            Añadir vehículo
          </Button>
        </Group>
      </Group>

      {error && <Alert color="red">{error}</Alert>}

      <Card withBorder padding={0} data-tour="vehiculos-lista">
        {items === null ? (
          <Group p="xl" justify="center">
            <Loader />
          </Group>
        ) : items.length === 0 ? (
          <Stack align="center" p="xl" gap="xs">
            <IconTruck size={40} stroke={1.2} color="var(--mantine-color-dimmed)" />
            <Text c="dimmed">Todavía no hay vehículos.</Text>
            <Button variant="light" onClick={() => setEditing("new")}>
              Dar de alta el primero
            </Button>
          </Stack>
        ) : (
          <Table.ScrollContainer minWidth={1000}>
            <Table verticalSpacing="sm" horizontalSpacing="md" highlightOnHover>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Matrícula</Table.Th>
                  <Table.Th>Vehículo</Table.Th>
                  <Table.Th style={{ minWidth: 100 }}>Régimen</Table.Th>
                  <Table.Th className="num">Cuota o letra/mes</Table.Th>
                  <Table.Th>Antigüedad</Table.Th>
                  <Table.Th className="num">Último km</Table.Th>
                  <Table.Th className="num">Km este mes</Table.Th>
                  <Table.Th>Próximo vencimiento</Table.Th>
                  <Table.Th w={50} />
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {items.map((v) => (
                  <Table.Tr key={v.id} className="clickable-row" onClick={() => setEditing(v)} style={{ opacity: v.active ? 1 : 0.55 }}>
                    <Table.Td>
                      <Text fw={600} ff="monospace">
                        {v.plate}
                      </Text>
                      {!v.active && (
                        <Badge size="xs" color="gray" variant="outline">
                          Retirado{v.deactivatedOn ? ` el ${fmtDate(v.deactivatedOn)}` : ""}
                        </Badge>
                      )}
                    </Table.Td>
                    <Table.Td>
                      <Text size="sm">{[v.brand, v.model].filter(Boolean).join(" ") || "—"}</Text>
                      <Text size="xs" c="dimmed">
                        {KIND_LABEL[v.kind]} · {FUEL_LABEL[v.fuelType]}
                      </Text>
                    </Table.Td>
                    <Table.Td>
                      <Badge variant="light" color={OWNERSHIP[v.ownership].color} miw={84}>
                        {OWNERSHIP[v.ownership].label}
                      </Badge>
                      {v.ownership === "propio" && v.monthlyCostCents != null && (
                        <Text size="xs" c="dimmed" mt={2}>
                          Financiado{v.contractEnd ? ` hasta ${fmtDate(v.contractEnd)}` : ""}
                        </Text>
                      )}
                    </Table.Td>
                    <Table.Td className="num">{fmtEuros(v.monthlyCostCents)}</Table.Td>
                    <Table.Td>
                      <Text size="sm">{ageFrom(v.registrationDate)}</Text>
                    </Table.Td>
                    <Table.Td className="num">
                      <Text size="sm">{fmtKm(v.lastKm)}</Text>
                      <Text size="xs" c="dimmed">
                        {v.lastReadingDate ? fmtDate(v.lastReadingDate) : "sin lecturas"}
                      </Text>
                    </Table.Td>
                    <Table.Td className="num">{fmtKm(v.kmThisMonth)}</Table.Td>
                    <Table.Td>
                      <DueCell v={v} />
                    </Table.Td>
                    {/* El menú (y su desplegable, que React propaga aunque esté en un portal) no abre la ficha. */}
                    <Table.Td onClick={(ev) => ev.stopPropagation()}>
                      <Menu position="bottom-end" withinPortal>
                        <Menu.Target>
                          <ActionIcon variant="subtle" color="gray" aria-label="Acciones">
                            <IconDots size={18} />
                          </ActionIcon>
                        </Menu.Target>
                        <Menu.Dropdown>
                          <Menu.Item leftSection={<IconPencil size={16} />} onClick={() => setEditing(v)}>
                            Editar
                          </Menu.Item>
                          <Menu.Item leftSection={<IconHistory size={16} />} onClick={() => setHistory(v)}>
                            Historial de km
                          </Menu.Item>
                          {v.active && (
                            <Menu.Item leftSection={<IconRotate2 size={16} />} onClick={() => setResetting(v)}>
                              Reiniciar cuentakilómetros
                            </Menu.Item>
                          )}
                          <Menu.Item
                            leftSection={<IconFileDescription size={16} />}
                            onClick={() => onNavigate("documentos", { vehicleId: v.id })}
                          >
                            Documentos
                          </Menu.Item>
                          <Menu.Divider />
                          <Menu.Item
                            color={v.active ? "red" : undefined}
                            leftSection={v.active ? <IconArchive size={16} /> : <IconArchiveOff size={16} />}
                            onClick={() => toggleActive(v)}
                          >
                            {v.active ? "Retirar de la flota" : "Volver a la flota"}
                          </Menu.Item>
                        </Menu.Dropdown>
                      </Menu>
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        )}
      </Card>

      <Modal
        opened={editing !== null}
        onClose={() => setEditing(null)}
        title={<Text fw={600} size="lg">{editing === "new" ? "Nuevo vehículo" : `Editar ${editing?.plate ?? ""}`}</Text>}
        size="xl"
      >
        {editing !== null && (
          <VehicleForm
            vehicle={editing === "new" ? null : editing}
            onCancel={() => setEditing(null)}
            onSaved={() => {
              notifications.show({
                color: "teal",
                message: editing === "new" ? "Vehículo dado de alta" : "Cambios guardados",
              });
              setEditing(null);
              load();
            }}
          />
        )}
      </Modal>

      <ArchiveModal
        opened={retiring !== null}
        title={`Retirar ${retiring?.plate ?? ""} de la flota`}
        explanation="Deja de aparecer en el día a día y deja de contar su coste desde esa fecha. Su historial de km, combustible y gastos se conserva, y su equipo se cierra."
        dateLabel="Último día en la flota"
        confirmLabel="Retirar de la flota"
        onClose={() => setRetiring(null)}
        onConfirm={async (date) => {
          if (!retiring) return;
          await api.setVehicleActive(retiring.id, false, date);
          notifications.show({ color: "teal", message: `${retiring.plate} retirado de la flota` });
          load();
        }}
      />

      <Drawer
        opened={history !== null}
        onClose={() => setHistory(null)}
        position="right"
        size="md"
        title={<Text fw={600} size="lg">Historial de km · {history?.plate}</Text>}
      >
        {history && <VehicleHistory vehicleId={history.id} onChanged={load} />}
      </Drawer>
      <OdometerResetModal vehicle={resetting} onClose={() => setResetting(null)} onDone={load} />
    </Stack>
  );
}

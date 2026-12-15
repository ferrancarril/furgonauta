import { useCallback, useEffect, useState } from "react";
import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Card,
  Group,
  Loader,
  Menu,
  Modal,
  Stack,
  Switch,
  Table,
  Tabs,
  Text,
  Title,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { IconArchive, IconArchiveOff, IconDots, IconFileDescription, IconFileEuro, IconPencil, IconPlus, IconUsers } from "@tabler/icons-react";
import dayjs from "dayjs";

import { api, errorMessage, type EmployeeListItem } from "../api";
import type { NavIntent, Page } from "../App";
import ArchiveModal from "../components/ArchiveModal";
import EmployeeForm from "../components/EmployeeForm";
import PayrollSheet from "../components/PayrollSheet";
import { fmtDate, fmtEuros } from "../lib/format";
import { ABSENCE_COLOR, ABSENCE_LABEL, CONTRACT_LABEL, ROLE_LABEL } from "../lib/labels";

/** El documento (carnet, CAP, tarjeta) que caduca antes. */
function nextDocument(e: EmployeeListItem): { label: string; date: string } | null {
  const docs = [
    { label: "Carnet", date: e.licenseExpiry },
    { label: "CAP", date: e.capExpiry },
    { label: "Tarjeta tacógrafo", date: e.tachographCardExpiry },
  ].filter((d): d is { label: string; date: string } => !!d.date);
  docs.sort((a, b) => a.date.localeCompare(b.date));
  return docs[0] ?? null;
}

function DocCell({ e }: { e: EmployeeListItem }) {
  const doc = nextDocument(e);
  if (!doc) return <Text size="sm" c="dimmed">—</Text>;
  const days = dayjs(doc.date).diff(dayjs().startOf("day"), "day");
  const color = days < 0 ? "red" : days <= 30 ? "orange" : undefined;
  return (
    <div>
      <Text size="sm" c={color} fw={color ? 600 : undefined}>
        {doc.label} · {fmtDate(doc.date)}
      </Text>
      <Text size="xs" c="dimmed">
        {days < 0 ? `caducado hace ${-days} días` : `en ${days} días`}
      </Text>
    </div>
  );
}

function Staff({ intent, onNavigate }: { intent?: NavIntent; onNavigate: (p: Page, i?: NavIntent) => void }) {
  const [items, setItems] = useState<EmployeeListItem[] | null>(null);
  const [showInactive, setShowInactive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<EmployeeListItem | "new" | null>(null);
  const [archiving, setArchiving] = useState<EmployeeListItem | null>(null);

  const load = useCallback(() => {
    api.listEmployees(showInactive).then(setItems).catch((e) => setError(errorMessage(e)));
  }, [showInactive]);

  useEffect(load, [load]);

  // Desde un aviso de Inicio se abre directamente la ficha del trabajador (o un alta nueva).
  const [intentDone, setIntentDone] = useState(false);
  useEffect(() => {
    if (intentDone || !items || !intent) return;
    if (intent.action === "new") setEditing("new");
    const target = intent.employeeId != null ? items.find((e) => e.id === intent.employeeId) : undefined;
    if (target) setEditing(target);
    setIntentDone(true);
  }, [intent, items, intentDone]);

  async function toggleActive(e: EmployeeListItem) {
    if (e.active) {
      setArchiving(e);
      return;
    }
    try {
      await api.setEmployeeActive(e.id, true);
      notifications.show({ color: "teal", message: `${e.name} vuelve a la plantilla` });
      load();
    } catch (err) {
      notifications.show({ color: "red", message: errorMessage(err) });
    }
  }

  const monthlyTotal = (items ?? []).filter((e) => e.active).reduce((s, e) => s + (e.monthlyCostCents ?? 0), 0);

  return (
    <Stack gap="md">
      <Group justify="space-between">
        <Text size="sm" c="dimmed" data-tour="trabajadores-resumen">
          {items ? `${items.filter((e) => e.active).length} trabajadores activos · coste habitual ${fmtEuros(monthlyTotal)}/mes` : " "}
        </Text>
        <Group>
          <Switch
            wrapperProps={{ "data-tour": "trabajadores-archivados" }}
            label="Mostrar archivados"
            checked={showInactive}
            onChange={(e) => setShowInactive(e.currentTarget.checked)}
          />
          <Button data-tour="trabajadores-nuevo" leftSection={<IconPlus size={18} />} onClick={() => setEditing("new")}>
            Añadir trabajador
          </Button>
        </Group>
      </Group>

      {error && <Alert color="red">{error}</Alert>}

      <Card withBorder padding={0} data-tour="trabajadores-lista">
        {items === null ? (
          <Group p="xl" justify="center">
            <Loader />
          </Group>
        ) : items.length === 0 ? (
          <Stack align="center" p="xl" gap="xs">
            <IconUsers size={40} stroke={1.2} color="var(--mantine-color-dimmed)" />
            <Text c="dimmed">Todavía no hay trabajadores.</Text>
            <Button variant="light" onClick={() => setEditing("new")}>
              Dar de alta el primero
            </Button>
          </Stack>
        ) : (
          <Table.ScrollContainer minWidth={1050}>
            <Table verticalSpacing="sm" horizontalSpacing="md" highlightOnHover>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Nombre</Table.Th>
                  <Table.Th>Contrato</Table.Th>
                  <Table.Th>Hoy</Table.Th>
                  <Table.Th className="num">Coste/mes</Table.Th>
                  <Table.Th className="num">Vacaciones</Table.Th>
                  <Table.Th>Próximo documento</Table.Th>
                  <Table.Th className="num">Efectivo</Table.Th>
                  <Table.Th w={50} />
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {items.map((e) => (
                  <Table.Tr key={e.id} className="clickable-row" onClick={() => setEditing(e)} style={{ opacity: e.active ? 1 : 0.55 }}>
                    <Table.Td>
                      <Text fw={600} size="sm" style={{ whiteSpace: "nowrap" }}>
                        {e.name}
                      </Text>
                      <Text size="xs" c="dimmed">
                        {ROLE_LABEL[e.role]}
                        {e.licenseTypes ? ` · ${e.licenseTypes}` : ""}
                        {!e.active && ` · archivado${e.deactivatedOn ? ` (dejó la empresa el ${fmtDate(e.deactivatedOn)})` : ""}`}
                      </Text>
                    </Table.Td>
                    <Table.Td>
                      <Text size="sm">{e.contractType ? CONTRACT_LABEL[e.contractType] : "—"}</Text>
                      <Text size="xs" c="dimmed">
                        {e.hireDate ? `desde ${fmtDate(e.hireDate)}` : ""}
                        {e.contractEnd ? ` · hasta ${fmtDate(e.contractEnd)}` : ""}
                      </Text>
                    </Table.Td>
                    <Table.Td>
                      {e.absentToday ? (
                        <Badge variant="light" color={ABSENCE_COLOR[e.absentToday]}>
                          {ABSENCE_LABEL[e.absentToday]}
                        </Badge>
                      ) : e.teamPlate ? (
                        <Text size="sm" ff="monospace" fw={600}>
                          {e.teamPlate}
                        </Text>
                      ) : (
                        <Text size="sm" c="dimmed">
                          Sin equipo
                        </Text>
                      )}
                    </Table.Td>
                    <Table.Td className="num">{fmtEuros(e.monthlyCostCents)}</Table.Td>
                    <Table.Td className="num">
                      <Text size="sm" c={e.vacationDaysLeft < 0 ? "red" : undefined}>
                        {e.vacationDaysLeft} de {e.vacationDaysPerYear} días
                      </Text>
                    </Table.Td>
                    <Table.Td>
                      <DocCell e={e} />
                    </Table.Td>
                    <Table.Td className="num">
                      <Text size="sm" c={e.cashBalanceCents === 0 ? "dimmed" : undefined}>
                        {e.cashBalanceCents < 0 ? `Se le deben ${fmtEuros(-e.cashBalanceCents)}` : fmtEuros(e.cashBalanceCents)}
                      </Text>
                    </Table.Td>
                    <Table.Td onClick={(ev) => ev.stopPropagation()}>
                      <Menu position="bottom-end" withinPortal>
                        <Menu.Target>
                          <ActionIcon variant="subtle" color="gray" aria-label="Acciones">
                            <IconDots size={18} />
                          </ActionIcon>
                        </Menu.Target>
                        <Menu.Dropdown>
                          <Menu.Item leftSection={<IconPencil size={16} />} onClick={() => setEditing(e)}>
                            Editar ficha
                          </Menu.Item>
                          <Menu.Item
                            leftSection={<IconFileDescription size={16} />}
                            onClick={() => onNavigate("documentos", { employeeId: e.id })}
                          >
                            Documentos
                          </Menu.Item>
                          <Menu.Divider />
                          <Menu.Item
                            color={e.active ? "red" : undefined}
                            leftSection={e.active ? <IconArchive size={16} /> : <IconArchiveOff size={16} />}
                            onClick={() => toggleActive(e)}
                          >
                            {e.active ? "Ya no trabaja aquí (archivar)" : "Volver a la plantilla"}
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

      <ArchiveModal
        opened={archiving !== null}
        title={`${archiving?.name ?? ""} ya no trabaja aquí`}
        explanation="Se archiva: deja de salir en el día a día y su coste deja de contar desde esa fecha. Se conservan sus nóminas, ausencias y movimientos, y se cierra su equipo."
        dateLabel="Último día en la empresa"
        confirmLabel="Archivar"
        onClose={() => setArchiving(null)}
        onConfirm={async (date) => {
          if (!archiving) return;
          await api.setEmployeeActive(archiving.id, false, date);
          notifications.show({ color: "teal", message: `${archiving.name} archivado` });
          load();
        }}
      />

      <Modal
        opened={editing !== null}
        onClose={() => setEditing(null)}
        title={<Text fw={600} size="lg">{editing === "new" ? "Nuevo trabajador" : `Ficha de ${editing?.name ?? ""}`}</Text>}
        size="xl"
      >
        {editing !== null && (
          <EmployeeForm
            employee={editing === "new" ? null : editing}
            onCancel={() => setEditing(null)}
            onSaved={() => {
              notifications.show({ color: "teal", message: editing === "new" ? "Trabajador dado de alta" : "Cambios guardados" });
              setEditing(null);
              load();
            }}
          />
        )}
      </Modal>
    </Stack>
  );
}

export default function EmployeesPage({
  intent,
  onNavigate,
}: {
  intent?: NavIntent;
  onNavigate: (p: Page, i?: NavIntent) => void;
}) {
  return (
    <Stack gap="lg">
      <div data-tour="trabajadores-cabecera">
        <Title order={2}>Trabajadores</Title>
        <Text c="dimmed">Plantilla, contratos, documentos y coste de las nóminas.</Text>
      </div>
      <Tabs defaultValue={intent?.tab ?? "plantilla"} keepMounted={false}>
        <Tabs.List data-tour="trabajadores-pestanas">
          <Tabs.Tab data-tour="trabajadores-tab-plantilla" value="plantilla" leftSection={<IconUsers size={16} />}>
            Plantilla
          </Tabs.Tab>
          <Tabs.Tab data-tour="trabajadores-tab-nominas" value="nominas" leftSection={<IconFileEuro size={16} />}>
            Nóminas
          </Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="plantilla" pt="md">
          <Staff intent={intent} onNavigate={onNavigate} />
        </Tabs.Panel>
        <Tabs.Panel value="nominas" pt="md">
          <PayrollSheet />
        </Tabs.Panel>
      </Tabs>
    </Stack>
  );
}

import { useState } from "react";
import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Card,
  Group,
  Menu,
  Modal,
  Select,
  SimpleGrid,
  Stack,
  Table,
  Text,
  TextInput,
  Textarea,
  Title,
} from "@mantine/core";
import { DateInput } from "@mantine/dates";
import { useForm } from "@mantine/form";
import { notifications } from "@mantine/notifications";
import { IconDots, IconPencil, IconPlus, IconTrash, IconUsersGroup, IconX } from "@tabler/icons-react";

import {
  api,
  errorMessage,
  type EmployeeListItem,
  type SpecialJob,
  type SpecialJobInput,
  type Team,
  type VehicleListItem,
} from "../api";
import { fmtDate, todayIso } from "../lib/format";
import { vehiclesOn } from "../lib/teams";
import { deleteWithUndo } from "../lib/undo";
import { CreatableMultiSelect, CreatableSelect } from "./CreatableSelect";

interface VehicleRow {
  vehicleId: string | null;
  driverId: string | null;
}

interface FormValues {
  name: string;
  startDate: string | null;
  endDate: string | null;
  people: string[];
  vehicles: VehicleRow[];
  notes: string;
}

function JobForm({
  job,
  teams,
  vehicles,
  employees,
  onSaved,
  onCancel,
  onCreated,
}: {
  job: SpecialJob | null;
  teams: Team[];
  vehicles: VehicleListItem[];
  employees: EmployeeListItem[];
  onSaved: () => void;
  onCancel: () => void;
  /** Tras dar de alta algo desde una de sus listas, para que la pantalla las recargue. */
  onCreated?: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const form = useForm<FormValues>({
    initialValues: {
      name: job?.name ?? "",
      startDate: job?.startDate ?? todayIso(),
      endDate: job?.endDate ?? todayIso(),
      people: job?.people.map((p) => String(p.employeeId)) ?? [],
      vehicles: job?.vehicles.map((v) => ({
        vehicleId: String(v.vehicleId),
        driverId: v.driverId != null ? String(v.driverId) : null,
      })) ?? [],
      notes: job?.notes ?? "",
    },
    validate: {
      name: (v) => (v.trim() ? null : "Ponle un nombre (p. ej. «Mudanza de oficinas»)"),
      startDate: (v) => (v ? null : "Indica el primer día"),
      endDate: (v, values) => (!v ? "Indica el último día" : values.startDate && v < values.startDate ? "Es anterior al primer día" : null),
      people: (v, values) => (v.length || values.vehicles.some((x) => x.driverId) ? null : "Elige quién participa"),
    },
  });
  const v = form.values;

  // Las listas solo traen a los que siguen; un trabajo antiguo puede tener a alguien que ya se fue.
  const peopleOptions = [
    ...employees.map((e) => ({ value: String(e.id), label: e.name })),
    ...(job?.people ?? [])
      .filter((p) => !employees.some((e) => e.id === p.employeeId))
      .map((p) => ({ value: String(p.employeeId), label: `${p.name} (ya no está)` })),
  ];
  const vehicleOptions = [
    ...vehicles.map((x) => ({ value: String(x.id), label: x.plate })),
    ...(job?.vehicles ?? [])
      .filter((x) => !vehicles.some((y) => y.id === x.vehicleId))
      .map((x) => ({ value: String(x.vehicleId), label: `${x.plate} (retirado)` })),
  ];
  const chosenPeople = peopleOptions.filter((p) => v.people.includes(p.value));

  /** Añade de golpe un equipo habitual: su vehículo con su conductor, y su ayudante. */
  function addTeam(teamId: string | null) {
    const t = teams.find((x) => String(x.id) === teamId);
    if (!t) return;
    const people = new Set(v.people);
    people.add(String(t.driverId));
    if (t.helperId != null) people.add(String(t.helperId));
    form.setFieldValue("people", [...people]);
    if (!v.vehicles.some((x) => x.vehicleId === String(t.vehicleId))) {
      form.setFieldValue("vehicles", [...v.vehicles, { vehicleId: String(t.vehicleId), driverId: String(t.driverId) }]);
    }
  }

  async function save(values: FormValues) {
    setSaving(true);
    setError(null);
    const input: SpecialJobInput = {
      name: values.name,
      startDate: values.startDate!,
      endDate: values.endDate!,
      people: values.people.map(Number),
      vehicles: values.vehicles
        .filter((x) => x.vehicleId)
        .map((x) => ({ vehicleId: Number(x.vehicleId), driverId: x.driverId ? Number(x.driverId) : null })),
      notes: values.notes || null,
    };
    try {
      if (job) await api.updateSpecialJob(job.id, input);
      else await api.createSpecialJob(input);
      onSaved();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  // Los equipos que trabajan el primer día del trabajo (uno por vehículo, con las sustituciones).
  const currentTeams = [...vehiclesOn(teams, v.startDate ?? todayIso()).values()];

  return (
    <form onSubmit={form.onSubmit(save)}>
      <Stack>
        <TextInput
          label="Nombre del trabajo"
          placeholder="Mudanza de oficinas, semana de rebajas…"
          required
          data-autofocus
          {...form.getInputProps("name")}
        />
        <SimpleGrid cols={2}>
          <DateInput label="Primer día" valueFormat="DD/MM/YYYY" required {...form.getInputProps("startDate")} />
          <DateInput
            label="Último día"
            valueFormat="DD/MM/YYYY"
            required
            minDate={v.startDate ?? undefined}
            {...form.getInputProps("endDate")}
          />
        </SimpleGrid>

        {currentTeams.length > 0 && (
          <Select
            label="Añadir un equipo completo"
            description="Para que trabajen juntos varios equipos: añade cada uno y ajusta lo que haga falta"
            placeholder="Elige un equipo…"
            data={currentTeams.map((t) => ({
              value: String(t.id),
              label: `${t.plate} · ${t.driverName}${t.helperName ? ` y ${t.helperName}` : ""}`,
            }))}
            value={null}
            onChange={addTeam}
            clearable
          />
        )}

        <CreatableMultiSelect create="trabajador" onCreated={onCreated}
          wrapperProps={{ "data-tour": "equipos-trabajo-personas" }}
          label="Personas"
          description="Todas las que van, conductores incluidos. Esos días no cuentan en su equipo habitual."
          data={peopleOptions}
          searchable
          {...form.getInputProps("people")}
        />

        <div data-tour="equipos-trabajo-vehiculos">
          <Text size="sm" fw={500}>
            Vehículos
          </Text>
          <Text size="xs" c="dimmed" mb={6}>
            Opcional. Indica quién conduce cada uno para saber quién lo llevaba (por ejemplo, si llega una multa).
          </Text>
          <Stack gap="xs">
            {v.vehicles.map((row, i) => (
              <Group key={i} gap="xs" wrap="nowrap" align="flex-end">
                <CreatableSelect create="vehiculo" onCreated={onCreated}
                  aria-label="Vehículo"
                  placeholder="Vehículo"
                  data={vehicleOptions.filter((o) => o.value === row.vehicleId || !v.vehicles.some((x) => x.vehicleId === o.value))}
                  searchable
                  style={{ flex: 1 }}
                  {...form.getInputProps(`vehicles.${i}.vehicleId`)}
                />
                <Select
                  aria-label="Conductor"
                  placeholder="Conductor"
                  data={chosenPeople}
                  clearable
                  style={{ flex: 1 }}
                  nothingFoundMessage="Elige antes las personas"
                  {...form.getInputProps(`vehicles.${i}.driverId`)}
                />
                <ActionIcon variant="subtle" color="gray" onClick={() => form.removeListItem("vehicles", i)} aria-label="Quitar vehículo" mb={4}>
                  <IconX size={16} />
                </ActionIcon>
              </Group>
            ))}
            <Button
              variant="light"
              size="compact-sm"
              leftSection={<IconPlus size={14} />}
              onClick={() => form.insertListItem("vehicles", { vehicleId: null, driverId: null })}
              style={{ alignSelf: "flex-start" }}
            >
              Añadir vehículo
            </Button>
          </Stack>
        </div>

        <Textarea label="Notas" autosize minRows={1} placeholder="Cliente, dirección, material necesario…" {...form.getInputProps("notes")} />
        {error && (
          <Alert color="red" title="No se ha guardado">
            {error}
          </Alert>
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={onCancel} data-tour="formulario-cancelar">
            Cancelar
          </Button>
          <Button type="submit" loading={saving}>
            {job ? "Guardar cambios" : "Guardar"}
          </Button>
        </Group>
      </Stack>
    </form>
  );
}

/** Lista de trabajos especiales con su formulario. */
export default function SpecialJobs({
  jobs,
  teams,
  vehicles,
  employees,
  onChanged,
}: {
  jobs: SpecialJob[];
  teams: Team[];
  vehicles: VehicleListItem[];
  employees: EmployeeListItem[];
  onChanged: () => void;
}) {
  const [modal, setModal] = useState<{ job: SpecialJob | null } | null>(null);
  const today = todayIso();

  async function remove(j: SpecialJob) {
    await deleteWithUndo(() => api.deleteSpecialJob(j.id), "Trabajo especial", onChanged);
  }

  return (
    <Stack gap="sm" data-tour="equipos-trabajos">
      <Group justify="space-between" align="flex-end">
        <div>
          <Title order={3}>Trabajos especiales</Title>
          <Text c="dimmed" size="sm">
            Un grupo distinto para una entrega especial o una semana concreta, o varios equipos que trabajan juntos. Los
            equipos habituales no se tocan.
          </Text>
        </div>
        <Button data-tour="equipos-nuevo-trabajo" variant="light" leftSection={<IconUsersGroup size={18} />} onClick={() => setModal({ job: null })}>
          Nuevo trabajo especial
        </Button>
      </Group>

      <Card withBorder padding={0}>
        {jobs.length === 0 ? (
          <Text p="lg" c="dimmed" ta="center" size="sm">
            No hay trabajos especiales previstos.
          </Text>
        ) : (
          <Table verticalSpacing="sm" horizontalSpacing="md" highlightOnHover>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Trabajo</Table.Th>
                <Table.Th>Fechas</Table.Th>
                <Table.Th>Vehículos</Table.Th>
                <Table.Th>Personas</Table.Th>
                <Table.Th w={50} />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {jobs.map((j) => {
                const past = j.endDate < today;
                return (
                  <Table.Tr key={j.id} className="clickable-row" onClick={() => setModal({ job: j })} style={{ opacity: past ? 0.6 : 1 }}>
                    <Table.Td>
                      <Text fw={600} size="sm">
                        {j.name}
                      </Text>
                      {j.notes && (
                        <Text size="xs" c="dimmed">
                          {j.notes}
                        </Text>
                      )}
                    </Table.Td>
                    <Table.Td>
                      <Text size="sm">
                        {j.startDate === j.endDate ? fmtDate(j.startDate) : `${fmtDate(j.startDate)} – ${fmtDate(j.endDate)}`}
                      </Text>
                      {j.startDate <= today && !past && (
                        <Badge size="xs" color="teal" variant="light">
                          En curso
                        </Badge>
                      )}
                      {j.startDate > today && (
                        <Badge size="xs" variant="light">
                          Próximo
                        </Badge>
                      )}
                    </Table.Td>
                    <Table.Td>
                      {j.vehicles.length === 0 ? (
                        <Text size="sm" c="dimmed">
                          —
                        </Text>
                      ) : (
                        j.vehicles.map((x) => (
                          <Text key={x.vehicleId} size="sm">
                            <Text span ff="monospace" fw={600}>
                              {x.plate}
                            </Text>
                            {x.driverName ? ` · ${x.driverName}` : ""}
                          </Text>
                        ))
                      )}
                    </Table.Td>
                    <Table.Td>
                      <Text size="sm">{j.people.map((p) => p.name).join(", ")}</Text>
                    </Table.Td>
                    <Table.Td onClick={(ev) => ev.stopPropagation()}>
                      <Menu position="bottom-end" withinPortal>
                        <Menu.Target>
                          <ActionIcon variant="subtle" color="gray" aria-label="Acciones">
                            <IconDots size={18} />
                          </ActionIcon>
                        </Menu.Target>
                        <Menu.Dropdown>
                          <Menu.Item leftSection={<IconPencil size={16} />} onClick={() => setModal({ job: j })}>
                            Editar
                          </Menu.Item>
                          <Menu.Divider />
                          <Menu.Item color="red" leftSection={<IconTrash size={16} />} onClick={() => remove(j)}>
                            Borrar
                          </Menu.Item>
                        </Menu.Dropdown>
                      </Menu>
                    </Table.Td>
                  </Table.Tr>
                );
              })}
            </Table.Tbody>
          </Table>
        )}
      </Card>

      <Modal
        opened={modal !== null}
        onClose={() => setModal(null)}
        size="lg"
        title={<Text fw={600} size="lg">{modal?.job ? modal.job.name : "Nuevo trabajo especial"}</Text>}
      >
        {modal && (
          <JobForm
            onCreated={onChanged}
            job={modal.job}
            teams={teams}
            vehicles={vehicles}
            employees={employees}
            onCancel={() => setModal(null)}
            onSaved={() => {
              notifications.show({ color: "teal", message: "Trabajo especial guardado" });
              setModal(null);
              onChanged();
            }}
          />
        )}
      </Modal>
    </Stack>
  );
}

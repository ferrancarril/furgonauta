import { useCallback, useEffect, useMemo, useState } from "react";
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
  Select,
  SimpleGrid,
  Stack,
  Switch,
  Table,
  Text,
  TextInput,
  Title,
} from "@mantine/core";
import { DateInput } from "@mantine/dates";
import { useForm } from "@mantine/form";
import { notifications } from "@mantine/notifications";
import { IconDots, IconFlagCheck, IconPencil, IconPlus, IconTrash, IconTruck, IconUser } from "@tabler/icons-react";

import {
  api,
  errorMessage,
  type EmployeeListItem,
  type SpecialJob,
  type Team,
  type TeamInput,
  type VehicleListItem,
} from "../api";
import SpecialJobs from "../components/SpecialJobs";
import { fmtDate, todayIso } from "../lib/format";
import { deleteWithUndo } from "../lib/undo";

interface FormValues {
  vehicleId: string | null;
  driverId: string | null;
  helperId: string | null;
  startDate: string | null;
  endDate: string | null;
  notes: string;
}

function TeamForm({
  team,
  vehicleId,
  vehicles,
  employees,
  onSaved,
  onCancel,
}: {
  team: Team | null;
  vehicleId?: number;
  vehicles: VehicleListItem[];
  employees: EmployeeListItem[];
  onSaved: () => void;
  onCancel: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const form = useForm<FormValues>({
    initialValues: {
      vehicleId: team ? String(team.vehicleId) : vehicleId != null ? String(vehicleId) : null,
      driverId: team ? String(team.driverId) : null,
      helperId: team?.helperId != null ? String(team.helperId) : null,
      startDate: team?.startDate ?? todayIso(),
      endDate: team?.endDate ?? null,
      notes: team?.notes ?? "",
    },
    validate: {
      vehicleId: (v) => (v ? null : "Elige el vehículo"),
      driverId: (v) => (v ? null : "Elige el conductor"),
      helperId: (v, values) => (v && v === values.driverId ? "No puede ser el conductor" : null),
      startDate: (v) => (v ? null : "Indica desde cuándo"),
    },
  });

  const people = employees
    .filter((e) => e.active)
    .map((e) => ({ value: String(e.id), label: e.teamPlate ? `${e.name} (ahora en ${e.teamPlate})` : e.name }));

  async function submit(v: FormValues) {
    setSaving(true);
    setError(null);
    const input: TeamInput = {
      vehicleId: Number(v.vehicleId),
      driverId: Number(v.driverId),
      helperId: v.helperId ? Number(v.helperId) : null,
      startDate: v.startDate!,
      endDate: v.endDate,
      notes: v.notes || null,
    };
    try {
      if (team) await api.updateTeam(team.id, input);
      else await api.createTeam(input);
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
        <Select
          label="Vehículo"
          data={vehicles.filter((x) => x.active).map((x) => ({ value: String(x.id), label: x.plate }))}
          searchable
          required
          {...form.getInputProps("vehicleId")}
        />
        <SimpleGrid cols={2}>
          <Select label="Conductor" data={people} searchable required {...form.getInputProps("driverId")} />
          <Select label="Ayudante" data={people} searchable clearable {...form.getInputProps("helperId")} />
        </SimpleGrid>
        <SimpleGrid cols={2}>
          <DateInput label="Desde" valueFormat="DD/MM/YYYY" required {...form.getInputProps("startDate")} />
          <DateInput
            label="Hasta"
            description={team ? "Vacío si sigue vigente" : "Vacío si sigue vigente. Con fecha es una sustitución: el equipo de siempre vuelve al día siguiente"}
            valueFormat="DD/MM/YYYY"
            clearable
            {...form.getInputProps("endDate")}
          />
        </SimpleGrid>
        <TextInput label="Notas" {...form.getInputProps("notes")} />
        {!team && (
          <Text size="xs" c="dimmed">
            Si el vehículo o alguna de estas personas estaba en otro equipo, ese equipo se cierra el día anterior.
          </Text>
        )}
        {error && <Alert color="red">{error}</Alert>}
        <Group justify="flex-end">
          <Button variant="default" onClick={onCancel}>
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

export default function TeamsPage() {
  const [teams, setTeams] = useState<Team[] | null>(null);
  const [jobs, setJobs] = useState<SpecialJob[]>([]);
  const [vehicles, setVehicles] = useState<VehicleListItem[]>([]);
  const [employees, setEmployees] = useState<EmployeeListItem[]>([]);
  const [showPast, setShowPast] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [modal, setModal] = useState<{ team: Team | null; vehicleId?: number } | null>(null);
  const [ending, setEnding] = useState<{ team: Team; date: string | null } | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [t, v, e, j] = await Promise.all([
        api.listTeams(showPast),
        api.listVehicles(false),
        api.listEmployees(false),
        api.listSpecialJobs(showPast),
      ]);
      setTeams(t);
      setJobs(j);
      setVehicles(v);
      setEmployees(e);
    } catch (err) {
      setError(errorMessage(err));
    }
  }, [showPast]);

  useEffect(() => {
    load();
  }, [load]);

  const today = todayIso();
  const isCurrent = (t: Team) => t.startDate <= today && (t.endDate == null || t.endDate >= today);
  const current = useMemo(() => (teams ?? []).filter(isCurrent), [teams, today]);
  // Quién y qué está hoy en un trabajo especial (cuenta como ocupado).
  const jobsToday = jobs.filter((j) => j.startDate <= today && j.endDate >= today);
  const jobOfPerson = new Map(jobsToday.flatMap((j) => j.people.map((p) => [p.employeeId, j.name] as const)));
  const jobOfVehicle = new Map(jobsToday.flatMap((j) => j.vehicles.map((x) => [x.vehicleId, j.name] as const)));
  const vehiclesWithout = vehicles.filter((v) => !current.some((t) => t.vehicleId === v.id) && !jobOfVehicle.has(v.id));
  const peopleWithout = employees.filter(
    (e) =>
      (e.role === "conductor" || e.role === "ayudante") &&
      !jobOfPerson.has(e.id) &&
      !current.some((t) => t.driverId === e.id || t.helperId === e.id),
  );
  const absentById = new Map(employees.filter((e) => e.absentToday).map((e) => [e.id, e.absentToday]));

  async function endTeam() {
    if (!ending?.date) return;
    try {
      await api.endTeam(ending.team.id, ending.date);
      notifications.show({ color: "teal", message: `Equipo de ${ending.team.plate} terminado` });
      setEnding(null);
      load();
    } catch (e) {
      notifications.show({ color: "red", message: errorMessage(e) });
    }
  }

  async function remove(t: Team) {
    await deleteWithUndo(() => api.deleteTeam(t.id), "Equipo", load);
  }

  // Las marcas de «hoy» (ausente, en un trabajo especial) solo en los equipos que trabajan hoy.
  const person = (id: number | null, name: string | null, activeToday: boolean) => {
    if (id == null) return <Text size="sm" c="dimmed">—</Text>;
    const absent = activeToday ? absentById.get(id) : undefined;
    return (
      <Group gap={6} wrap="nowrap">
        <Text size="sm">{name}</Text>
        {absent && (
          <Badge size="xs" color="orange" variant="light">
            {absent === "vacaciones" ? "de vacaciones" : absent === "baja" ? "de baja" : "ausente"}
          </Badge>
        )}
        {activeToday && !absent && jobOfPerson.has(id) && (
          <Badge size="xs" color="grape" variant="light" tt="none">
            Hoy en «{jobOfPerson.get(id)}»
          </Badge>
        )}
      </Group>
    );
  };

  return (
    <Stack gap="lg">
      <Group justify="space-between" align="flex-end">
        <div>
          <Title order={2}>Equipos</Title>
          <Text c="dimmed">Quién va en cada vehículo. Sirve para saber quién conducía cada día.</Text>
        </div>
        <Group>
          <Switch label="Ver equipos anteriores" checked={showPast} onChange={(e) => setShowPast(e.currentTarget.checked)} />
          <Button leftSection={<IconPlus size={18} />} onClick={() => setModal({ team: null })}>
            Nuevo equipo
          </Button>
        </Group>
      </Group>

      {error && <Alert color="red">{error}</Alert>}

      {(vehiclesWithout.length > 0 || peopleWithout.length > 0) && teams && (
        <SimpleGrid cols={2}>
          <Card withBorder padding="md">
            <Group gap="xs" mb="xs">
              <IconTruck size={18} />
              <Text fw={600} size="sm">
                Vehículos sin equipo hoy ({vehiclesWithout.length})
              </Text>
            </Group>
            <Group gap={6}>
              {vehiclesWithout.length === 0 ? (
                <Text size="sm" c="dimmed">Todos tienen equipo.</Text>
              ) : (
                vehiclesWithout.map((v) => (
                  <Button key={v.id} size="compact-sm" variant="light" ff="monospace" onClick={() => setModal({ team: null, vehicleId: v.id })}>
                    {v.plate}
                  </Button>
                ))
              )}
            </Group>
          </Card>
          <Card withBorder padding="md">
            <Group gap="xs" mb="xs">
              <IconUser size={18} />
              <Text fw={600} size="sm">
                Conductores y ayudantes sin equipo ({peopleWithout.length})
              </Text>
            </Group>
            <Text size="sm" c={peopleWithout.length ? undefined : "dimmed"}>
              {peopleWithout.length ? peopleWithout.map((e) => e.name).join(", ") : "Todos tienen equipo."}
            </Text>
          </Card>
        </SimpleGrid>
      )}

      <Card withBorder padding={0}>
        {teams === null ? (
          <Group p="xl" justify="center">
            <Loader />
          </Group>
        ) : teams.length === 0 ? (
          <Text p="xl" c="dimmed" ta="center">
            Todavía no hay equipos. Crea el primero con «Nuevo equipo».
          </Text>
        ) : (
          <Table verticalSpacing="sm" horizontalSpacing="md" highlightOnHover>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Vehículo</Table.Th>
                <Table.Th>Conductor</Table.Th>
                <Table.Th>Ayudante</Table.Th>
                <Table.Th>Periodo</Table.Th>
                <Table.Th w={50} />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {teams.map((t) => (
                <Table.Tr key={t.id} style={{ opacity: isCurrent(t) ? 1 : 0.6 }}>
                  <Table.Td>
                    <Text fw={600} ff="monospace" size="sm">
                      {t.plate}
                    </Text>
                  </Table.Td>
                  <Table.Td>{person(t.driverId, t.driverName, isCurrent(t))}</Table.Td>
                  <Table.Td>{person(t.helperId, t.helperName, isCurrent(t))}</Table.Td>
                  <Table.Td>
                    <Text size="sm">
                      {t.endDate ? `${fmtDate(t.startDate)} – ${fmtDate(t.endDate)}` : `Desde ${fmtDate(t.startDate)}`}
                    </Text>
                    {t.startDate > today && (
                      <Badge size="xs" variant="light">
                        Próximo
                      </Badge>
                    )}
                  </Table.Td>
                  <Table.Td>
                    <Menu position="bottom-end" withinPortal>
                      <Menu.Target>
                        <ActionIcon variant="subtle" color="gray" aria-label="Acciones">
                          <IconDots size={18} />
                        </ActionIcon>
                      </Menu.Target>
                      <Menu.Dropdown>
                        <Menu.Item leftSection={<IconPencil size={16} />} onClick={() => setModal({ team: t })}>
                          Editar
                        </Menu.Item>
                        {t.endDate == null && (
                          <Menu.Item leftSection={<IconFlagCheck size={16} />} onClick={() => setEnding({ team: t, date: today })}>
                            Terminar equipo
                          </Menu.Item>
                        )}
                        <Menu.Divider />
                        <Menu.Item color="red" leftSection={<IconTrash size={16} />} onClick={() => remove(t)}>
                          Borrar (creado por error)
                        </Menu.Item>
                      </Menu.Dropdown>
                    </Menu>
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        )}
      </Card>

      {teams && <SpecialJobs jobs={jobs} teams={teams} vehicles={vehicles} employees={employees} onChanged={load} />}

      <Modal
        opened={modal !== null}
        onClose={() => setModal(null)}
        title={<Text fw={600} size="lg">{modal?.team ? `Equipo de ${modal.team.plate}` : "Nuevo equipo"}</Text>}
      >
        {modal && (
          <TeamForm
            team={modal.team}
            vehicleId={modal.vehicleId}
            vehicles={vehicles}
            employees={employees}
            onCancel={() => setModal(null)}
            onSaved={() => {
              notifications.show({ color: "teal", message: "Equipo guardado" });
              setModal(null);
              load();
            }}
          />
        )}
      </Modal>

      <Modal
        opened={ending !== null}
        onClose={() => setEnding(null)}
        title={<Text fw={600} size="lg">Terminar equipo de {ending?.team.plate}</Text>}
        size="sm"
      >
        <Stack>
          <DateInput
            label="Último día que trabajó junto"
            valueFormat="DD/MM/YYYY"
            value={ending?.date ?? null}
            minDate={ending?.team.startDate}
            onChange={(d) => ending && setEnding({ ...ending, date: d })}
          />
          <Group justify="flex-end">
            <Button variant="default" onClick={() => setEnding(null)}>
              Cancelar
            </Button>
            <Button onClick={endTeam} disabled={!ending?.date}>
              Terminar
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Stack>
  );
}

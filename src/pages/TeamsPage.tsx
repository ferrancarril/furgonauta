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
  SimpleGrid,
  Stack,
  Switch,
  Table,
  Text,
  TextInput,
  Title,
  Tooltip,
} from "@mantine/core";
import { DateInput } from "@mantine/dates";
import { useForm } from "@mantine/form";
import { notifications } from "@mantine/notifications";
import {
  IconArrowsExchange,
  IconDots,
  IconFlagCheck,
  IconPencil,
  IconPlus,
  IconTrash,
  IconTruck,
  IconUser,
} from "@tabler/icons-react";

import {
  api,
  errorMessage,
  type Absence,
  type EmployeeListItem,
  type Coverage,
  type DayPlan,
  type Gap,
  type SpecialJob,
  type Team,
  type TeamInput,
  type VehicleDay,
  type VehicleListItem,
} from "../api";
import SpecialJobs from "../components/SpecialJobs";
import { fmtDate, todayIso } from "../lib/format";
import { coveredBy, peopleOn, vehiclesOn } from "../lib/teams";
import { deleteWithUndo } from "../lib/undo";
import { CreatableSelect } from "../components/CreatableSelect";
import TeamGaps from "../components/TeamGaps";
import TeamPlan from "../components/TeamPlan";
import { ABSENCE_LABEL } from "../lib/labels";
import dayjs from "dayjs";

type Kind = Team["kind"];

interface FormValues {
  vehicleId: string | null;
  driverId: string | null;
  helperId: string | null;
  startDate: string | null;
  endDate: string | null;
  notes: string;
}

const period = (t: Team) => (t.endDate ? `${fmtDate(t.startDate)} – ${fmtDate(t.endDate)}` : `Desde ${fmtDate(t.startDate)}`);

function TeamForm({
  team,
  kind,
  vehicleId,
  prefill,
  free,
  absences,
  teams,
  vehicles,
  employees,
  onSaved,
  onCancel,
  onCreated,
}: {
  team: Team | null;
  kind: Kind;
  vehicleId?: number;
  /** Valores de partida (p. ej. al tapar una ausencia). */
  prefill?: Partial<FormValues>;
  /** Quién está libre esos días, para señalarlo en las listas. */
  free?: number[];
  absences: Absence[];
  teams: Team[];
  vehicles: VehicleListItem[];
  employees: EmployeeListItem[];
  onSaved: () => void;
  onCancel: () => void;
  /** Tras dar de alta algo desde una de sus listas, para que la pantalla las recargue. */
  onCreated?: () => void;
}) {
  const substitution = kind === "sustitucion";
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
      ...prefill,
    },
    validate: {
      vehicleId: (v) => (v ? null : "Elige el vehículo"),
      driverId: (v) => (v ? null : "Elige el conductor"),
      helperId: (v, values) => (v && v === values.driverId ? "No puede ser el conductor" : null),
      startDate: (v) => (v ? null : "Indica desde cuándo"),
      endDate: (v, values) =>
        substitution && !v
          ? "Indica el último día de la sustitución"
          : v && values.startDate && v < values.startDate
            ? "Es anterior al primer día"
            : null,
    },
  });

  // Dónde está cada persona el primer día elegido (sin contar este mismo equipo).
  const day = form.values.startDate ?? todayIso();
  const where = peopleOn(
    teams.filter((t) => t.id !== team?.id),
    day,
  );
  // Y quién falta esos días, para no poner de sustituto a alguien que tampoco está.
  const last = form.values.endDate ?? day;
  const away = new Map(
    absences.filter((a) => a.startDate <= last && a.endDate >= day).map((a) => [a.employeeId, ABSENCE_LABEL[a.kind].toLowerCase()]),
  );
  const people = employees
    .filter((e) => e.active)
    .map((e) => {
      const t = where.get(e.id);
      const notes = [
        away.has(e.id) ? `${away.get(e.id)} esos días` : null,
        t ? `${day === todayIso() ? "ahora" : "ese día"} en ${t.plate}` : null,
        !t && !away.has(e.id) && free?.includes(e.id) ? "libre esos días" : null,
      ].filter(Boolean);
      return { value: String(e.id), label: notes.length ? `${e.name} (${notes.join(", ")})` : e.name };
    })
    // Primero los libres, para tapar una ausencia.
    .sort((a, b) => Number(b.label.endsWith("(libre esos días)")) - Number(a.label.endsWith("(libre esos días)")));
  // Al editar un equipo antiguo puede haber alguien que ya no está.
  if (team) {
    for (const [id, name] of [
      [team.driverId, team.driverName],
      [team.helperId, team.helperName],
    ] as const) {
      if (id != null && !people.some((p) => p.value === String(id))) people.push({ value: String(id), label: `${name} (ya no está)` });
    }
  }
  // En una sustitución, quien se trae de otro vehículo deja ese vehículo sin él esos días.
  const leftBehind = substitution
    ? [form.values.driverId, form.values.helperId].flatMap((value) => {
        const t = value ? where.get(Number(value)) : undefined;
        if (!t || String(t.vehicleId) === form.values.vehicleId) return [];
        const name = employees.find((e) => String(e.id) === value)?.name ?? "";
        const role = t.driverId === Number(value) ? "conductor" : "ayudante";
        return [`${t.plate} se queda sin ${role} esos días, porque ${name} va en esta sustitución.`];
      })
    : [];
  const vehicleOptions = vehicles.filter((x) => x.active).map((x) => ({ value: String(x.id), label: x.plate }));
  if (team && !vehicleOptions.some((o) => o.value === String(team.vehicleId))) {
    vehicleOptions.push({ value: String(team.vehicleId), label: `${team.plate} (retirado)` });
  }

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
      kind,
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
        {substitution && !team && (
          <Text size="sm" c="dimmed" data-tour="equipos-sustitucion-explicacion">
            Para unos días concretos: vacaciones, una baja, un refuerzo… Los equipos de siempre no cambian. Esos días el
            vehículo y las personas que elijas salen de su equipo, y al terminar todo vuelve a estar como antes.
          </Text>
        )}
        <CreatableSelect create="vehiculo" onCreated={onCreated} label="Vehículo" data={vehicleOptions} searchable required {...form.getInputProps("vehicleId")} />
        <SimpleGrid cols={2} data-tour="equipos-form-personas">
          <CreatableSelect create="trabajador" onCreated={onCreated} label="Conductor" data={people} searchable required {...form.getInputProps("driverId")} />
          <CreatableSelect create="trabajador" onCreated={onCreated} label="Ayudante" data={people} searchable clearable {...form.getInputProps("helperId")} />
        </SimpleGrid>
        <SimpleGrid cols={2} data-tour="equipos-form-fechas">
          <DateInput label={substitution ? "Primer día" : "Desde"} valueFormat="DD/MM/YYYY" required {...form.getInputProps("startDate")} />
          <DateInput
            label={substitution ? "Último día" : "Hasta"}
            description={substitution ? undefined : "Vacío si sigue vigente"}
            valueFormat="DD/MM/YYYY"
            required={substitution}
            clearable={!substitution}
            minDate={form.values.startDate ?? undefined}
            {...form.getInputProps("endDate")}
          />
        </SimpleGrid>
        {leftBehind.length > 0 && (
          <Alert color="yellow" p="xs">
            {leftBehind.map((w) => (
              <Text key={w} size="sm">
                {w}
              </Text>
            ))}
          </Alert>
        )}
        <TextInput
          label="Notas"
          placeholder={substitution ? "Por ejemplo: vacaciones de Ana" : undefined}
          {...form.getInputProps("notes")}
        />
        {!team && !substitution && (
          <Text size="xs" c="dimmed" data-tour="equipos-form-aviso">
            Si el vehículo o alguna de estas personas estaba en otro equipo, ese equipo se cierra el día anterior. Para
            unos días sueltos usa «Nueva sustitución».
          </Text>
        )}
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

export default function TeamsPage() {
  const [teams, setTeams] = useState<Team[] | null>(null);
  const [jobs, setJobs] = useState<SpecialJob[]>([]);
  const [vehicles, setVehicles] = useState<VehicleListItem[]>([]);
  const [employees, setEmployees] = useState<EmployeeListItem[]>([]);
  const [showPast, setShowPast] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [modal, setModal] = useState<{
    team: Team | null;
    kind: Kind;
    vehicleId?: number;
    prefill?: Partial<FormValues>;
    free?: number[];
  } | null>(null);
  const [ending, setEnding] = useState<{ team: Team; date: string | null } | null>(null);
  const [coverage, setCoverage] = useState<Coverage | null>(null);
  const gaps = coverage?.gaps ?? null;
  const [horizon, setHorizon] = useState("60");
  const [absences, setAbsences] = useState<Absence[]>([]);

  const loadGaps = useCallback(async () => {
    const from = todayIso();
    try {
      const [g, a] = await Promise.all([
        api.teamCoverage(from, dayjs(from).add(Number(horizon), "day").format("YYYY-MM-DD")),
        api.listAbsences(dayjs(from).subtract(1, "month").format("YYYY-MM-DD"), dayjs(from).add(1, "year").format("YYYY-MM-DD")),
      ]);
      setCoverage(g);
      setAbsences(a);
    } catch (err) {
      setError(errorMessage(err));
    }
  }, [horizon]);

  useEffect(() => {
    loadGaps();
  }, [loadGaps]);

  const [plan, setPlan] = useState<DayPlan[] | null>(null);
  const [planRange, setPlanRange] = useState("14");
  const loadPlan = useCallback(async () => {
    const from = todayIso();
    try {
      setPlan(await api.teamPlan(from, dayjs(from).add(Number(planRange) - 1, "day").format("YYYY-MM-DD")));
    } catch (err) {
      setError(errorMessage(err));
    }
  }, [planRange]);
  useEffect(() => {
    loadPlan();
  }, [loadPlan]);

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

  const reload = () => {
    load();
    loadGaps();
    loadPlan();
  };

  // Una casilla del cuadro con alguien que falta: una sustitución ese día con los que sí van; si ya
  // va con una sustitución, se abre esa para cambiarla.
  function fixDay(v: VehicleDay, date: string) {
    if (v.teamKind === "sustitucion") {
      const t = (teams ?? []).find((x) => x.id === v.teamId);
      if (t) setModal({ team: t, kind: "sustitucion" });
      return;
    }
    const here = (s: VehicleDay["driver"]) => (s && !s.missing ? String(s.employeeId) : null);
    setModal({
      team: null,
      kind: "sustitucion",
      free: plan?.find((d) => d.date === date)?.free.map((p) => p.id),
      prefill: { vehicleId: String(v.vehicleId), driverId: here(v.driver), helperId: here(v.helper), startDate: date, endDate: date },
    });
  }

  // Tapar una ausencia: una sustitución esos días con el compañero que se queda; si quien falta
  // ya es el sustituto, se abre esa sustitución para cambiarlo.
  function cover(g: Gap) {
    if (g.teamKind === "sustitucion") {
      const t = (teams ?? []).find((x) => x.id === g.teamId);
      if (t) setModal({ team: t, kind: "sustitucion", free: g.available.map((p) => p.id) });
      return;
    }
    const partner = g.partnerId != null ? String(g.partnerId) : null;
    setModal({
      team: null,
      kind: "sustitucion",
      free: g.available.map((p) => p.id),
      prefill: {
        vehicleId: g.vehicleId != null ? String(g.vehicleId) : null,
        driverId: g.role === "ayudante" ? partner : null,
        helperId: g.role === "conductor" ? partner : null,
        startDate: g.startDate,
        endDate: g.endDate,
        notes: `${ABSENCE_LABEL[g.absenceKind]} de ${g.employeeName}`,
      },
    });
  }

  const today = todayIso();
  const all = teams ?? [];
  const fixed = all.filter((t) => t.kind === "fijo");
  const substitutions = all.filter((t) => t.kind === "sustitucion");
  const covers = (t: Team) => t.startDate <= today && (t.endDate == null || t.endDate >= today);
  // Quién y qué está hoy en un equipo (con las sustituciones) o en un trabajo especial.
  const vehicleToday = vehiclesOn(all, today);
  const personToday = peopleOn(all, today);
  const jobsToday = jobs.filter((j) => j.startDate <= today && j.endDate >= today);
  const jobOfPerson = new Map(jobsToday.flatMap((j) => j.people.map((p) => [p.employeeId, j.name] as const)));
  const jobOfVehicle = new Map(jobsToday.flatMap((j) => j.vehicles.map((x) => [x.vehicleId, j.name] as const)));
  const vehiclesWithout = vehicles.filter((v) => !vehicleToday.has(v.id) && !jobOfVehicle.has(v.id));
  const peopleWithout = employees.filter(
    (e) => (e.role === "conductor" || e.role === "ayudante") && !jobOfPerson.has(e.id) && !personToday.has(e.id),
  );
  const absentById = new Map(employees.filter((e) => e.absentToday).map((e) => [e.id, e.absentToday]));
  // Quién falta hoy en un equipo sin nadie que lo cubra (equipo-persona).
  const uncoveredToday = new Set(
    (gaps ?? []).filter((g) => g.teamId != null && g.startDate <= today).map((g) => `${g.teamId}-${g.employeeId}`),
  );
  // Vehículos parados hoy porque falta todo su equipo.
  const parkedToday = new Set((coverage?.parked ?? []).filter((p) => p.startDate <= today).map((p) => p.vehicleId));

  async function endTeam() {
    if (!ending?.date) return;
    try {
      await api.endTeam(ending.team.id, ending.date);
      notifications.show({ color: "teal", message: `Equipo de ${ending.team.plate} terminado` });
      setEnding(null);
      reload();
    } catch (e) {
      notifications.show({ color: "red", message: errorMessage(e) });
    }
  }

  async function remove(t: Team) {
    await deleteWithUndo(() => api.deleteTeam(t.id), t.kind === "sustitucion" ? "Sustitución" : "Equipo", reload);
  }

  // Las marcas de «hoy» (ausente, prestado a otro vehículo, en un trabajo especial) solo en los
  // equipos que trabajan hoy.
  const person = (t: Team, id: number | null, name: string | null) => {
    if (id == null) return <Text size="sm" c="dimmed">—</Text>;
    const activeToday = covers(t);
    const absent = activeToday ? absentById.get(id) : undefined;
    const elsewhere = activeToday ? personToday.get(id) : undefined;
    const lent = elsewhere && elsewhere.id !== t.id ? elsewhere : undefined;
    return (
      <Group gap={6} wrap="nowrap">
        <Text size="sm" td={lent ? "line-through" : undefined} c={lent ? "dimmed" : undefined}>
          {name}
        </Text>
        {absent && (
          <Badge size="xs" color="orange" variant="light">
            {absent === "vacaciones" ? "de vacaciones" : absent === "baja" ? "de baja" : "ausente"}
          </Badge>
        )}
        {absent && uncoveredToday.has(`${t.id}-${id}`) && (
          <Tooltip label="Falta hoy y nadie lo sustituye. Mira «Ausencias sin cubrir», arriba.">
            <Badge size="xs" color="red" variant="filled" tt="none">
              sin sustituto
            </Badge>
          </Tooltip>
        )}
        {!absent && lent && (
          <Badge size="xs" color="yellow" variant="light" tt="none">
            Hoy en {lent.plate}
          </Badge>
        )}
        {activeToday && !absent && !lent && jobOfPerson.has(id) && (
          <Badge size="xs" color="grape" variant="light" tt="none">
            Hoy en «{jobOfPerson.get(id)}»
          </Badge>
        )}
      </Group>
    );
  };

  const actions = (t: Team) => (
    <Table.Td onClick={(e) => e.stopPropagation()}>
      <Menu position="bottom-end" withinPortal>
        <Menu.Target>
          <ActionIcon variant="subtle" color="gray" aria-label="Acciones">
            <IconDots size={18} />
          </ActionIcon>
        </Menu.Target>
        <Menu.Dropdown>
          <Menu.Item leftSection={<IconPencil size={16} />} onClick={() => setModal({ team: t, kind: t.kind })}>
            Editar
          </Menu.Item>
          {t.kind === "fijo" && t.endDate == null && (
            <Menu.Item leftSection={<IconFlagCheck size={16} />} onClick={() => setEnding({ team: t, date: today })}>
              Terminar equipo
            </Menu.Item>
          )}
          <Menu.Divider />
          <Menu.Item color="red" leftSection={<IconTrash size={16} />} onClick={() => remove(t)}>
            {t.kind === "sustitucion" ? "Borrar sustitución" : "Borrar (apuntado por error)"}
          </Menu.Item>
        </Menu.Dropdown>
      </Menu>
    </Table.Td>
  );

  const head = (
    <Table.Thead>
      <Table.Tr>
        <Table.Th>Vehículo</Table.Th>
        <Table.Th>Conductor</Table.Th>
        <Table.Th>Ayudante</Table.Th>
        <Table.Th>Periodo</Table.Th>
        <Table.Th w={50} />
      </Table.Tr>
    </Table.Thead>
  );

  return (
    <Stack gap="lg">
      <Group justify="space-between" align="flex-end">
        <div data-tour="equipos-cabecera">
          <Title order={2}>Equipos</Title>
          <Text c="dimmed">Quién va en cada vehículo. Sirve para saber quién conducía cada día.</Text>
        </div>
        <Group>
          <Switch
            wrapperProps={{ "data-tour": "equipos-anteriores" }}
            label="Ver equipos anteriores"
            checked={showPast}
            onChange={(e) => setShowPast(e.currentTarget.checked)}
          />
          <Button
            data-tour="equipos-nueva-sustitucion"
            variant="light"
            leftSection={<IconArrowsExchange size={18} />}
            onClick={() => setModal({ team: null, kind: "sustitucion" })}
          >
            Nueva sustitución
          </Button>
          <Button data-tour="equipos-nuevo" leftSection={<IconPlus size={18} />} onClick={() => setModal({ team: null, kind: "fijo" })}>
            Nuevo equipo
          </Button>
        </Group>
      </Group>

      {error && <Alert color="red">{error}</Alert>}

      <TeamGaps gaps={gaps} parked={coverage?.parked ?? []} horizon={horizon} onHorizon={setHorizon} onCover={cover}
        onSendOut={(p) =>
          setModal({
            team: null,
            kind: "sustitucion",
            prefill: { vehicleId: String(p.vehicleId), startDate: p.startDate, endDate: p.endDate, notes: `Sale aunque falta su equipo` },
          })
        }
      />

      <TeamPlan days={plan} range={planRange} onRange={setPlanRange} onFix={fixDay} />

      {(vehiclesWithout.length > 0 || peopleWithout.length > 0) && teams && (
        <SimpleGrid cols={2} data-tour="equipos-sin-equipo">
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
                  <Button
                    key={v.id}
                    size="compact-sm"
                    variant="light"
                    ff="monospace"
                    onClick={() => setModal({ team: null, kind: "fijo", vehicleId: v.id })}
                  >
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
                Conductores y ayudantes sin equipo hoy ({peopleWithout.length})
              </Text>
            </Group>
            <Text size="sm" c={peopleWithout.length ? undefined : "dimmed"}>
              {peopleWithout.length ? peopleWithout.map((e) => e.name).join(", ") : "Todos tienen equipo."}
            </Text>
          </Card>
        </SimpleGrid>
      )}

      <Card withBorder padding={0} data-tour="equipos-lista">
        {teams === null ? (
          <Group p="xl" justify="center">
            <Loader />
          </Group>
        ) : fixed.length === 0 ? (
          <Text p="xl" c="dimmed" ta="center">
            Todavía no hay equipos. Crea el primero con «Nuevo equipo».
          </Text>
        ) : (
          <Table verticalSpacing="sm" horizontalSpacing="md" highlightOnHover>
            {head}
            <Table.Tbody>
              {fixed.map((t) => {
                const over = coveredBy(all, t, today);
                const vehicleTaken = over.some((s) => s.vehicleId === t.vehicleId);
                return (
                  <Table.Tr
                    key={t.id}
                    className="clickable-row"
                    onClick={() => setModal({ team: t, kind: t.kind })}
                    style={{ opacity: covers(t) || t.startDate > today ? 1 : 0.6 }}
                  >
                    <Table.Td>
                      <Group gap={6} wrap="nowrap">
                        <Text fw={600} ff="monospace" size="sm">
                          {t.plate}
                        </Text>
                        {parkedToday.has(t.vehicleId) && !vehicleTaken && (
                          <Tooltip label="Hoy faltan el conductor y el ayudante: el vehículo no sale">
                            <Badge size="xs" color="gray" variant="light" tt="none">
                              Parado hoy
                            </Badge>
                          </Tooltip>
                        )}
                        {vehicleTaken && (
                          <Tooltip label="Hoy lo lleva una sustitución; mañana o al terminar vuelve este equipo">
                            <Badge size="xs" color="yellow" variant="light" tt="none">
                              Hoy sustituido
                            </Badge>
                          </Tooltip>
                        )}
                      </Group>
                    </Table.Td>
                    <Table.Td>{person(t, t.driverId, t.driverName)}</Table.Td>
                    <Table.Td>{person(t, t.helperId, t.helperName)}</Table.Td>
                    <Table.Td>
                      <Text size="sm">{period(t)}</Text>
                      {t.startDate > today && (
                        <Badge size="xs" variant="light">
                          Próximo
                        </Badge>
                      )}
                    </Table.Td>
                    {actions(t)}
                  </Table.Tr>
                );
              })}
            </Table.Tbody>
          </Table>
        )}
      </Card>

      {substitutions.length > 0 && (
        <Stack gap="sm" data-tour="equipos-sustituciones">
          <div>
            <Title order={3}>Sustituciones</Title>
            <Text c="dimmed" size="sm">
              Cambios de unos días. Mandan sobre los equipos de arriba solo en esas fechas; si borras una, todo vuelve a
              estar como antes.
            </Text>
          </div>
          <Card withBorder padding={0}>
            <Table verticalSpacing="sm" horizontalSpacing="md" highlightOnHover>
              {head}
              <Table.Tbody>
                {substitutions.map((t) => {
                  const now = covers(t);
                  const past = t.endDate != null && t.endDate < today;
                  return (
                    <Table.Tr
                      key={t.id}
                      className="clickable-row"
                      onClick={() => setModal({ team: t, kind: t.kind })}
                      style={{ opacity: past ? 0.6 : 1 }}
                    >
                      <Table.Td>
                        <Text fw={600} ff="monospace" size="sm">
                          {t.plate}
                        </Text>
                        {t.notes && (
                          <Text size="xs" c="dimmed">
                            {t.notes}
                          </Text>
                        )}
                      </Table.Td>
                      <Table.Td>{person(t, t.driverId, t.driverName)}</Table.Td>
                      <Table.Td>{person(t, t.helperId, t.helperName)}</Table.Td>
                      <Table.Td>
                        <Text size="sm">{period(t)}</Text>
                        <Badge size="xs" variant="light" color={now ? "teal" : past ? "gray" : "blue"}>
                          {now ? "Hoy" : past ? "Terminada" : "Próxima"}
                        </Badge>
                      </Table.Td>
                      {actions(t)}
                    </Table.Tr>
                  );
                })}
              </Table.Tbody>
            </Table>
          </Card>
        </Stack>
      )}

      {teams && <SpecialJobs jobs={jobs} teams={teams} vehicles={vehicles} employees={employees} onChanged={reload} />}

      <Modal
        opened={modal !== null}
        onClose={() => setModal(null)}
        title={
          <Text fw={600} size="lg">
            {modal?.team
              ? `${modal.kind === "sustitucion" ? "Sustitución" : "Equipo"} de ${modal.team.plate}`
              : modal?.kind === "sustitucion"
                ? "Nueva sustitución"
                : "Nuevo equipo"}
          </Text>
        }
      >
        {modal && (
          <TeamForm
            onCreated={reload}
            team={modal.team}
            kind={modal.kind}
            vehicleId={modal.vehicleId}
            prefill={modal.prefill}
            free={modal.free}
            absences={absences}
            teams={all}
            vehicles={vehicles}
            employees={employees}
            onCancel={() => setModal(null)}
            onSaved={() => {
              notifications.show({ color: "teal", message: modal.kind === "sustitucion" ? "Sustitución guardada" : "Equipo guardado" });
              setModal(null);
              reload();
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

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActionIcon,
  Alert,
  Autocomplete,
  Badge,
  Button,
  Card,
  Drawer,
  Group,
  Loader,
  Modal,
  Progress,
  Select,
  SimpleGrid,
  Stack,
  Table,
  Text,
  TextInput,
  Title,
  Tooltip,
} from "@mantine/core";
import { DatePickerInput } from "@mantine/dates";
import { useForm } from "@mantine/form";
import { notifications } from "@mantine/notifications";
import { IconCalendarEvent, IconCalendarSearch, IconPlus } from "@tabler/icons-react";
import dayjs from "dayjs";

import {
  api,
  errorMessage,
  type Absence,
  type AbsenceInput,
  type AbsenceKind,
  type DayCount,
  type EmployeeListItem,
  type Holiday,
  type VacationSummary,
} from "../api";
import MonthNav from "../components/MonthNav";
import WorkCalendar from "../components/WorkCalendar";
import { fmtDate, monthRange } from "../lib/format";
import { showAllWhenChosen } from "../lib/suggest";
import { deleteWithUndo } from "../lib/undo";
import { ABSENCE_COLOR, ABSENCE_LABEL, toOptions } from "../lib/labels";
import { KIND_HELP, LEAVE_REASONS } from "../lib/leave";
import { CreatableSelect } from "../components/CreatableSelect";

const KIND_LETTER: Record<AbsenceKind, string> = {
  vacaciones: "V",
  asuntos_propios: "A",
  permiso: "P",
  baja: "B",
  nacimiento: "N",
  no_retribuido: "S",
  otro: "O",
};

/** Día de una ausencia que no gasta vacaciones: claro y con borde de rayas. */
function freeDayStyle(color: string): React.CSSProperties {
  return {
    borderRadius: 4,
    background: `var(--mantine-color-${color}-0)`,
    border: `1.5px dashed var(--mantine-color-${color}-5)`,
    color: `var(--mantine-color-${color}-7)`,
    fontWeight: 700,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    boxSizing: "border-box",
  };
}

interface FormValues {
  employeeId: string | null;
  kind: AbsenceKind;
  reason: string;
  range: [string | null, string | null];
  notes: string;
}

function AbsenceForm({
  absence,
  initial,
  employees,
  onSaved,
  onDeleted,
  onCancel,
  onCreated,
}: {
  absence: Absence | null;
  initial?: { employeeId: number; date: string };
  employees: EmployeeListItem[];
  onSaved: () => void;
  onDeleted: () => void;
  onCancel: () => void;
  /** Tras dar de alta algo desde una de sus listas, para que la pantalla las recargue. */
  onCreated?: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const form = useForm<FormValues>({
    initialValues: {
      employeeId: absence ? String(absence.employeeId) : initial ? String(initial.employeeId) : null,
      kind: absence?.kind ?? "vacaciones",
      reason: absence?.reason ?? "",
      range: absence ? [absence.startDate, absence.endDate] : initial ? [initial.date, initial.date] : [null, null],
      notes: absence?.notes ?? "",
    },
    validate: {
      employeeId: (v) => (v ? null : "Elige el trabajador"),
      range: (v) => (v[0] && v[1] ? null : "Elige el primer y el último día"),
    },
  });
  const [start, end] = form.values.range;
  const employeeId = form.values.employeeId;
  const kind = form.values.kind;
  // Días naturales y laborables de esa persona (con sus días libres y los festivos).
  const [count, setCount] = useState<DayCount | null>(null);
  useEffect(() => {
    if (!employeeId || !start || !end) {
      setCount(null);
      return;
    }
    api
      .countAbsenceDays(Number(employeeId), start, end)
      .then(setCount)
      .catch(() => setCount(null));
  }, [employeeId, start, end]);

  const n = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;
  const natural = (k: number) => n(k, "día natural", "días naturales");
  const description = !start || !end
    ? "Elige el primer y el último día"
    : !count
      ? natural(dayjs(end).diff(dayjs(start), "day") + 1)
      : kind === "vacaciones"
        ? `${natural(count.natural)} · ${n(count.working, "laborable", "laborables")}. Gasta ${n(count.vacation, "día", "días")} de vacaciones`
        : kind === "baja"
          ? `${natural(count.natural)} (así cuenta la Seguridad Social) · ${n(count.working, "laborable", "laborables")} sin trabajar`
          : `${natural(count.natural)} · ${n(count.working, "laborable", "laborables")}`;

  // Motivo con lo que da la ley: ayuda y botón para poner la fecha de fin.
  const reasons = LEAVE_REASONS[kind] ?? [];
  const preset = reasons.find((r) => r.reason === form.values.reason);
  async function applyPreset() {
    if (!preset?.days || !start || !employeeId) return;
    try {
      const last = await api.suggestAbsenceEnd(Number(employeeId), start, preset.days, !!preset.working);
      form.setFieldValue("range", [start, last]);
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  async function submit(v: FormValues) {
    setSaving(true);
    setError(null);
    const input: AbsenceInput = {
      employeeId: Number(v.employeeId),
      kind: v.kind,
      reason: v.reason.trim() || null,
      startDate: v.range[0]!,
      endDate: v.range[1]!,
      notes: v.notes || null,
    };
    try {
      if (absence) await api.updateAbsence(absence.id, input);
      else await api.createAbsence(input);
      onSaved();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!absence) return;
    await deleteWithUndo(() => api.deleteAbsence(absence.id), "Ausencia", onDeleted);
  }

  return (
    <form onSubmit={form.onSubmit(submit)}>
      <Stack>
        <SimpleGrid cols={2} data-tour="vacaciones-form-tipo">
          <CreatableSelect create="trabajador" onCreated={onCreated}
            label="Trabajador"
            data={employees.map((e) => ({ value: String(e.id), label: e.name }))}
            searchable
            required
            data-autofocus
            {...form.getInputProps("employeeId")}
          />
          <Select
            label="Tipo"
            data={toOptions(ABSENCE_LABEL)}
            allowDeselect={false}
            {...form.getInputProps("kind")}
            onChange={(k) => {
              if (!k) return;
              form.setFieldValue("kind", k as AbsenceKind);
              form.setFieldValue("reason", "");
            }}
          />
        </SimpleGrid>
        {kind !== "vacaciones" && (
          <Autocomplete
            label="Motivo"
            filter={showAllWhenChosen}
            placeholder={reasons.length ? "Elige uno o escribe otro" : "Opcional"}
            data={reasons.map((r) => r.reason)}
            {...form.getInputProps("reason")}
          />
        )}
        {(preset || KIND_HELP[kind]) && (
          <Alert variant="light" color="gray" p="xs" data-tour="vacaciones-form-ayuda">
            <Group justify="space-between" wrap="nowrap" gap="xs">
              <Text size="sm">{preset ? `Por ley: ${preset.note} El convenio puede dar más.` : KIND_HELP[kind]}</Text>
              {preset?.days && (
                <Button size="compact-sm" variant="light" onClick={applyPreset} disabled={!start || !employeeId}>
                  Poner {preset.days} {preset.days === 1 ? "día" : "días"}
                </Button>
              )}
            </Group>
          </Alert>
        )}
        <DatePickerInput
          type="range"
          label="Días"
          description={description}
          valueFormat="DD/MM/YYYY"
          allowSingleDateInRange
          required
          wrapperProps={{ "data-tour": "vacaciones-form-dias" }}
          {...form.getInputProps("range")}
        />
        {count && count.holidays.length > 0 && (
          <Text size="xs" c="dimmed" mt={-8}>
            Festivos en esas fechas: {count.holidays.map((h) => `${dayjs(h.holidayDate).format("D/M")} ${h.name}`).join(", ")}
          </Text>
        )}
        <TextInput label="Notas" {...form.getInputProps("notes")} />
        {error && <Alert color="red">{error}</Alert>}
        <Group justify="space-between">
          {absence ? (
            <Button variant="subtle" color="red" onClick={remove}>
              Borrar
            </Button>
          ) : (
            <span />
          )}
          <Group>
            <Button variant="default" onClick={onCancel} data-tour="formulario-cancelar">
              Cancelar
            </Button>
            <Button type="submit" loading={saving}>
              Guardar
            </Button>
          </Group>
        </Group>
      </Stack>
    </form>
  );
}

/** Hasta dónde mira la lista de próximas ausencias. */
const UPCOMING_YEARS = 3;
/** Cuántas se ven de entrada; el resto, con «Ver todas». */
const UPCOMING_SHOWN = 8;

/** Ausencias en curso y por venir, en orden de fecha, para no tener que ir mes a mes. */
function UpcomingAbsences({
  absences,
  today,
  countsWorkingDays,
  onOpen,
  onShow,
}: {
  absences: Absence[];
  today: string;
  countsWorkingDays: (a: Absence) => boolean;
  onOpen: (a: Absence) => void;
  onShow: (a: Absence) => void;
}) {
  const [all, setAll] = useState(false);
  const shown = all ? absences : absences.slice(0, UPCOMING_SHOWN);
  const when = (a: Absence) => {
    if (a.startDate <= today) return { label: "Ahora", color: "teal" };
    const days = dayjs(a.startDate).diff(dayjs(today), "day");
    if (days === 1) return { label: "Mañana", color: "blue" };
    if (days < 60) return { label: `En ${days} días`, color: "blue" };
    const months = Math.round(days / 30);
    return { label: `En ${months} meses`, color: "gray" };
  };
  return (
    <div data-tour="vacaciones-proximas">
      <Group gap="xs" mb="sm" align="baseline">
        <Title order={4}>Próximas ausencias</Title>
        <Text size="sm" c="dimmed">
          las de ahora y las que vienen, de todos los meses
        </Text>
      </Group>
      <Card withBorder padding={0}>
        {absences.length === 0 ? (
          <Text p="lg" c="dimmed" ta="center">
            No hay ninguna apuntada a partir de hoy.
          </Text>
        ) : (
          <Table verticalSpacing="sm" horizontalSpacing="lg" highlightOnHover>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Cuándo</Table.Th>
                <Table.Th>Trabajador</Table.Th>
                <Table.Th>Tipo</Table.Th>
                <Table.Th>Fechas</Table.Th>
                <Table.Th className="num">Días</Table.Th>
                <Table.Th w={60} />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {shown.map((a) => {
                const w = when(a);
                const working = countsWorkingDays(a);
                const n = working ? a.workingDays : a.days;
                return (
                  <Table.Tr key={a.id} className="clickable-row" onClick={() => onOpen(a)}>
                    <Table.Td>
                      <Badge variant="light" color={w.color}>
                        {w.label}
                      </Badge>
                    </Table.Td>
                    <Table.Td>{a.employeeName}</Table.Td>
                    <Table.Td>
                      <Badge color={ABSENCE_COLOR[a.kind]} variant="filled">
                        {ABSENCE_LABEL[a.kind]}
                      </Badge>
                      {a.reason && (
                        <Text size="xs" c="dimmed">
                          {a.reason}
                        </Text>
                      )}
                    </Table.Td>
                    <Table.Td>
                      {fmtDate(a.startDate)} – {fmtDate(a.endDate)}
                    </Table.Td>
                    <Table.Td className="num">
                      {n} {working ? (n === 1 ? "laborable" : "laborables") : n === 1 ? "día" : "días"}
                    </Table.Td>
                    <Table.Td onClick={(e) => e.stopPropagation()}>
                      <Tooltip label="Verla en el cuadrante">
                        <ActionIcon variant="subtle" onClick={() => onShow(a)} aria-label="Verla en el cuadrante">
                          <IconCalendarSearch size={18} />
                        </ActionIcon>
                      </Tooltip>
                    </Table.Td>
                  </Table.Tr>
                );
              })}
            </Table.Tbody>
          </Table>
        )}
      </Card>
      {absences.length > UPCOMING_SHOWN && (
        <Button variant="subtle" mt="xs" onClick={() => setAll(!all)}>
          {all ? "Ver menos" : `Ver todas (${absences.length})`}
        </Button>
      )}
    </div>
  );
}

export default function AbsencesPage() {
  const [month, setMonth] = useState(dayjs().format("YYYY-MM"));
  const [employees, setEmployees] = useState<EmployeeListItem[]>([]);
  const [absences, setAbsences] = useState<Absence[] | null>(null);
  const [upcoming, setUpcoming] = useState<Absence[]>([]);
  const [summary, setSummary] = useState<VacationSummary[]>([]);
  const [holidays, setHolidays] = useState<Holiday[]>([]);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [modal, setModal] = useState<{ absence: Absence | null; initial?: { employeeId: number; date: string }; key: number } | null>(null);

  const { from, to } = monthRange(month);
  const year = Number(month.slice(0, 4));

  const load = useCallback(async () => {
    setError(null);
    try {
      const today = dayjs().format("YYYY-MM-DD");
      const [e, a, s, h, u] = await Promise.all([
        api.listEmployees(true),
        api.listAbsences(from, to),
        api.vacationSummary(year),
        api.listHolidays(year),
        // Lo que está en curso o por venir, sin tener que ir mes a mes.
        api.listAbsences(today, dayjs(today).add(UPCOMING_YEARS, "year").format("YYYY-MM-DD")),
      ]);
      setUpcoming(u);
      setHolidays(h);
      // También quien dejó la empresa durante este mes: sus ausencias siguen contando.
      setEmployees(e.filter((x) => x.active || (x.deactivatedOn != null && x.deactivatedOn >= from)));
      setAbsences(a);
      setSummary(s);
    } catch (err) {
      setError(errorMessage(err));
    }
  }, [from, to, year]);

  useEffect(() => {
    load();
  }, [load]);

  const days = useMemo(() => {
    const first = dayjs(from);
    return Array.from({ length: first.daysInMonth() }, (_, i) => first.add(i, "day"));
  }, [from]);

  const absenceOn = (employeeId: number, date: string) =>
    absences?.find((a) => a.employeeId === employeeId && a.startDate <= date && a.endDate >= date);

  const todayIso = dayjs().format("YYYY-MM-DD");
  const holidayOn = new Map(holidays.map((h) => [h.holidayDate, h.name]));
  // Día ISO de la semana (1 = lunes … 7 = domingo), como en la ficha del trabajador.
  const isoDay = (d: dayjs.Dayjs) => String(d.day() === 0 ? 7 : d.day());
  // Ausencias que se cuentan en días laborables: las vacaciones de quien las cuenta así y los
  // asuntos propios. En sus días libres y festivos no gastan nada, y se pintan distinto.
  const unitOf = new Map(summary.map((s) => [s.employeeId, s.unit]));
  const countsWorkingDays = (a: Absence) =>
    a.kind === "asuntos_propios" || (a.kind === "vacaciones" && unitOf.get(a.employeeId) === "laborables");
  const whyFree = (e: EmployeeListItem, d: dayjs.Dayjs) => {
    const holiday = holidayOn.get(d.format("YYYY-MM-DD"));
    if (holiday) return `es festivo (${holiday})`;
    return e.workDays.includes(isoDay(d)) ? null : "no trabaja ese día";
  };
  const anyFree = (absences ?? []).some((a) => {
    const e = employees.find((x) => x.id === a.employeeId);
    return (
      e &&
      countsWorkingDays(a) &&
      days.some((d) => {
        const iso = d.format("YYYY-MM-DD");
        return iso >= a.startDate && iso <= a.endDate && whyFree(e, d) !== null;
      })
    );
  });

  return (
    <Stack gap="lg">
      <Group justify="space-between" align="flex-end" data-tour="vacaciones-cabecera">
        <div>
          <Title order={2}>Vacaciones y bajas</Title>
          <Text c="dimmed">Pulsa un día en el calendario para apuntar o cambiar una ausencia.</Text>
        </div>
        <Group gap="xs">
          <div data-tour="vacaciones-mes">
            <MonthNav month={month} onChange={setMonth} future />
          </div>
          <Button
            variant="default"
            leftSection={<IconCalendarEvent size={18} />}
            onClick={() => setCalendarOpen(true)}
            data-tour="vacaciones-boton-calendario"
          >
            Calendario laboral
          </Button>
          <Button leftSection={<IconPlus size={18} />} onClick={() => setModal({ absence: null, key: Date.now() })} data-tour="vacaciones-nueva">
            Nueva ausencia
          </Button>
        </Group>
      </Group>

      {error && <Alert color="red">{error}</Alert>}

      <Group gap="md" data-tour="vacaciones-leyenda">
        {(Object.keys(ABSENCE_LABEL) as AbsenceKind[]).map((k) => (
          <Group key={k} gap={6}>
            <Badge size="sm" color={ABSENCE_COLOR[k]} variant="filled" w={22} p={0}>
              {KIND_LETTER[k]}
            </Badge>
            <Text size="sm">{ABSENCE_LABEL[k]}</Text>
          </Group>
        ))}
        {anyFree && (
          <Group gap={6}>
            <div style={{ ...freeDayStyle(ABSENCE_COLOR.vacaciones), width: 22, height: 18, fontSize: 11 }}>V</div>
            <Text size="sm">No gasta días: festivo o día libre</Text>
          </Group>
        )}
      </Group>

      <Card withBorder padding={0} data-tour="vacaciones-cuadrante">
        {absences === null ? (
          <Group p="xl" justify="center">
            <Loader />
          </Group>
        ) : employees.length === 0 ? (
          <Text p="xl" c="dimmed" ta="center">
            No hay trabajadores activos.
          </Text>
        ) : (
          <Table.ScrollContainer minWidth={1000}>
            <Table withColumnBorders horizontalSpacing={0} verticalSpacing={0} style={{ tableLayout: "fixed" }}>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th w={170} px="sm">
                    Trabajador
                  </Table.Th>
                  {days.map((d) => {
                    const weekend = d.day() === 0 || d.day() === 6;
                    const iso = d.format("YYYY-MM-DD");
                    const holiday = holidayOn.get(iso);
                    const cell = (
                      <Table.Th
                        key={iso}
                        ta="center"
                        py={4}
                        style={{
                          background:
                            iso === todayIso
                              ? "var(--mantine-color-indigo-0)"
                              : holiday
                                ? "var(--mantine-color-red-1)"
                                : weekend
                                  ? "var(--mantine-color-gray-1)"
                                  : undefined,
                        }}
                      >
                        <Text size="10px" c={holiday ? "red.8" : "dimmed"} lh={1}>
                          {d.format("dd").charAt(0).toUpperCase()}
                        </Text>
                        <Text size="xs" fw={600} lh={1.4} c={holiday ? "red.8" : undefined}>
                          {d.date()}
                        </Text>
                      </Table.Th>
                    );
                    return holiday ? (
                      <Tooltip key={iso} label={`Festivo: ${holiday}`}>
                        {cell}
                      </Tooltip>
                    ) : (
                      cell
                    );
                  })}
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {employees.map((e) => (
                  <Table.Tr key={e.id}>
                    <Table.Td px="sm" py={6}>
                      <Text size="sm" truncate>
                        {e.name}
                      </Text>
                    </Table.Td>
                    {days.map((d) => {
                      const iso = d.format("YYYY-MM-DD");
                      const a = absenceOn(e.id, iso);
                      // Sombreado: los días que esa persona no trabaja (según su ficha) y los festivos.
                      const off = !e.workDays.includes(isoDay(d)) || holidayOn.has(iso);
                      const free = a && countsWorkingDays(a) ? whyFree(e, d) : null;
                      const color = a ? ABSENCE_COLOR[a.kind] : "gray";
                      return (
                        <Table.Td
                          key={iso}
                          p={2}
                          style={{ cursor: "pointer", background: off ? "var(--mantine-color-gray-1)" : undefined }}
                          onClick={() =>
                            setModal(a ? { absence: a, key: Date.now() } : { absence: null, initial: { employeeId: e.id, date: iso }, key: Date.now() })
                          }
                        >
                          {a ? (
                            <Tooltip
                              multiline
                              maw={320}
                              label={
                                `${ABSENCE_LABEL[a.kind]}${a.reason ? ` (${a.reason})` : ""}: ${fmtDate(a.startDate)} – ${fmtDate(a.endDate)}` +
                                (free ? `. Este día no gasta: ${free}.` : "")
                              }
                            >
                              <div
                                data-free={free ? "1" : undefined}
                                style={
                                  free
                                    ? { ...freeDayStyle(color), height: 24, fontSize: 11 }
                                    : {
                                        height: 24,
                                        borderRadius: 4,
                                        background: `var(--mantine-color-${color}-6)`,
                                        color: "white",
                                        fontSize: 11,
                                        fontWeight: 700,
                                        display: "flex",
                                        alignItems: "center",
                                        justifyContent: "center",
                                      }
                                }
                              >
                                {KIND_LETTER[a.kind]}
                              </div>
                            </Tooltip>
                          ) : (
                            <div style={{ height: 24 }} />
                          )}
                        </Table.Td>
                      );
                    })}
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        )}
      </Card>

      <UpcomingAbsences
        absences={upcoming}
        today={todayIso}
        countsWorkingDays={countsWorkingDays}
        onOpen={(a) => setModal({ absence: a, key: Date.now() })}
        onShow={(a) => {
          setMonth(a.startDate.slice(0, 7));
          window.scrollTo({ top: 0, behavior: "smooth" });
        }}
      />

      <div data-tour="vacaciones-saldo">
        <Group gap="xs" mb="sm" align="baseline">
          <Title order={4}>Vacaciones {year}</Title>
          <Text size="sm" c="dimmed">
            cada uno en sus días (naturales o laborables)
          </Text>
        </Group>
        <SimpleGrid cols={{ base: 2, lg: 3 }}>
          {summary.map((s) => {
            const pctUsed = s.allowance > 0 ? (s.used / s.allowance) * 100 : 0;
            const pctPlanned = s.allowance > 0 ? (s.planned / s.allowance) * 100 : 0;
            return (
              <Card key={s.employeeId} withBorder padding="sm">
                <Group justify="space-between" mb={6}>
                  <Text size="sm" fw={600}>
                    {s.name}
                  </Text>
                  <Text size="sm" c={s.left < 0 ? "red" : undefined} fw={600}>
                    {s.left < 0 ? `${-s.left} días de más` : `Quedan ${s.left}`}
                  </Text>
                </Group>
                <Progress.Root size="md">
                  <Progress.Section value={Math.min(pctUsed, 100)} color="blue" />
                  <Progress.Section value={Math.min(pctPlanned, 100 - Math.min(pctUsed, 100))} color="blue.3" />
                </Progress.Root>
                <Text size="xs" c="dimmed" mt={4}>
                  {s.used} disfrutados · {s.planned} planificados · {s.allowance} {s.unit} al año
                </Text>
                {(s.personalAllowance > 0 || s.personalTaken > 0) && (
                  <Text size="xs" c={s.personalTaken > s.personalAllowance ? "red" : "dimmed"}>
                    Asuntos propios: {s.personalTaken} de {s.personalAllowance}
                  </Text>
                )}
              </Card>
            );
          })}
        </SimpleGrid>
      </div>

      <Drawer
        opened={calendarOpen}
        onClose={() => setCalendarOpen(false)}
        position="right"
        size="lg"
        title={<Text fw={600} size="lg">Calendario laboral</Text>}
        // Marca para el recorrido guiado (el tipo de Mantine no declara los data-*).
        closeButtonProps={{ "data-tour": "vacaciones-calendario-cerrar" } as React.ComponentPropsWithoutRef<"button">}
      >
        {calendarOpen && <WorkCalendar initialYear={year} onChanged={load} />}
      </Drawer>

      <Modal
        opened={modal !== null}
        onClose={() => setModal(null)}
        title={<Text fw={600} size="lg">{modal?.absence ? "Editar ausencia" : "Nueva ausencia"}</Text>}
      >
        {modal && (
          <AbsenceForm
            key={modal.key}
            onCreated={load}
            absence={modal.absence}
            initial={modal.initial}
            employees={employees}
            onCancel={() => setModal(null)}
            onSaved={() => {
              notifications.show({ color: "teal", message: "Guardado" });
              setModal(null);
              load();
            }}
            onDeleted={() => {
              setModal(null);
              load();
            }}
          />
        )}
      </Modal>
    </Stack>
  );
}

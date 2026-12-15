import { useCallback, useEffect, useState } from "react";
import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Checkbox,
  Divider,
  Group,
  Loader,
  Modal,
  SegmentedControl,
  Select,
  Stack,
  Table,
  Text,
  TextInput,
  Title,
  Tooltip,
} from "@mantine/core";
import { DateInput } from "@mantine/dates";
import { notifications } from "@mantine/notifications";
import {
  IconAlertTriangle,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconCircleCheck,
  IconFlag,
  IconPlus,
  IconTrash,
} from "@tabler/icons-react";
import dayjs from "dayjs";

import { api, errorMessage, type Holiday, type HolidayPlace, type HolidayProposal, type WorkSettings } from "../api";
import { capitalize } from "../lib/format";
import { deleteWithUndo } from "../lib/undo";

type Counting = WorkSettings["vacationCounting"];
type Scope = Holiday["scope"];

export const SCOPE_LABEL: Record<Scope, string> = {
  nacional: "Nacional",
  autonomico: "Autonómico",
  local: "Local",
  empresa: "De empresa",
};
const SCOPE_COLOR: Record<Scope, string> = { nacional: "red", autonomico: "orange", local: "grape", empresa: "gray" };

/** Ajustes del calendario laboral: cómo se cuentan las vacaciones y los festivos de cada año. */
export default function WorkCalendar({ initialYear, onChanged }: { initialYear: number; onChanged: () => void }) {
  const [year, setYear] = useState(initialYear);
  const [holidays, setHolidays] = useState<Holiday[] | null>(null);
  const [saved, setSaved] = useState<Counting | null>(null);
  const [counting, setCounting] = useState<Counting>("naturales");
  const [date, setDate] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [scope, setScope] = useState<Scope>("local");
  const [error, setError] = useState<string | null>(null);
  const [proposing, setProposing] = useState(false);

  const load = useCallback(() => {
    api
      .listHolidays(year)
      .then(setHolidays)
      .catch((e) => setError(errorMessage(e)));
  }, [year]);

  useEffect(load, [load]);

  useEffect(() => {
    api
      .workSettings()
      .then((s) => {
        setSaved(s.vacationCounting);
        setCounting(s.vacationCounting);
      })
      .catch((e) => setError(errorMessage(e)));
  }, []);

  async function saveCounting() {
    try {
      await api.setVacationCounting(counting);
      notifications.show({ color: "teal", message: `Las vacaciones se cuentan ahora en días ${counting}` });
      setSaved(counting);
      onChanged();
    } catch (e) {
      notifications.show({ color: "red", message: errorMessage(e) });
    }
  }

  async function addHoliday() {
    if (!date || !name.trim()) return;
    try {
      await api.saveHoliday({ holidayDate: date, name, scope });
      setDate(null);
      setName("");
      if (dayjs(date).year() !== year) setYear(dayjs(date).year());
      else load();
      onChanged();
    } catch (e) {
      notifications.show({ color: "red", message: errorMessage(e) });
    }
  }

  async function remove(h: Holiday) {
    await deleteWithUndo(() => api.deleteHoliday(h.id), "Festivo", () => {
      load();
      onChanged();
    });
  }

  return (
    <Stack gap="lg">
      <div data-tour="vacaciones-cuenta">
        <Title order={5} mb={4}>
          Cómo cuenta la empresa las vacaciones
        </Title>
        <Text size="sm" c="dimmed" mb="sm">
          La ley da 30 días naturales al año. Muchos convenios los cuentan en días laborables: así los fines de
          semana, los días libres de cada uno y los festivos no gastan vacaciones. Esto vale para todos salvo quien
          tenga otra forma marcada en su ficha. Los días al año de cada uno se ponen en su ficha. Las bajas se
          cuentan siempre en días naturales.
        </Text>
        <SegmentedControl
          fullWidth
          value={counting}
          onChange={(v) => setCounting(v as Counting)}
          data={[
            { value: "naturales", label: "Días naturales" },
            { value: "laborables", label: "Días laborables" },
          ]}
        />
        {saved !== null && counting !== saved && (
          <Group mt="sm">
            <Button size="xs" onClick={saveCounting}>
              Guardar el cambio
            </Button>
            <Button size="xs" variant="default" onClick={() => setCounting(saved)}>
              Dejarlo como estaba
            </Button>
          </Group>
        )}
      </div>

      <Divider />

      <div data-tour="vacaciones-festivos">
        <Group justify="space-between" mb="xs">
          <Title order={5}>Festivos</Title>
          <Group gap={4}>
            <ActionIcon variant="default" onClick={() => setYear((y) => y - 1)} aria-label="Año anterior">
              <IconChevronLeft size={16} />
            </ActionIcon>
            <Text fw={600} w={50} ta="center">
              {year}
            </Text>
            <ActionIcon variant="default" onClick={() => setYear((y) => y + 1)} aria-label="Año siguiente">
              <IconChevronRight size={16} />
            </ActionIcon>
          </Group>
        </Group>
        <Text size="sm" c="dimmed" mb="sm">
          La app te propone los festivos que suelen tocar en {year} (nacionales, de Andalucía y los locales de Sevilla)
          para que los revises con el calendario oficial antes de guardarlos. Después puedes añadir los de empresa o
          los que falten.
        </Text>
        <Button variant="light" leftSection={<IconFlag size={16} />} onClick={() => setProposing(true)} mb="sm" data-tour="vacaciones-proponer">
          Proponer los festivos de {year}
        </Button>

        <Group align="flex-end" gap="xs" mb="sm" wrap="nowrap" data-tour="vacaciones-festivo-nuevo">
          <DateInput label="Día" valueFormat="DD/MM/YYYY" value={date} onChange={setDate} w={140} />
          <TextInput
            label="Nombre"
            placeholder="San Isidro, fiesta patronal…"
            value={name}
            onChange={(e) => setName(e.currentTarget.value)}
            style={{ flex: 1 }}
          />
          <Select
            label="Tipo"
            data={Object.entries(SCOPE_LABEL).map(([value, label]) => ({ value, label }))}
            value={scope}
            onChange={(v) => v && setScope(v as Scope)}
            allowDeselect={false}
            w={140}
          />
          <Button leftSection={<IconPlus size={16} />} onClick={addHoliday} disabled={!date || !name.trim()}>
            Añadir
          </Button>
        </Group>

        {error && <Alert color="red">{error}</Alert>}
        {holidays === null ? (
          <Loader size="sm" />
        ) : holidays.length === 0 ? (
          <Text size="sm" c="dimmed">
            No hay festivos apuntados para {year}.
          </Text>
        ) : (
          <Table verticalSpacing={6}>
            <Table.Tbody>
              {holidays.map((h) => (
                <Table.Tr key={h.id}>
                  <Table.Td w={150}>
                    <Text size="sm">{capitalize(dayjs(h.holidayDate).format("ddd D MMM"))}</Text>
                  </Table.Td>
                  <Table.Td>
                    <Text size="sm">{h.name}</Text>
                  </Table.Td>
                  <Table.Td w={110}>
                    <Badge size="sm" variant="light" color={SCOPE_COLOR[h.scope]}>
                      {SCOPE_LABEL[h.scope]}
                    </Badge>
                  </Table.Td>
                  <Table.Td w={40}>
                    <Tooltip label="Quitar festivo">
                      <ActionIcon variant="subtle" color="red" onClick={() => remove(h)} aria-label="Quitar festivo">
                        <IconTrash size={16} />
                      </ActionIcon>
                    </Tooltip>
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        )}
      </div>

      <HolidayProposalModal
        year={year}
        opened={proposing}
        onClose={() => setProposing(false)}
        onSaved={() => {
          load();
          onChanged();
        }}
      />
    </Stack>
  );
}

function toggled<T>(set: Set<T>, value: T, on: boolean): Set<T> {
  const next = new Set(set);
  if (on) next.add(value);
  else next.delete(value);
  return next;
}

/** Revisar los festivos que suelen tocar un año antes de añadirlos. */
function HolidayProposalModal({
  year,
  opened,
  onClose,
  onSaved,
}: {
  year: number;
  opened: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [places, setPlaces] = useState<HolidayPlace[]>([]);
  const [place, setPlace] = useState<string | null>(null);
  const [proposal, setProposal] = useState<HolidayProposal | null>(null);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [removed, setRemoved] = useState<Set<number>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!opened) return;
    setProposal(null);
    setError(null);
    Promise.all([api.holidayPlaces(), api.workSettings()])
      .then(([p, s]) => {
        setPlaces(p);
        setPlace(s.holidayPlace);
      })
      .catch((e) => setError(errorMessage(e)));
  }, [opened]);

  useEffect(() => {
    if (!opened || !place) return;
    api
      .proposeHolidays(place, year)
      .then((p) => {
        setProposal(p);
        setChosen(new Set(p.days.filter((d) => !d.saved).map((d) => d.holidayDate)));
        setRemoved(new Set());
      })
      .catch((e) => setError(errorMessage(e)));
  }, [opened, place, year]);

  async function save() {
    if (!proposal || !place) return;
    setSaving(true);
    try {
      const days = proposal.days
        .filter((d) => chosen.has(d.holidayDate))
        .map((d) => ({ holidayDate: d.holidayDate, name: d.name, scope: d.scope }));
      const added = await api.addHolidays(place, days);
      for (const id of removed) await api.deleteHoliday(id);
      const parts: string[] = [];
      if (added > 0) parts.push(`${added} ${added === 1 ? "festivo añadido" : "festivos añadidos"}`);
      if (removed.size > 0) parts.push(`${removed.size} ${removed.size === 1 ? "quitado" : "quitados"} (en la papelera)`);
      notifications.show({ color: "teal", message: parts.length ? capitalize(parts.join(" y ")) : "Sin cambios" });
      onSaved();
      onClose();
    } catch (e) {
      notifications.show({ color: "red", message: errorMessage(e) });
    } finally {
      setSaving(false);
    }
  }

  const missing = proposal ? proposal.days.filter((d) => !d.saved).length : 0;
  const changes = chosen.size + removed.size;

  return (
    <Modal opened={opened} onClose={onClose} title={`Festivos de ${year}`} size="lg">
      <Stack>
        <Select
          label="¿Dónde está la empresa?"
          data={places.map((p) => ({ value: p.id, label: p.name }))}
          value={place}
          onChange={(v) => v && setPlace(v)}
          allowDeselect={false}
          wrapperProps={{ "data-tour": "vacaciones-propuesta-lugar" }}
        />
        {error && <Alert color="red">{error}</Alert>}
        {proposal === null ? (
          !error && <Loader size="sm" />
        ) : (
          <>
            {proposal.checked ? (
              <Alert color="teal" icon={<IconCircleCheck size={18} />} data-tour="vacaciones-propuesta-aviso">
                Coinciden con los publicados para {year} en el BOJA y el BOE. Aun así, échales un vistazo antes de
                guardar.
              </Alert>
            ) : (
              <Alert color="yellow" icon={<IconAlertTriangle size={18} />} title="Compruébalos antes de guardar" data-tour="vacaciones-propuesta-aviso">
                Son los festivos que suelen tocar cada año, no los oficiales de {year}. Míralos en el calendario laboral
                que publican la Junta de Andalucía en el BOJA (los de la comunidad en primavera y los locales en otoño),
                el BOE o tu ayuntamiento. Quita la marca de los que no toquen; los que falten puedes añadirlos después a
                mano.
              </Alert>
            )}
            {proposal.place === "andalucia" && (
              <Text size="sm">
                Faltan los <b>2 festivos locales</b> de tu pueblo: añádelos a mano cuando los sepas.
              </Text>
            )}

            <Table verticalSpacing={4} data-tour="vacaciones-propuesta-lista">
              <Table.Tbody>
                {proposal.days.map((d) => (
                  <Table.Tr key={d.holidayDate}>
                    <Table.Td w={40}>
                      {d.saved ? (
                        <Tooltip label="Ya está en tu lista">
                          <IconCheck size={18} color="var(--mantine-color-teal-6)" aria-label="Ya está en tu lista" />
                        </Tooltip>
                      ) : (
                        <Checkbox
                          aria-label={`Añadir ${d.name}`}
                          checked={chosen.has(d.holidayDate)}
                          onChange={(e) => {
                            const on = e.currentTarget.checked;
                            setChosen((s) => toggled(s, d.holidayDate, on));
                          }}
                        />
                      )}
                    </Table.Td>
                    <Table.Td w={130}>
                      <Text size="sm">{capitalize(dayjs(d.holidayDate).format("ddd D MMM"))}</Text>
                    </Table.Td>
                    <Table.Td>
                      <Text size="sm" c={d.saved ? "dimmed" : undefined}>
                        {d.name}
                      </Text>
                    </Table.Td>
                    <Table.Td w={110}>
                      <Badge size="sm" variant="light" color={SCOPE_COLOR[d.scope]}>
                        {SCOPE_LABEL[d.scope]}
                      </Badge>
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
            {missing === 0 && (
              <Text size="sm" c="dimmed">
                Ya tienes todos los de la propuesta.
              </Text>
            )}

            {proposal.others.length > 0 && (
              <div>
                <Text size="sm" fw={600}>
                  En tu lista, pero no en la propuesta
                </Text>
                <Text size="sm" c="dimmed" mb={6}>
                  Puede que estén bien (por ejemplo, un local de tu pueblo). Marca los que sobren para quitarlos.
                </Text>
                <Stack gap={6}>
                  {proposal.others.map((h) => (
                    <Checkbox
                      key={h.id}
                      label={`Quitar ${capitalize(dayjs(h.holidayDate).format("ddd D MMM"))}: ${h.name}`}
                      checked={removed.has(h.id)}
                      onChange={(e) => {
                        const on = e.currentTarget.checked;
                        setRemoved((s) => toggled(s, h.id, on));
                      }}
                    />
                  ))}
                </Stack>
              </div>
            )}
          </>
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose} data-tour="formulario-cancelar">
            Cancelar
          </Button>
          <Button onClick={save} loading={saving} disabled={!proposal || changes === 0}>
            {chosen.size > 0 ? `Añadir ${chosen.size} ${chosen.size === 1 ? "festivo" : "festivos"}` : "Guardar cambios"}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}

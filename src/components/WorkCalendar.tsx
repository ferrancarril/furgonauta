import { useCallback, useEffect, useState } from "react";
import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Divider,
  Group,
  Loader,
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
import { IconChevronLeft, IconChevronRight, IconFlag, IconPlus, IconTrash } from "@tabler/icons-react";
import dayjs from "dayjs";

import { api, errorMessage, type Holiday, type OfficialCalendar, type WorkSettings } from "../api";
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
  const [official, setOfficial] = useState<OfficialCalendar[]>([]);
  const officialFor = official.filter((c) => c.years.includes(year));

  const load = useCallback(() => {
    api
      .listHolidays(year)
      .then(setHolidays)
      .catch((e) => setError(errorMessage(e)));
  }, [year]);

  useEffect(load, [load]);

  useEffect(() => {
    api.officialCalendars().then(setOfficial).catch(() => setOfficial([]));
  }, []);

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

  async function addOfficial(id: string, name: string) {
    try {
      const n = await api.applyOfficialCalendar(id, year);
      notifications.show({ color: "teal", message: `Puestos los ${n} festivos oficiales de ${name} en ${year}` });
      load();
      onChanged();
    } catch (e) {
      notifications.show({ color: "red", message: errorMessage(e) });
    }
  }

  async function addNational() {
    try {
      const n = await api.addNationalHolidays(year);
      notifications.show({
        color: "teal",
        message: n > 0 ? `Añadidos ${n} festivos nacionales de ${year}` : `Ya estaban todos los festivos nacionales de ${year}`,
      });
      load();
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
      <div>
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

      <div>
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
        {officialFor.length > 0 ? (
          <>
            <Text size="sm" c="dimmed" mb="sm">
              Los festivos oficiales de {year} (nacionales, de la comunidad y los 2 locales, como salen en el BOJA) se
              añaden de una vez. Después puedes añadir festivos de empresa.
            </Text>
            <Group gap="xs" mb="sm">
              {officialFor.map((c) => (
                <Button key={c.id} variant="light" leftSection={<IconFlag size={16} />} onClick={() => addOfficial(c.id, c.name)}>
                  Festivos oficiales de {c.name} {year}
                </Button>
              ))}
            </Group>
          </>
        ) : (
          <>
            <Text size="sm" c="dimmed" mb="sm">
              Todavía no hay calendario oficial de {year} en la app. Añade los nacionales con el botón y después los de tu
              comunidad y los 2 locales de tu municipio (salen en el BOJA en otoño). Si tu comunidad pasa un festivo del
              domingo al lunes, cambia la fecha.
            </Text>
            <Button variant="light" leftSection={<IconFlag size={16} />} onClick={addNational} mb="sm">
              Añadir festivos nacionales de {year}
            </Button>
          </>
        )}

        <Group align="flex-end" gap="xs" mb="sm" wrap="nowrap">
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
    </Stack>
  );
}

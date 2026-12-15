import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Card,
  Group,
  Loader,
  NumberInput,
  Stack,
  Table,
  Text,
  Title,
  Tooltip,
} from "@mantine/core";
import { DateInput } from "@mantine/dates";
import { notifications } from "@mantine/notifications";
import {
  IconAlertTriangle,
  IconChevronLeft,
  IconChevronRight,
  IconDeviceFloppy,
  IconSunrise,
  IconSunset,
} from "@tabler/icons-react";
import dayjs from "dayjs";

import { api, errorMessage, type DailyRow } from "../api";
import { confirmDiscard, useDirty } from "../lib/dirty";
import { fmtDate, fmtKm, fmtWeekday, todayIso } from "../lib/format";

/** A partir de aquí se avisa de un salto raro (posible error al teclear). */
const SUSPICIOUS_DAILY_KM = 800;

type Value = number | "";

/** Antes de esta hora se supone que los km se han mirado por la mañana, antes de salir. */
const MORNING_UNTIL_HOUR = 15;

export default function DailyKmPage() {
  const today = todayIso();
  // Una lectura es lo que marca el cuentakilómetros al acabar un día. Lo que se mira por la mañana,
  // antes de salir, es por tanto del último día de trabajo (`prevDay`), que no siempre es ayer.
  const [prevDay, setPrevDay] = useState<string | null>(null);
  const [date, setDate] = useState<string | null>(null);
  const [rows, setRows] = useState<DailyRow[] | null>(null);
  const [values, setValues] = useState<Record<number, Value>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputs = useRef<(HTMLInputElement | null)[]>([]);

  const load = useCallback(async (d: string) => {
    setRows(null);
    setError(null);
    try {
      const data = await api.dailyReadings(d);
      setRows(data);
      setValues(Object.fromEntries(data.map((r) => [r.vehicleId, r.km ?? ""])));
    } catch (e) {
      setError(errorMessage(e));
    }
  }, []);

  useEffect(() => {
    const yesterday = dayjs(today).subtract(1, "day").format("YYYY-MM-DD");
    api
      .previousWorkDay(today)
      .catch(() => yesterday)
      .then((d) => {
        setPrevDay(d);
        setDate(dayjs().hour() < MORNING_UNTIL_HOUR ? d : today);
      });
  }, [today]);

  useEffect(() => {
    if (date) load(date);
  }, [date, load]);

  const changed = useMemo(
    () => (rows ?? []).filter((r) => (values[r.vehicleId] ?? "") !== (r.km ?? "")),
    [rows, values],
  );

  useDirty("km", changed.length > 0);

  const isToday = date === today;
  const morning = date != null && date === prevDay;
  // Cambiar de día con km sin guardar pide confirmación para no perderlos.
  const changeDate = async (d: string) => {
    if (d === date) return;
    if (!(await confirmDiscard("Hay km apuntados en este día que todavía no se han guardado."))) return;
    setDate(d);
  };
  const shift = (days: number) => date && changeDate(dayjs(date).add(days, "day").format("YYYY-MM-DD"));

  async function save() {
    if (changed.length === 0 || !date) return;
    setSaving(true);
    setError(null);
    try {
      await api.saveDailyReadings(
        date,
        changed.map((r) => {
          const v = values[r.vehicleId];
          return { vehicleId: r.vehicleId, km: v === "" || v == null ? null : v };
        }),
      );
      notifications.show({
        color: "teal",
        title: "Lecturas guardadas",
        message: `${changed.length} ${changed.length === 1 ? "vehículo" : "vehículos"} · ${fmtDate(date)}`,
      });
      await load(date);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Stack gap="lg">
      <div data-tour="km-cabecera">
        <Title order={2}>Kilometraje diario</Title>
        <Text c="dimmed">Apunta lo que marca el cuentakilómetros de cada vehículo.</Text>
      </div>

      <Card withBorder padding="md" data-tour="km-cuando">
        <Group justify="space-between" align="flex-end" gap="lg">
          <div>
            <Text fw={600} mb="xs">
              ¿Cuándo has mirado los cuentakilómetros?
            </Text>
            <Group gap="xs">
              <Button
                size="md"
                variant={morning ? "filled" : "default"}
                leftSection={<IconSunrise size={20} />}
                onClick={() => prevDay && changeDate(prevDay)}
                data-tour="km-manana"
              >
                Esta mañana, antes de salir
              </Button>
              <Button
                size="md"
                variant={isToday ? "filled" : "default"}
                leftSection={<IconSunset size={20} />}
                onClick={() => changeDate(today)}
                data-tour="km-tarde"
              >
                Hoy, al acabar el día
              </Button>
            </Group>
          </div>
          <div data-tour="km-dia">
            <Text size="sm" c="dimmed" mb="xs">
              Son los km del día
            </Text>
            <Group gap="xs" wrap="nowrap">
              <ActionIcon
                variant="default"
                size="lg"
                onClick={() => shift(-1)}
                aria-label="Día anterior"
                data-tour="km-dia-anterior"
              >
                <IconChevronLeft size={18} />
              </ActionIcon>
              <DateInput
                value={date}
                onChange={(v) => v && changeDate(v)}
                valueFormat="dddd DD/MM/YYYY"
                maxDate={today}
                w={210}
              />
              <ActionIcon
                variant="default"
                size="lg"
                onClick={() => shift(1)}
                disabled={isToday}
                aria-label="Día siguiente"
              >
                <IconChevronRight size={18} />
              </ActionIcon>
            </Group>
          </div>
        </Group>
        {date && prevDay && (
          <Text size="sm" c="dimmed" mt="sm">
            {morning ? (
              <>
                Por la mañana, el cuentakilómetros marca lo hecho hasta el último día que se trabajó: el{" "}
                <b>{fmtWeekday(prevDay)}</b>. Si después se trabajó otro día (un sábado, por ejemplo), elígelo a la
                derecha.
              </>
            ) : isToday ? (
              <>Al acabar el día, el cuentakilómetros ya marca todo lo hecho hoy.</>
            ) : (
              <>
                Estás viendo los km del <b>{fmtWeekday(date)}</b>: para apuntar un día que se te pasó o corregirlo.
              </>
            )}
          </Text>
        )}
      </Card>

      {error && (
        <Alert color="red" title="No se ha guardado" icon={<IconAlertTriangle />}>
          {error}
        </Alert>
      )}

      <Card withBorder padding={0} data-tour="km-tabla">
        {rows === null || date === null ? (
          <Group p="xl" justify="center">
            <Loader />
          </Group>
        ) : rows.length === 0 ? (
          <Text p="xl" c="dimmed" ta="center">
            No hay vehículos activos. Dalos de alta en «Vehículos».
          </Text>
        ) : (
          <Table verticalSpacing="sm" horizontalSpacing="lg" highlightOnHover>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Vehículo</Table.Th>
                <Table.Th className="num">Lectura anterior</Table.Th>
                <Table.Th w={220}>Km al acabar el {date ? fmtWeekday(date) : ""}</Table.Th>
                <Table.Th className="num">Recorridos</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {rows.map((r, i) => {
                const v = values[r.vehicleId] ?? "";
                const delta = v !== "" && r.previousKm != null ? v - r.previousKm : null;
                const days =
                  r.previousDate != null ? Math.max(1, dayjs(date ?? today).diff(dayjs(r.previousDate), "day")) : 1;
                const negative = delta != null && delta < 0;
                const suspicious = delta != null && delta / days > SUSPICIOUS_DAILY_KM;
                return (
                  <Table.Tr key={r.vehicleId}>
                    <Table.Td>
                      <Text fw={600} ff="monospace">
                        {r.plate}
                      </Text>
                      <Text size="xs" c="dimmed">
                        {[r.brand, r.model].filter(Boolean).join(" ") || "—"}
                      </Text>
                    </Table.Td>
                    <Table.Td className="num">
                      {r.reset ? (
                        <Badge size="sm" color="orange" variant="light">
                          Cuentakilómetros nuevo
                        </Badge>
                      ) : (
                        <>
                          <Text size="sm">{fmtKm(r.previousKm)}</Text>
                          <Text size="xs" c="dimmed">
                            {r.previousDate ? fmtDate(r.previousDate) : "sin lecturas"}
                          </Text>
                        </>
                      )}
                    </Table.Td>
                    <Table.Td>
                      <NumberInput
                        ref={(el) => {
                          inputs.current[i] = el;
                        }}
                        value={v}
                        onChange={(nv) =>
                          setValues((s) => ({ ...s, [r.vehicleId]: nv === "" ? "" : Number(nv) }))
                        }
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            const next = inputs.current[i + 1];
                            if (next) next.focus();
                            else save();
                          }
                        }}
                        placeholder="Km"
                        thousandSeparator="."
                        decimalSeparator=","
                        allowDecimal={false}
                        allowNegative={false}
                        hideControls
                        suffix=" km"
                        error={negative}
                        size="md"
                      />
                    </Table.Td>
                    <Table.Td className="num">
                      {delta == null ? (
                        <Text c="dimmed">—</Text>
                      ) : negative ? (
                        <>
                          <Text c="red" fw={600} size="sm">
                            Menor que la anterior
                          </Text>
                          <Text size="xs" c="dimmed">
                            ¿Cuentakilómetros nuevo? Vehículos → menú → Reiniciar
                          </Text>
                        </>
                      ) : (
                        <Group gap={6} justify="flex-end" wrap="nowrap">
                          {suspicious && (
                            <Tooltip label="Muchos km para un día: revisa que esté bien escrito">
                              <IconAlertTriangle size={16} color="var(--mantine-color-orange-6)" />
                            </Tooltip>
                          )}
                          <Text size="sm" fw={500}>
                            {fmtKm(delta)}
                          </Text>
                        </Group>
                      )}
                    </Table.Td>
                  </Table.Tr>
                );
              })}
            </Table.Tbody>
          </Table>
        )}
      </Card>

      <Group justify="space-between" data-tour="km-guardar">
        <Text size="sm" c="dimmed">
          Pulsa Intro para pasar al siguiente vehículo. Deja un campo vacío para borrar la lectura de ese día.
        </Text>
        <Button
          size="md"
          leftSection={<IconDeviceFloppy size={18} />}
          onClick={save}
          loading={saving}
          disabled={changed.length === 0}
        >
          Guardar lecturas{changed.length > 0 ? ` (${changed.length})` : ""}
        </Button>
      </Group>
    </Stack>
  );
}

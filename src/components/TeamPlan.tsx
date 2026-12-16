import { Box, Card, Group, ScrollArea, SegmentedControl, Stack, Switch, Table, Text, Title, Tooltip } from "@mantine/core";
import { useState } from "react";
import { IconArrowsExchange, IconCalendarWeek } from "@tabler/icons-react";
import dayjs from "dayjs";

import type { DayPlan, Seat, VehicleDay } from "../api";
import { todayIso } from "../lib/format";

const RANGES = [
  { value: "7", label: "1 semana" },
  { value: "14", label: "2 semanas" },
  { value: "28", label: "4 semanas" },
];

type Status = VehicleDay["status"];

const LOOK: Record<Status, { label: string; color: string }> = {
  completo: { label: "Completo", color: "teal" },
  sin_ayudante: { label: "Sin ayudante", color: "yellow" },
  sin_conductor: { label: "Sin conductor", color: "red" },
  parado: { label: "Parado", color: "gray" },
  descanso: { label: "Descansa", color: "gray" },
  trabajo: { label: "Trabajo especial", color: "grape" },
  sin_equipo: { label: "Sin equipo", color: "gray" },
};

/** Lo que se puede arreglar con una sustitución. */
const FIXABLE: Status[] = ["sin_ayudante", "sin_conductor", "parado"];

const firstName = (name: string) => name.split(" ")[0];

/** «está en 2215KZP», «de baja», «libra ese día». */
function why(s: Seat) {
  if (s.missing === "ausente") return `de ${s.detail ?? "ausencia"}`;
  if (s.missing === "en_otro") return `está en ${s.detail}`;
  if (s.missing === "libra") return "libra ese día";
  return "";
}

function seatLine(role: string, s: Seat | null) {
  if (!s) return `${role}: no lleva`;
  return s.missing ? `${role}: ${s.name}, ${why(s)}` : `${role}: ${s.name}`;
}

/** Quién falta, en corto, para que se vea sin pasar el ratón: «Iván en 9034LTR». */
function shortWhy(v: VehicleDay) {
  const gone = [v.driver, v.helper].filter((s): s is Seat => s != null && s.missing != null && s.missing !== "libra");
  if (gone.length === 0) {
    const off = [v.driver, v.helper].find((s) => s?.missing === "libra");
    return off ? `${firstName(off.name)} libra` : null;
  }
  return gone
    .map((s) => (s.missing === "en_otro" ? `${firstName(s.name)} en ${s.detail}` : `${firstName(s.name)} de ${s.detail}`))
    .join(" · ");
}

/**
 * Cómo sale cada vehículo cada día de trabajo: completo, sin ayudante, sin conductor o parado, con
 * el motivo (una ausencia o que esa persona va en otro vehículo). Debajo, quién está libre.
 */
export default function TeamPlan({
  days,
  range,
  onRange,
  onFix,
}: {
  days: DayPlan[] | null;
  range: string;
  onRange: (r: string) => void;
  /** Al pulsar una casilla con problema: poner o cambiar la sustitución de ese vehículo ese día. */
  onFix: (v: VehicleDay, date: string) => void;
}) {
  const today = todayIso();
  // Los días en que no sale ningún vehículo (fines de semana, festivos…) se ven en gris; con el
  // interruptor se pueden esconder.
  const [showRest, setShowRest] = useState(true);
  const goesOut = (d: DayPlan) => d.vehicles.some((v) => v.status !== "descanso" && v.status !== "sin_equipo");
  const shown = (days ?? []).filter((d) => showRest || goesOut(d));
  const plates = shown[0]?.vehicles.map((v) => ({ id: v.vehicleId, plate: v.plate })) ?? [];
  // Por si un vehículo se da de baja o de alta a mitad del plazo.
  for (const d of shown) for (const v of d.vehicles) if (!plates.some((p) => p.id === v.vehicleId)) plates.push({ id: v.vehicleId, plate: v.plate });
  const problems = shown.reduce((n, d) => n + d.vehicles.filter((v) => FIXABLE.includes(v.status)).length, 0);

  return (
    <Card withBorder padding="md" data-tour="equipos-plan">
      <Group justify="space-between" wrap="nowrap">
        <Group gap="xs">
          <IconCalendarWeek size={20} />
          <Title order={4}>Cómo sale cada vehículo</Title>
        </Group>
        <Group gap="md" wrap="nowrap" style={{ flexShrink: 0 }}>
          <Switch
            size="sm"
            label="Ver días sin salidas"
            checked={showRest}
            onChange={(e) => setShowRest(e.currentTarget.checked)}
            data-tour="equipos-plan-descansos"
          />
          <SegmentedControl size="xs" data={RANGES} value={range} onChange={onRange} />
        </Group>
      </Group>
      <Text size="sm" c="dimmed" mb="sm">
        Cada día, con quién sale cada vehículo después de las ausencias y las sustituciones. Si alguien va a cubrir
        otro vehículo, aquí se ve cómo se queda el suyo. Los días en que no sale ningún vehículo (fines de semana, festivos) salen en gris; puedes esconderlos con «Ver días sin salidas». Pasa el ratón por una casilla para ver el detalle; pulsa una en
        amarillo, rojo o gris para ponerle una sustitución.
        {days && (problems === 0 ? " Ahora mismo todo sale completo." : "")}
      </Text>
      {days === null ? null : shown.length === 0 ? (
        <Text size="sm" c="dimmed">
          Esos días no sale ningún vehículo.
        </Text>
      ) : (
        <ScrollArea type="auto" offsetScrollbars>
          <Table withColumnBorders verticalSpacing={4} horizontalSpacing={6} style={{ tableLayout: "fixed", minWidth: 92 + shown.length * 84 }}>
            <Table.Thead>
              <Table.Tr>
                <Table.Th w={92} />
                {shown.map((d) => (
                  <Table.Th key={d.date} ta="center" bg={d.date === today ? "blue.0" : goesOut(d) ? undefined : "gray.1"}>
                    <Text size="xs" c="dimmed" tt="capitalize">
                      {d.date === today ? "Hoy" : dayjs(d.date).format("ddd")}
                    </Text>
                    <Text size="sm" fw={600} c={goesOut(d) ? undefined : "dimmed"}>
                      {dayjs(d.date).format("D/M")}
                    </Text>
                  </Table.Th>
                ))}
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {plates.map((p) => (
                <Table.Tr key={p.id}>
                  <Table.Td>
                    <Text fw={600} ff="monospace" size="sm">
                      {p.plate}
                    </Text>
                  </Table.Td>
                  {shown.map((d) => {
                    const v = d.vehicles.find((x) => x.vehicleId === p.id);
                    if (!v) return <Table.Td key={d.date} />;
                    const look = LOOK[v.status];
                    const fixable = FIXABLE.includes(v.status);
                    const detail = shortWhy(v);
                    const lines =
                      v.status === "trabajo"
                        ? [`En el trabajo especial «${v.jobName}»`, v.driver ? seatLine("Conductor", v.driver) : "Sin conductor apuntado"]
                        : v.status === "sin_equipo"
                          ? ["No tiene equipo ese día"]
                          : [
                              seatLine("Conductor", v.driver),
                              seatLine("Ayudante", v.helper),
                              ...(v.teamKind === "sustitucion" ? ["Ese día va con una sustitución"] : []),
                              ...(fixable ? ["Pulsa para ponerle una sustitución"] : []),
                            ];
                    return (
                      <Table.Td key={d.date} p={3} bg={goesOut(d) ? undefined : "gray.0"}>
                        <Tooltip
                          multiline
                          w={260}
                          withArrow
                          label={
                            <Stack gap={2}>
                              {lines.map((l) => (
                                <Text key={l} size="xs">
                                  {l}
                                </Text>
                              ))}
                            </Stack>
                          }
                        >
                          <Box
                            onClick={fixable ? () => onFix(v, d.date) : undefined}
                            px={6}
                            py={4}
                            style={{
                              borderRadius: 6,
                              cursor: fixable ? "pointer" : "default",
                              background:
                                v.status === "descanso" || v.status === "sin_equipo"
                                  ? "transparent"
                                  : `var(--mantine-color-${look.color}-light)`,
                              border: v.status === "parado" ? "1px dashed var(--mantine-color-gray-5)" : undefined,
                            }}
                          >
                            <Group gap={4} wrap="nowrap">
                              <Text size="xs" fw={600} c={v.status === "descanso" ? "dimmed" : `${look.color}.9`} lh={1.2}>
                                {look.label}
                              </Text>
                              {v.teamKind === "sustitucion" && <IconArrowsExchange size={12} style={{ flexShrink: 0 }} />}
                            </Group>
                            {detail && v.status !== "descanso" && (
                              <Text size="10px" c="dimmed" truncate>
                                {detail}
                              </Text>
                            )}
                          </Box>
                        </Tooltip>
                      </Table.Td>
                    );
                  })}
                </Table.Tr>
              ))}
              <Table.Tr>
                <Table.Td>
                  <Text size="sm" fw={600} c="dimmed">
                    Libres
                  </Text>
                </Table.Td>
                {shown.map((d) => (
                  <Table.Td key={d.date} p={3} bg={goesOut(d) ? undefined : "gray.0"}>
                    {d.free.length === 0 ? (
                      <Text size="xs" c="dimmed" ta="center">
                        Nadie
                      </Text>
                    ) : (
                      <Tooltip multiline w={240} withArrow label={d.free.map((f) => `${f.name} (${f.role})`).join(", ")}>
                        <Text size="xs" c="teal.8" truncate>
                          {d.free.map((f) => firstName(f.name)).join(", ")}
                        </Text>
                      </Tooltip>
                    )}
                  </Table.Td>
                ))}
              </Table.Tr>
            </Table.Tbody>
          </Table>
        </ScrollArea>
      )}
    </Card>
  );
}

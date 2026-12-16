import { Badge, Button, Card, Group, SegmentedControl, Stack, Text, Title, Tooltip } from "@mantine/core";
import { IconAlertTriangle, IconArrowsExchange, IconCircleCheck, IconParking, IconPencil } from "@tabler/icons-react";

import type { Gap, Parked } from "../api";
import { fmtDate, todayIso } from "../lib/format";
import { ABSENCE_COLOR, ABSENCE_LABEL } from "../lib/labels";

/** Cuánto se mira hacia delante, en días. */
const HORIZONS = [
  { value: "14", label: "2 semanas" },
  { value: "60", label: "2 meses" },
  { value: "180", label: "6 meses" },
  { value: "365", label: "1 año" },
];

const when = (g: Gap) =>
  g.startDate === g.endDate ? `el ${fmtDate(g.startDate)}` : `del ${fmtDate(g.startDate)} al ${fmtDate(g.endDate)}`;

function where(g: Gap) {
  if (g.role === "trabajo") return `en el trabajo especial «${g.jobName}»`;
  const what = g.role === "conductor" ? "Conduce" : "Va de ayudante en";
  return `${what} ${g.plate}${g.teamKind === "sustitucion" ? " (en una sustitución)" : ""}`;
}

/**
 * Ausencias que nadie cubre: alguien de vacaciones, de baja o de permiso que sigue puesto en un
 * equipo o en un trabajo especial un día que le toca trabajar.
 */
export default function TeamGaps({
  gaps,
  parked,
  horizon,
  onHorizon,
  onCover,
  onSendOut,
}: {
  gaps: Gap[] | null;
  /** Vehículos que se quedan parados porque conductor y ayudante faltan a la vez. */
  parked: Parked[];
  horizon: string;
  onHorizon: (h: string) => void;
  /** Abrir la sustitución que tapa el hueco (nueva, o la que ya existe si el que falta es el sustituto). */
  onCover: (g: Gap) => void;
  /** Poner una sustitución para que un vehículo parado salga. */
  onSendOut: (p: Parked) => void;
}) {
  const today = todayIso();
  return (
    <Card withBorder padding="md" data-tour="equipos-faltas">
      <Group justify="space-between" wrap="nowrap">
        <Group gap="xs">
          {gaps && gaps.length > 0 ? (
            <IconAlertTriangle size={20} color="var(--mantine-color-orange-6)" />
          ) : (
            <IconCircleCheck size={20} color="var(--mantine-color-teal-6)" />
          )}
          <Title order={4}>Ausencias sin cubrir {gaps && gaps.length > 0 ? `(${gaps.length})` : ""}</Title>
        </Group>
        <SegmentedControl size="xs" data={HORIZONS} value={horizon} onChange={onHorizon} style={{ flexShrink: 0 }} />
      </Group>
      <Text size="sm" c="dimmed" mb="xs">
        Quien está de vacaciones, de baja o de permiso y sigue puesto en un equipo, sin nadie que lo sustituya. Solo
        cuentan los días que le toca trabajar. Si conductor y ayudante faltan a la vez, el vehículo se queda parado: sale
        aparte, abajo.
      </Text>
      {gaps === null ? null : gaps.length === 0 ? (
        <Text size="sm" c="teal.8">
          Todo cubierto: en {HORIZONS.find((h) => h.value === horizon)?.label ?? "este plazo"} no falta nadie sin sustituto.
        </Text>
      ) : (
        <Stack gap={6}>
          {gaps.map((g) => {
            const now = g.startDate <= today;
            const free = g.available.slice(0, 4).map((p) => p.name);
            const more = g.available.length - free.length;
            return (
              <Group
                key={`${g.absenceId}-${g.startDate}-${g.role}`}
                justify="space-between"
                wrap="nowrap"
                p="xs"
                style={{
                  borderRadius: 8,
                  background: now ? "var(--mantine-color-red-0)" : "var(--mantine-color-gray-0)",
                  borderLeft: `4px solid var(--mantine-color-${g.role === "conductor" ? "red" : "orange"}-5)`,
                }}
              >
                <Stack gap={2} style={{ minWidth: 0 }}>
                  <Group gap={6}>
                    <Text fw={600} size="sm">
                      {g.employeeName}
                    </Text>
                    <Badge size="sm" variant="light" color={ABSENCE_COLOR[g.absenceKind]} tt="none">
                      {g.absenceReason ?? ABSENCE_LABEL[g.absenceKind]}
                    </Badge>
                    {now && (
                      <Badge size="sm" color="red" tt="none">
                        Hoy
                      </Badge>
                    )}
                    {g.role === "conductor" && (
                      <Tooltip label="Sin conductor el vehículo no puede salir">
                        <Badge size="sm" color="red" variant="outline" tt="none">
                          Sin conductor
                        </Badge>
                      </Tooltip>
                    )}
                  </Group>
                  <Text size="sm">
                    {where(g)} · {when(g)} · {g.days === 1 ? "1 día de trabajo" : `${g.days} días de trabajo`}
                    {g.partnerName ? ` · con ${g.partnerName}` : ""}
                  </Text>
                  <Text size="xs" c="dimmed">
                    {free.length > 0
                      ? `Libres esos días: ${free.join(", ")}${more > 0 ? ` y ${more} más` : ""}`
                      : g.role === "conductor"
                        ? "No hay ningún conductor libre todos esos días."
                        : "No hay nadie libre todos esos días."}
                  </Text>
                </Stack>
                {g.role === "trabajo" ? (
                  <Text size="xs" c="dimmed" maw={160} ta="right">
                    Cámbialo en el trabajo especial, más abajo.
                  </Text>
                ) : g.teamKind === "sustitucion" ? (
                  <Button size="compact-sm" variant="light" leftSection={<IconPencil size={14} />} onClick={() => onCover(g)}>
                    Cambiar la sustitución
                  </Button>
                ) : (
                  <Button size="compact-sm" leftSection={<IconArrowsExchange size={14} />} onClick={() => onCover(g)}>
                    Poner sustitución
                  </Button>
                )}
              </Group>
            );
          })}
        </Stack>
      )}
      {parked.length > 0 && (
        <Stack gap={4} mt="md" data-tour="equipos-parados">
          <Group gap="xs">
            <IconParking size={18} color="var(--mantine-color-gray-6)" />
            <Text fw={600} size="sm">
              Vehículos parados ({parked.length})
            </Text>
          </Group>
          <Text size="xs" c="dimmed">
            Faltan el conductor y el ayudante a la vez, por ejemplo de vacaciones juntos. Esos días el vehículo no sale y
            no hace falta apuntar sus km. Si quieres que salga, ponle una sustitución.
          </Text>
          {parked.map((p) => (
            <Group
              key={`${p.teamId}-${p.startDate}`}
              justify="space-between"
              wrap="nowrap"
              px="xs"
              py={6}
              style={{ borderRadius: 8, background: "var(--mantine-color-gray-0)" }}
            >
              <Text size="sm">
                <Text span fw={600} ff="monospace">
                  {p.plate}
                </Text>{" "}
                parado {p.startDate === p.endDate ? `el ${fmtDate(p.startDate)}` : `del ${fmtDate(p.startDate)} al ${fmtDate(p.endDate)}`} ·{" "}
                {p.days === 1 ? "1 día de trabajo" : `${p.days} días de trabajo`} · faltan {p.people.join(" y ")}
                {p.startDate <= today && (
                  <Badge ml={6} size="sm" color="gray" tt="none">
                    Hoy
                  </Badge>
                )}
              </Text>
              <Button size="compact-sm" variant="subtle" leftSection={<IconArrowsExchange size={14} />} onClick={() => onSendOut(p)}>
                Que salga igualmente
              </Button>
            </Group>
          ))}
        </Stack>
      )}
    </Card>
  );
}

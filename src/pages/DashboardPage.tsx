import { useEffect, useState } from "react";
import {
  Alert as MAlert,
  Button,
  Card,
  Group,
  Loader,
  SimpleGrid,
  Stack,
  Table,
  Text,
  ThemeIcon,
  Title,
} from "@mantine/core";
import { IconAlertTriangle, IconCircleCheck, IconCircleX, IconGauge } from "@tabler/icons-react";
import dayjs from "dayjs";

import { api, errorMessage, type Dashboard } from "../api";
import type { Page } from "../App";
import StatTile from "../components/StatTile";
import { capitalize, fmtDate, fmtEuros, fmtKm } from "../lib/format";

export default function DashboardPage({ onNavigate }: { onNavigate: (p: Page) => void }) {
  const [data, setData] = useState<Dashboard | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.dashboard().then(setData).catch((e) => setError(errorMessage(e)));
  }, []);

  if (error) return <MAlert color="red" title="No se pudo cargar el panel">{error}</MAlert>;
  if (!data) return <Loader />;

  const month = dayjs(data.today).format("MMMM YYYY");
  const maxKm = Math.max(1, ...data.kmByVehicle.map((v) => v.km));
  const missing = data.activeVehicles - data.readingsToday;

  return (
    <Stack gap="lg">
      <Group justify="space-between" align="flex-end">
        <div>
          <Title order={2}>Inicio</Title>
          <Text c="dimmed">{capitalize(dayjs(data.today).format("dddd, D [de] MMMM [de] YYYY"))}</Text>
        </div>
        <Button leftSection={<IconGauge size={18} />} size="md" onClick={() => onNavigate("km")}>
          Apuntar km de hoy
        </Button>
      </Group>

      <SimpleGrid cols={{ base: 2, lg: 4 }}>
        <StatTile
          size="lg"
          label="Lecturas de km de hoy"
          value={`${data.readingsToday} / ${data.activeVehicles}`}
          hint={missing > 0 ? `Faltan ${missing} vehículos` : "Todas apuntadas"}
        />
        <StatTile size="lg" label={`Km en ${month}`} value={fmtKm(data.kmThisMonth)} hint="Suma de toda la flota" />
        <StatTile size="lg" label={`Combustible en ${month}`} value={fmtEuros(data.fuelThisMonthCents)} />
        <StatTile size="lg" label={`Otros gastos en ${month}`} value={fmtEuros(data.expensesThisMonthCents)} />
        <StatTile
          size="lg"
          label="Efectivo pendiente de justificar"
          value={fmtEuros(data.cashPendingCents)}
          hint={
            data.cashPendingPeople > 0
              ? `En manos de ${data.cashPendingPeople} ${data.cashPendingPeople === 1 ? "trabajador" : "trabajadores"}`
              : "Nadie tiene dinero pendiente"
          }
        />
        <StatTile
          size="lg"
          label="Coste fijo de vehículos"
          value={fmtEuros(data.monthlyFixedCostCents)}
          hint={`${data.activeVehicles} vehículos · cuotas + seguros al mes`}
        />
        <StatTile
          size="lg"
          label="Plantilla hoy"
          value={`${data.activeEmployees - data.absentToday.length} / ${data.activeEmployees}`}
          hint={data.absentToday.length > 0 ? `Faltan: ${data.absentToday.join(", ")}` : "Nadie de vacaciones ni de baja"}
        />
        <Card withBorder padding="lg" style={{ display: "flex", flexDirection: "column", justifyContent: "center", gap: 8 }}>
          <Button variant="light" onClick={() => onNavigate("gastos")}>
            Apuntar un gasto
          </Button>
          <Button variant="light" onClick={() => onNavigate("analisis")}>
            Ver análisis
          </Button>
        </Card>
      </SimpleGrid>

      <SimpleGrid cols={{ base: 1, lg: 2 }} spacing="lg">
        <Card withBorder padding="lg">
          <Title order={4} mb="md">
            Avisos
          </Title>
          {data.alerts.length === 0 ? (
            <Group gap="xs">
              <ThemeIcon color="teal" variant="light" radius="xl">
                <IconCircleCheck size={18} />
              </ThemeIcon>
              <Text c="dimmed">Nada pendiente en los próximos 30 días.</Text>
            </Group>
          ) : (
            <Stack gap="sm">
              {data.alerts.map((a, i) => (
                <Group key={i} gap="sm" wrap="nowrap" align="flex-start">
                  <ThemeIcon
                    color={a.severity === "danger" ? "red" : "yellow"}
                    variant="light"
                    radius="xl"
                    mt={2}
                  >
                    {a.severity === "danger" ? <IconCircleX size={18} /> : <IconAlertTriangle size={18} />}
                  </ThemeIcon>
                  <div>
                    <Text fw={600} size="sm">
                      {a.subject}
                      <Text span c="dimmed" fw={400} size="sm">
                        {a.severity === "danger"
                          ? " · Urgente"
                          : a.dueDate && a.dueDate <= data.today
                            ? " · En curso"
                            : " · Próximo"}
                        {a.dueDate ? ` · ${fmtDate(a.dueDate)}` : ""}
                      </Text>
                    </Text>
                    <Text size="sm">{a.message}</Text>
                  </div>
                </Group>
              ))}
            </Stack>
          )}
        </Card>

        <Card withBorder padding="lg">
          <Title order={4} mb="md">
            Km por vehículo · {capitalize(month)}
          </Title>
          {data.kmByVehicle.length === 0 ? (
            <Text c="dimmed">Todavía no hay vehículos dados de alta.</Text>
          ) : (
            <Table verticalSpacing={6} withRowBorders={false}>
              <Table.Tbody>
                {data.kmByVehicle.map((v) => (
                  <Table.Tr key={v.vehicleId} title={`${v.plate}: ${fmtKm(v.km)}`}>
                    <Table.Td w={100}>
                      <Text size="sm" fw={600} ff="monospace">
                        {v.plate}
                      </Text>
                    </Table.Td>
                    <Table.Td>
                      <div
                        style={{
                          height: 10,
                          width: `${Math.max((v.km / maxKm) * 100, v.km > 0 ? 2 : 0)}%`,
                          background: "var(--mantine-color-indigo-6)",
                          borderRadius: "0 4px 4px 0",
                        }}
                      />
                    </Table.Td>
                    <Table.Td w={110} className="num">
                      <Text size="sm">{fmtKm(v.km)}</Text>
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          )}
        </Card>
      </SimpleGrid>
    </Stack>
  );
}

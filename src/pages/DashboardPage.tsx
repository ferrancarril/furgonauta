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
  UnstyledButton,
} from "@mantine/core";
import {
  IconAlertTriangle,
  IconChevronRight,
  IconCircleCheck,
  IconCircleX,
  IconGauge,
  IconRoute,
  IconTruck,
  IconUsers,
} from "@tabler/icons-react";
import dayjs from "dayjs";

import { api, errorMessage, type Alert, type Dashboard } from "../api";
import type { NavIntent, Page } from "../App";
import StatTile from "../components/StatTile";
import { capitalize, fmtDate, fmtEuros, fmtKm, fmtWeekday } from "../lib/format";
import { useTutorial } from "../tutorial/Tutorial";

type Navigate = (p: Page, intent?: NavIntent) => void;

/** Primeros pasos cuando la base de datos está vacía. */
function Welcome({ data, onNavigate }: { data: Dashboard; onNavigate: Navigate }) {
  const { startAll } = useTutorial();
  const steps = [
    {
      done: data.activeVehicles > 0,
      title: "1. Da de alta los vehículos",
      text: "Matrícula, si es de renting o propio, la cuota, el seguro y la ITV.",
      icon: IconTruck,
      action: () => onNavigate("vehiculos", { action: "new" }),
      label: "Añadir vehículo",
    },
    {
      done: data.activeEmployees > 0,
      title: "2. Da de alta a los trabajadores",
      text: "Nombre, puesto, coste mensual y las fechas del carnet y del CAP.",
      icon: IconUsers,
      action: () => onNavigate("trabajadores", { action: "new" }),
      label: "Añadir trabajador",
    },
    {
      done: data.readingsUpToDate > 0,
      title: "3. Apunta los km",
      text: "Lo que marca el cuentakilómetros de cada vehículo, por ejemplo cada mañana antes de salir.",
      icon: IconGauge,
      action: () => onNavigate("km"),
      label: "Apuntar km",
      // Para el recorrido guiado: hace lo mismo que «Apuntar km» de arriba cuando ya hay datos.
      tour: "inicio-apuntar-km",
    },
  ];
  return (
    <Card withBorder padding="xl" bg="indigo.0" data-tour="inicio-bienvenida">
      <Title order={3} mb={4}>
        Bienvenido. Para empezar:
      </Title>
      <Text c="dimmed" mb="lg">
        Con estos tres pasos la app ya empieza a calcular costes y a avisar de vencimientos.
      </Text>
      <SimpleGrid cols={{ base: 1, lg: 3 }}>
        {steps.map((s) => (
          <Card key={s.title} withBorder padding="lg">
            <Group gap="sm" mb="xs">
              <ThemeIcon variant="light" color={s.done ? "teal" : "indigo"} radius="xl" size="lg">
                {s.done ? <IconCircleCheck size={20} /> : <s.icon size={20} />}
              </ThemeIcon>
              <Text fw={700}>{s.title}</Text>
            </Group>
            <Text size="sm" mb="md">
              {s.text}
            </Text>
            <Button variant={s.done ? "default" : "filled"} onClick={s.action} data-tour={s.tour}>
              {s.done ? "Hecho · añadir más" : s.label}
            </Button>
          </Card>
        ))}
      </SimpleGrid>
      <Button variant="light" mt="lg" leftSection={<IconRoute size={18} />} onClick={startAll}>
        Ver el recorrido guiado
      </Button>
    </Card>
  );
}

function alertTarget(a: Alert): [Page, NavIntent] {
  if (a.subject === "Copia de seguridad") return ["copias", undefined];
  if (a.subject === "Nóminas") return ["trabajadores", { tab: "nominas" }];
  if (a.employeeId != null && a.vehicleId == null) return ["trabajadores", { employeeId: a.employeeId }];
  // Una ausencia que nadie cubre: se arregla en Equipos, con una sustitución.
  if (a.employeeId != null) return ["equipos", undefined];
  if (a.vehicleId != null) return ["vehiculos", { vehicleId: a.vehicleId }];
  return ["inicio", undefined];
}

export default function DashboardPage({ onNavigate }: { onNavigate: Navigate }) {
  const [data, setData] = useState<Dashboard | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.dashboard().then(setData).catch((e) => setError(errorMessage(e)));
  }, []);

  if (error) return <MAlert color="red" title="No se pudo cargar el panel">{error}</MAlert>;
  if (!data) return <Loader />;

  const month = dayjs(data.today).format("MMMM YYYY");
  const maxKm = Math.max(1, ...data.kmByVehicle.map((v) => v.km));
  const missing = data.activeVehicles - data.readingsUpToDate;
  const firstRun = data.activeVehicles === 0 || data.activeEmployees === 0;

  return (
    <Stack gap="lg">
      <Group justify="space-between" align="flex-end" data-tour="inicio-cabecera">
        <div>
          <Title order={2}>Inicio</Title>
          <Text c="dimmed">{capitalize(dayjs(data.today).format("dddd, D [de] MMMM [de] YYYY"))}</Text>
        </div>
        {!firstRun && (
          <Button leftSection={<IconGauge size={18} />} size="md" onClick={() => onNavigate("km")} data-tour="inicio-apuntar-km">
            Apuntar km
          </Button>
        )}
      </Group>

      {firstRun && <Welcome data={data} onNavigate={onNavigate} />}

      {!firstRun && (
        <SimpleGrid cols={{ base: 2, lg: 4 }} data-tour="inicio-cifras">
          <StatTile
            size="lg"
            label="Km apuntados"
            value={`${data.readingsUpToDate} / ${data.activeVehicles}`}
            hint={
              missing > 0
                ? `A ${missing} ${missing === 1 ? "vehículo le faltan" : "vehículos les faltan"} los km del ${fmtWeekday(data.readingsDue)}`
                : "Todos al día"
            }
          />
          <StatTile size="lg" label={`Km en ${month}`} value={fmtKm(data.kmThisMonth)} hint="Suma de toda la flota" />
          <StatTile size="lg" label={`Combustible en ${month}`} value={fmtEuros(data.fuelThisMonthCents)} />
          <StatTile size="lg" label={`Otros gastos en ${month}`} value={fmtEuros(data.expensesThisMonthCents)} />
          {/* Envoltorios para el recorrido guiado: con display grid la tarjeta ocupa la celda igual que antes. */}
          <div data-tour="inicio-efectivo" style={{ display: "grid" }}>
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
          </div>
          <StatTile
            size="lg"
            label="Coste fijo de vehículos"
            value={fmtEuros(data.monthlyFixedCostCents)}
            hint={`${data.activeVehicles} vehículos · cuotas + seguros al mes`}
          />
          <div data-tour="inicio-plantilla" style={{ display: "grid" }}>
            <StatTile
              size="lg"
              label="Plantilla hoy"
              value={`${data.activeEmployees - data.absentToday.length} / ${data.activeEmployees}`}
              hint={data.absentToday.length > 0 ? `Faltan: ${data.absentToday.join(", ")}` : "Nadie de vacaciones ni de baja"}
            />
          </div>
          <Card
            withBorder
            padding="lg"
            style={{ display: "flex", flexDirection: "column", justifyContent: "center", gap: 8 }}
            data-tour="inicio-atajos"
          >
            <Button variant="light" onClick={() => onNavigate("gastos", { action: "new" })}>
              Apuntar un gasto
            </Button>
            <Button variant="light" onClick={() => onNavigate("analisis")}>
              Ver análisis
            </Button>
          </Card>
        </SimpleGrid>
      )}

      <SimpleGrid cols={{ base: 1, lg: 2 }} spacing="lg">
        <Card withBorder padding="lg" data-tour="inicio-avisos">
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
            <Stack gap={4}>
              {data.alerts.map((a, i) => {
                const [page, intent] = alertTarget(a);
                return (
                  <UnstyledButton
                    key={i}
                    onClick={() => onNavigate(page, intent)}
                    p={6}
                    style={{ borderRadius: "var(--mantine-radius-md)" }}
                    className="alert-row"
                  >
                    <Group gap="sm" wrap="nowrap" align="flex-start">
                      <ThemeIcon color={a.severity === "danger" ? "red" : "yellow"} variant="light" radius="xl" mt={2}>
                        {a.severity === "danger" ? <IconCircleX size={18} /> : <IconAlertTriangle size={18} />}
                      </ThemeIcon>
                      <div style={{ flex: 1 }}>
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
                      <IconChevronRight size={18} color="var(--mantine-color-dimmed)" style={{ marginTop: 4 }} />
                    </Group>
                  </UnstyledButton>
                );
              })}
            </Stack>
          )}
        </Card>

        <Card withBorder padding="lg" data-tour="inicio-km-vehiculo">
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

import { useEffect, useState } from "react";
import { AppShell, Badge, Group, NavLink, ScrollArea, Stack, Text, ThemeIcon, Title, Tooltip } from "@mantine/core";
import {
  IconBeach,
  IconChartBar,
  IconDatabase,
  IconGasStation,
  IconGauge,
  IconLayoutDashboard,
  IconReceipt2,
  IconRoute,
  IconTruck,
  IconUsers,
  IconUsersGroup,
} from "@tabler/icons-react";

import { api, type AppInfo } from "./api";
import AbsencesPage from "./pages/AbsencesPage";
import AnalyticsPage from "./pages/AnalyticsPage";
import DashboardPage from "./pages/DashboardPage";
import DailyKmPage from "./pages/DailyKmPage";
import EmployeesPage from "./pages/EmployeesPage";
import ExpensesPage from "./pages/ExpensesPage";
import FuelPage from "./pages/FuelPage";
import TeamsPage from "./pages/TeamsPage";
import VehiclesPage from "./pages/VehiclesPage";

export type Page =
  | "inicio" | "km" | "combustible" | "gastos" | "analisis"
  | "vehiculos" | "trabajadores" | "equipos" | "vacaciones";

type NavItem = { id: Page; label: string; icon: typeof IconTruck };

const SECTIONS: { title: string | null; items: NavItem[] }[] = [
  {
    title: null,
    items: [
      { id: "inicio", label: "Inicio", icon: IconLayoutDashboard },
      { id: "km", label: "Kilometraje diario", icon: IconGauge },
      { id: "combustible", label: "Combustible", icon: IconGasStation },
      { id: "gastos", label: "Gastos", icon: IconReceipt2 },
      { id: "analisis", label: "Análisis", icon: IconChartBar },
    ],
  },
  {
    title: "Flota y personal",
    items: [
      { id: "vehiculos", label: "Vehículos", icon: IconTruck },
      { id: "trabajadores", label: "Trabajadores", icon: IconUsers },
      { id: "equipos", label: "Equipos", icon: IconUsersGroup },
      { id: "vacaciones", label: "Vacaciones y bajas", icon: IconBeach },
    ],
  },
];

const COMING_SOON: { label: string; icon: typeof IconTruck }[] = [
  { label: "Rutas e ingresos", icon: IconRoute },
];

export default function App() {
  const [page, setPage] = useState<Page>("inicio");
  const [info, setInfo] = useState<AppInfo | null>(null);

  useEffect(() => {
    api.appInfo().then(setInfo).catch(() => setInfo(null));
  }, []);

  return (
    <AppShell navbar={{ width: 250, breakpoint: 0 }} padding="lg">
      <AppShell.Navbar p="sm">
        <AppShell.Section>
          <Group gap="sm" px="xs" py="md">
            <ThemeIcon size="lg" radius="md" variant="filled">
              <IconTruck size={20} />
            </ThemeIcon>
            <div>
              <Title order={5} lh={1.1}>
                Gestión
              </Title>
              <Text size="xs" c="dimmed">
                Transportes
              </Text>
            </div>
          </Group>
        </AppShell.Section>

        <AppShell.Section grow component={ScrollArea}>
          {SECTIONS.map((s) => (
            <div key={s.title ?? "main"}>
              {s.title && (
                <Text size="xs" c="dimmed" fw={600} tt="uppercase" px="sm" mt="lg" mb={4}>
                  {s.title}
                </Text>
              )}
              {s.items.map((p) => (
                <NavLink
                  key={p.id}
                  label={p.label}
                  leftSection={<p.icon size={18} stroke={1.6} />}
                  active={page === p.id}
                  onClick={() => setPage(p.id)}
                  variant="light"
                  style={{ borderRadius: "var(--mantine-radius-md)" }}
                />
              ))}
            </div>
          ))}
          <Text size="xs" c="dimmed" fw={600} tt="uppercase" px="sm" mt="lg" mb={4}>
            Próximamente
          </Text>
          {COMING_SOON.map((p) => (
            <NavLink
              key={p.label}
              label={p.label}
              leftSection={<p.icon size={18} stroke={1.6} />}
              disabled
              rightSection={
                <Badge size="xs" variant="light" color="gray">
                  pronto
                </Badge>
              }
              style={{ borderRadius: "var(--mantine-radius-md)" }}
            />
          ))}
        </AppShell.Section>

        <AppShell.Section>
          <Tooltip
            multiline
            w={320}
            label={
              info
                ? `Datos: ${info.dataDir}\nCopias diarias: ${info.backupDir}`
                : "Sin información"
            }
            style={{ whiteSpace: "pre-line" }}
          >
            <Stack gap={2} px="sm" py="xs">
              <Group gap={6}>
                <IconDatabase size={14} color="var(--mantine-color-dimmed)" />
                <Text size="xs" c="dimmed">
                  Copia de seguridad diaria activa
                </Text>
              </Group>
              <Text size="xs" c="dimmed">
                Versión {info?.version ?? "—"}
              </Text>
            </Stack>
          </Tooltip>
        </AppShell.Section>
      </AppShell.Navbar>

      <AppShell.Main>
        {page === "inicio" && <DashboardPage onNavigate={setPage} />}
        {page === "km" && <DailyKmPage />}
        {page === "combustible" && <FuelPage />}
        {page === "gastos" && <ExpensesPage />}
        {page === "analisis" && <AnalyticsPage />}
        {page === "vehiculos" && <VehiclesPage />}
        {page === "trabajadores" && <EmployeesPage />}
        {page === "equipos" && <TeamsPage />}
        {page === "vacaciones" && <AbsencesPage />}
      </AppShell.Main>
    </AppShell>
  );
}

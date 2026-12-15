import { useEffect, useState } from "react";
import { Alert, AppShell, Button, Group, NavLink, ScrollArea, Stack, Text, ThemeIcon, Title, UnstyledButton } from "@mantine/core";
import {
  IconAlertTriangle,
  IconBeach,
  IconChartBar,
  IconCircleCheck,
  IconFileDescription,
  IconFileEuro,
  IconFileSpreadsheet,
  IconFlask,
  IconGasStation,
  IconGauge,
  IconHelp,
  IconHelpCircle,
  IconLayoutDashboard,
  IconReceipt2,
  IconTruck,
  IconUsb,
  IconUsers,
  IconUsersGroup,
} from "@tabler/icons-react";

import { api, type AppInfo, type BackupStatus } from "./api";
import UpdateFooter from "./components/UpdateFooter";
import { confirmDiscard } from "./lib/dirty";
import AbsencesPage from "./pages/AbsencesPage";
import AnalyticsPage from "./pages/AnalyticsPage";
import BackupsPage from "./pages/BackupsPage";
import DashboardPage from "./pages/DashboardPage";
import DailyKmPage from "./pages/DailyKmPage";
import DocumentsPage from "./pages/DocumentsPage";
import EmployeesPage from "./pages/EmployeesPage";
import ExpensesPage from "./pages/ExpensesPage";
import HelpPage from "./pages/HelpPage";
import FuelPage from "./pages/FuelPage";
import ImportExportPage from "./pages/ImportExportPage";
import InvoicesPage from "./pages/InvoicesPage";
import TeamsPage from "./pages/TeamsPage";
import VehiclesPage from "./pages/VehiclesPage";
import { chapterForPage, TutorialProvider, useTutorial } from "./tutorial/Tutorial";

export type Page =
  | "inicio" | "km" | "combustible" | "gastos" | "facturas" | "analisis"
  | "vehiculos" | "trabajadores" | "equipos" | "vacaciones" | "documentos"
  | "importar" | "copias" | "ayuda";

/** Al navegar se puede pedir que la página abra directamente un formulario o un registro. */
export type NavIntent = { action?: "new"; vehicleId?: number; employeeId?: number; tab?: "nominas" } | undefined;

type NavItem = { id: Page; label: string; icon: typeof IconTruck };

const SECTIONS: { title: string | null; items: NavItem[] }[] = [
  {
    title: null,
    items: [
      { id: "inicio", label: "Inicio", icon: IconLayoutDashboard },
      { id: "km", label: "Kilometraje diario", icon: IconGauge },
      { id: "combustible", label: "Combustible", icon: IconGasStation },
      { id: "gastos", label: "Gastos", icon: IconReceipt2 },
      { id: "facturas", label: "Facturas", icon: IconFileEuro },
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
      { id: "documentos", label: "Documentos", icon: IconFileDescription },
    ],
  },
  {
    title: "Datos",
    items: [
      { id: "importar", label: "Importar y exportar", icon: IconFileSpreadsheet },
      { id: "copias", label: "Copias de seguridad", icon: IconUsb },
    ],
  },
];

/** Explica la pantalla en la que se está, si tiene apartado en el recorrido. */
function ScreenHelpButton({ page }: { page: Page }) {
  const { startChapter } = useTutorial();
  const chapter = chapterForPage(page);
  if (!chapter || chapter.steps.length === 0) return null;
  return (
    <Button
      variant="subtle"
      size="compact-sm"
      mx="xs"
      mb={4}
      justify="flex-start"
      leftSection={<IconHelpCircle size={18} />}
      onClick={() => startChapter(chapter.id)}
      data-tour="app-como-funciona"
    >
      Ayuda de esta pantalla
    </Button>
  );
}

function BackupFooter({ status, onOpen }: { status: BackupStatus | null; onOpen: () => void }) {
  if (!status) return null;
  const days = status.daysSinceExternal;
  const ok = !status.dailyError && days != null && days <= 7;
  const text = status.dailyError
    ? "La copia diaria ha fallado"
    : days == null
      ? "Sin copia en USB todavía"
      : days === 0
        ? "Copia en USB: hoy"
        : `Copia en USB: hace ${days} ${days === 1 ? "día" : "días"}`;
  return (
    <UnstyledButton onClick={onOpen} px="sm" py="xs" style={{ borderRadius: "var(--mantine-radius-md)" }}>
      <Group gap={8} wrap="nowrap">
        {ok ? (
          <IconCircleCheck size={18} color="var(--mantine-color-teal-6)" />
        ) : (
          <IconAlertTriangle size={18} color="var(--mantine-color-orange-6)" />
        )}
        <Text size="sm" c={ok ? "dimmed" : "orange.8"} fw={ok ? 400 : 600}>
          {text}
        </Text>
      </Group>
    </UnstyledButton>
  );
}

export default function App() {
  const [page, setPage] = useState<Page>("inicio");
  const [intent, setIntent] = useState<NavIntent>(undefined);
  const [info, setInfo] = useState<AppInfo | null>(null);
  const [backup, setBackup] = useState<BackupStatus | null>(null);

  useEffect(() => {
    api.appInfo().then(setInfo).catch(() => setInfo(null));
  }, []);
  // El estado de las copias se refresca al cambiar de pantalla (p. ej. tras hacer una).
  useEffect(() => {
    api.backupStatus().then(setBackup).catch(() => setBackup(null));
  }, [page]);

  const go = async (p: Page, i?: NavIntent) => {
    if (!(await confirmDiscard())) return;
    setIntent(i);
    setPage(p);
  };

  return (
    <TutorialProvider page={page} go={go} version={info?.version}>
      <AppShell navbar={{ width: 270, breakpoint: 0 }} padding="lg">
        <AppShell.Navbar p="sm">
          <AppShell.Section>
            <Group gap="sm" px="xs" py="md">
              <ThemeIcon size="lg" radius="md" variant="filled">
                <IconTruck size={20} />
              </ThemeIcon>
              <div>
                <Title order={5} lh={1.1}>
                  Furgonauta
                </Title>
                <Text size="xs" c="dimmed">
                  Gestión de la flota
                </Text>
              </div>
            </Group>
          </AppShell.Section>

          <AppShell.Section grow component={ScrollArea} data-tour="app-menu">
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
                    leftSection={<p.icon size={20} stroke={1.6} />}
                    active={page === p.id}
                    onClick={() => go(p.id)}
                    variant="light"
                    style={{ borderRadius: "var(--mantine-radius-md)" }}
                  />
                ))}
              </div>
            ))}
          </AppShell.Section>

          <AppShell.Section>
            <Stack gap={0}>
              <NavLink
                label="Ayuda"
                leftSection={<IconHelp size={20} stroke={1.6} />}
                active={page === "ayuda"}
                onClick={() => go("ayuda")}
                variant="light"
                style={{ borderRadius: "var(--mantine-radius-md)" }}
                data-tour="app-ayuda"
              />
              <ScreenHelpButton page={page} />
              <div data-tour="app-copia">
                <BackupFooter status={backup} onOpen={() => go("copias")} />
              </div>
              <div data-tour="app-version">
                <UpdateFooter version={info?.version} />
              </div>
            </Stack>
          </AppShell.Section>
        </AppShell.Navbar>

        <AppShell.Main>
          {info?.demo && (
            <Alert color="grape" variant="light" mb="md" icon={<IconFlask size={18} />}>
              Modo demostración: todos los datos son inventados y se guardan aparte de los reales.
            </Alert>
          )}
          {page === "inicio" && <DashboardPage onNavigate={go} />}
          {page === "km" && <DailyKmPage />}
          {page === "combustible" && <FuelPage />}
          {page === "gastos" && <ExpensesPage intent={intent} />}
          {page === "facturas" && <InvoicesPage />}
          {page === "analisis" && <AnalyticsPage />}
          {page === "vehiculos" && <VehiclesPage intent={intent} onNavigate={go} />}
          {page === "trabajadores" && <EmployeesPage intent={intent} onNavigate={go} />}
          {page === "equipos" && <TeamsPage />}
          {page === "vacaciones" && <AbsencesPage />}
          {page === "documentos" && <DocumentsPage intent={intent} />}
          {page === "importar" && <ImportExportPage />}
          {page === "copias" && <BackupsPage />}
          {page === "ayuda" && <HelpPage />}
        </AppShell.Main>
      </AppShell>
    </TutorialProvider>
  );
}

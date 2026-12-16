import { useCallback, useEffect, useState } from "react";
import { Alert, Badge, Button, Card, Group, Loader, SimpleGrid, Stack, Table, Tabs, Text, ThemeIcon, Title } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { open, save } from "@tauri-apps/plugin-dialog";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import {
  IconAlertTriangle,
  IconCircleCheck,
  IconDatabaseExport,
  IconDatabaseImport,
  IconFolderOpen,
  IconRestore,
  IconTrash,
  IconCalendarMonth,
  IconUsb,
} from "@tabler/icons-react";
import dayjs from "dayjs";

import { api, errorMessage, type BackupStatus, type LocalCopy, type TrashItem } from "../api";
import { confirmAction } from "../lib/confirm";

const fmtSize = (bytes: number) =>
  bytes > 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1).replace(".", ",")} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

const fmtWhen = (s: string | null) => {
  if (!s) return "nunca";
  const d = dayjs(s.slice(0, 10));
  const days = dayjs().startOf("day").diff(d, "day");
  const time = s.length > 10 ? ` a las ${s.slice(11, 16).replace("-", ":")}` : "";
  if (days === 0) return `hoy${time}`;
  if (days === 1) return `ayer${time}`;
  return `el ${d.format("DD/MM/YYYY")} (hace ${days} días)`;
};

const KIND_LABEL: Record<LocalCopy["kind"], string> = {
  diaria: "Copia diaria",
  "antes-de-actualizar": "Antes de actualizar la app",
  "antes-de-restaurar": "Antes de restaurar",
};

const TABLE_LABEL: Record<string, string> = {
  fuel_tickets: "Ticket",
  expenses: "Gasto",
  cash_movements: "Efectivo",
  absences: "Ausencia",
  teams: "Equipo",
  odometer_readings: "Lectura de km",
  documents: "Documento",
};

function copyDate(c: LocalCopy) {
  // "2026-11-30" o "2026-11-30-174718"
  const [y, m, d, t] = [c.date.slice(0, 4), c.date.slice(5, 7), c.date.slice(8, 10), c.date.slice(11)];
  return `${d}/${m}/${y}${t ? ` ${t.slice(0, 2)}:${t.slice(2, 4)}` : ""}`;
}

async function afterRestore(safety: string) {
  notifications.show({
    color: "teal",
    autoClose: 4000,
    title: "Copia restaurada",
    message: `Lo que había antes se ha guardado como «${safety}». Recargando…`,
  });
  setTimeout(() => window.location.reload(), 1500);
}

/** «2026-11» → «noviembre de 2026». */
const monthName = (key: string) => dayjs(`${key}-01`).format("MMMM [de] YYYY");

function Backups() {
  const [status, setStatus] = useState<BackupStatus | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    api.backupStatus().then(setStatus).catch((e) => setError(errorMessage(e)));
  }, []);
  useEffect(load, [load]);

  // `closes`: el mes que cierra la copia de cada mes («YYYY-MM»), con su propio nombre de archivo
  // para no confundirla con las demás.
  async function exportToUsb(closes: string | null = null) {
    const path = await save({
      title: closes ? `Guardar la copia de cierre de ${monthName(closes)}` : "Guardar copia de seguridad",
      defaultPath: closes ? `Furgonauta-cierre-${closes}.zip` : `Furgonauta-copia-${dayjs().format("YYYY-MM-DD")}.zip`,
      filters: [{ name: "Copia de seguridad", extensions: ["zip"] }],
    });
    if (!path) return;
    setBusy("export");
    setError(null);
    try {
      const r = await api.exportBackup(path, closes);
      notifications.show({
        color: "teal",
        title: closes ? `Copia de cierre de ${monthName(closes)} hecha` : "Copia hecha",
        message: `${r.files} archivos · ${fmtSize(r.sizeBytes)} en ${r.path}`,
        autoClose: 8000,
      });
      load();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  async function restoreFromFile() {
    const path = await open({
      title: "Elegir copia de seguridad",
      multiple: false,
      directory: false,
      filters: [{ name: "Copia de seguridad", extensions: ["zip", "sqlite"] }],
    });
    if (!path) return;
    const ok = await confirmAction({
      title: "Restaurar copia",
      message:
        "Los datos actuales se sustituirán por los de la copia. Antes se guarda automáticamente una copia de lo que hay ahora, por si hay que volver atrás.",
      confirmLabel: "Restaurar",
      danger: true,
    });
    if (!ok) return;
    setBusy("restore");
    setError(null);
    try {
      await afterRestore(await api.restoreBackupFile(path));
    } catch (e) {
      setError(errorMessage(e));
      setBusy(null);
    }
  }

  async function restoreLocal(c: LocalCopy) {
    const ok = await confirmAction({
      title: `Volver a la copia del ${copyDate(c)}`,
      message:
        c.kind === "antes-de-restaurar"
          ? "Se recuperan los datos y las facturas tal como estaban en ese momento."
          : "Se recuperan los datos tal como estaban ese día (las fotos y facturas no cambian). Lo que hay ahora se guarda antes, por si hay que volver atrás.",
      confirmLabel: "Restaurar",
      danger: true,
    });
    if (!ok) return;
    setBusy(c.fileName);
    setError(null);
    try {
      await afterRestore(await api.restoreLocalCopy(c.fileName));
    } catch (e) {
      setError(errorMessage(e));
      setBusy(null);
    }
  }

  if (!status) return error ? <Alert color="red">{error}</Alert> : <Loader />;

  const externalOld = status.daysSinceExternal == null || status.daysSinceExternal > 7;
  // La copia de cada mes cierra el mes anterior.
  const closingMonth = status.monthlyDue ?? dayjs().subtract(1, "month").format("YYYY-MM");

  return (
    <Stack gap="lg">
      {error && (
        <Alert color="red" title="No se ha podido completar">
          {error}
        </Alert>
      )}
      <SimpleGrid cols={{ base: 1, lg: 2 }} spacing="lg">
        <Card withBorder padding="lg" data-tour="copias-usb">
          <Group gap="sm" mb="sm">
            <ThemeIcon variant="light" color={externalOld ? "orange" : "teal"} size="lg" radius="xl">
              <IconUsb size={20} />
            </ThemeIcon>
            <Title order={4}>Copia en un USB</Title>
          </Group>
          <Text size="sm" mb="xs">
            Guarda <b>todo</b> (datos, fotos de tickets y facturas) en un solo archivo. Llévalo a un pendrive o a otra carpeta: si el
            portátil se estropea o se pierde, con ese archivo se recupera todo en otro ordenador.
          </Text>
          <Group gap={6} mb="md">
            {externalOld ? <IconAlertTriangle size={16} color="var(--mantine-color-orange-6)" /> : <IconCircleCheck size={16} color="var(--mantine-color-teal-6)" />}
            <Text size="sm" fw={600}>
              Última copia en USB: {fmtWhen(status.externalLast)}
            </Text>
          </Group>
          <Button size="md" leftSection={<IconDatabaseExport size={18} />} onClick={() => exportToUsb()} loading={busy === "export"} disabled={busy != null}>
            Hacer copia en USB o carpeta…
          </Button>
          {status.externalPath && (
            <Text size="xs" c="dimmed" mt="xs">
              Última guardada en {status.externalPath}
            </Text>
          )}
          <Stack gap={6} mt="lg" pt="md" style={{ borderTop: "1px solid var(--mantine-color-gray-3)" }} data-tour="copias-mes">
            <Group gap={6}>
              <IconCalendarMonth size={18} />
              <Text fw={600}>Copia de cada mes</Text>
              {status.monthlyDue ? (
                <Badge color="orange" variant="light" tt="none">
                  Falta la de {monthName(status.monthlyDue)}
                </Badge>
              ) : status.monthlyLast ? (
                <Badge color="teal" variant="light" tt="none">
                  Hecha la de {monthName(status.monthlyLast)}
                </Badge>
              ) : null}
            </Group>
            <Text size="sm">
              A principio de mes, guarda una copia de cómo quedó todo el mes anterior, con su propio nombre (por ejemplo
              «Furgonauta-cierre-{closingMonth}.zip»). Déjala en el USB <b>y no la borres</b>: así tienes una foto de cada mes por si
              algún día hace falta ver cómo estaba algo.
            </Text>
            <Group>
              <Button
                variant={status.monthlyDue ? "filled" : "light"}
                leftSection={<IconCalendarMonth size={18} />}
                onClick={() => exportToUsb(closingMonth)}
                loading={busy === "export"}
                disabled={busy != null}
              >
                Hacer la copia de cierre de {monthName(closingMonth)}…
              </Button>
            </Group>
          </Stack>
        </Card>

        <Card withBorder padding="lg" data-tour="copias-diaria">
          <Group gap="sm" mb="sm">
            <ThemeIcon variant="light" color={status.dailyError ? "red" : "teal"} size="lg" radius="xl">
              {status.dailyError ? <IconAlertTriangle size={20} /> : <IconCircleCheck size={20} />}
            </ThemeIcon>
            <Title order={4}>Copia diaria automática</Title>
          </Group>
          <Text size="sm" mb="xs">
            Cada día, al abrir la app, se guarda una copia de los datos en este portátil (se conservan las últimas 30). Sirve para
            deshacer un error, pero no protege si se estropea el portátil: para eso está la copia en USB.
          </Text>
          {status.dailyError ? (
            <Alert color="red" title="La última copia diaria ha fallado">
              {status.dailyError}
            </Alert>
          ) : (
            <Text size="sm" fw={600}>
              Última copia diaria: {fmtWhen(status.dailyLast)}
            </Text>
          )}
          <Button
            variant="subtle"
            mt="sm"
            leftSection={<IconFolderOpen size={16} />}
            onClick={() => revealItemInDir(status.backupDir).catch((e) => setError(errorMessage(e)))}
          >
            Abrir la carpeta de copias
          </Button>
        </Card>
      </SimpleGrid>

      <Card withBorder padding="lg" data-tour="copias-recuperar">
        <Group justify="space-between" mb="sm">
          <div>
            <Title order={4}>Recuperar una copia</Title>
            <Text size="sm" c="dimmed">
              Antes de restaurar, la app guarda una copia de lo que hay ahora, así que siempre se puede volver atrás.
            </Text>
          </div>
          <Button variant="light" leftSection={<IconDatabaseImport size={18} />} onClick={restoreFromFile} loading={busy === "restore"} disabled={busy != null}>
            Restaurar desde un archivo…
          </Button>
        </Group>
        {status.localCopies.length === 0 ? (
          <Text size="sm" c="dimmed">
            Todavía no hay copias en este portátil.
          </Text>
        ) : (
          <Table.ScrollContainer minWidth={600} mah={360}>
            <Table verticalSpacing="xs" striped>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Fecha</Table.Th>
                  <Table.Th>Tipo</Table.Th>
                  <Table.Th className="num">Tamaño</Table.Th>
                  <Table.Th />
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {status.localCopies.map((c) => (
                  <Table.Tr key={c.fileName}>
                    <Table.Td>{copyDate(c)}</Table.Td>
                    <Table.Td>
                      <Badge variant="light" color={c.kind === "diaria" ? "gray" : "indigo"}>
                        {KIND_LABEL[c.kind]}
                      </Badge>
                    </Table.Td>
                    <Table.Td className="num">{fmtSize(c.sizeBytes)}</Table.Td>
                    <Table.Td ta="right">
                      <Button
                        size="compact-sm"
                        variant="subtle"
                        leftSection={<IconRestore size={14} />}
                        onClick={() => restoreLocal(c)}
                        loading={busy === c.fileName}
                        disabled={busy != null}
                      >
                        Volver a esta copia
                      </Button>
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        )}
      </Card>
    </Stack>
  );
}

function Trash() {
  const [items, setItems] = useState<TrashItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    api.listTrash().then(setItems).catch((e) => setError(errorMessage(e)));
  }, []);
  useEffect(load, [load]);

  async function restore(t: TrashItem) {
    try {
      await api.restoreFromTrash(t.id);
      notifications.show({ color: "teal", message: `Recuperado: ${t.summary}` });
      load();
    } catch (e) {
      notifications.show({ color: "red", title: "No se pudo recuperar", message: errorMessage(e) });
    }
  }

  if (error) return <Alert color="red">{error}</Alert>;
  if (!items) return <Loader />;
  return (
    <Card withBorder padding={0}>
      {items.length === 0 ? (
        <Stack align="center" p="xl" gap="xs">
          <IconTrash size={36} stroke={1.2} color="var(--mantine-color-dimmed)" />
          <Text c="dimmed">La papelera está vacía.</Text>
        </Stack>
      ) : (
        <Table verticalSpacing="sm" horizontalSpacing="md" highlightOnHover>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Borrado</Table.Th>
              <Table.Th>Qué era</Table.Th>
              <Table.Th>Detalle</Table.Th>
              <Table.Th />
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {items.map((t) => (
              <Table.Tr key={t.id}>
                <Table.Td style={{ whiteSpace: "nowrap" }}>{dayjs(t.deletedAt).format("DD/MM/YYYY HH:mm")}</Table.Td>
                <Table.Td>{TABLE_LABEL[t.tableName] ?? t.tableName}</Table.Td>
                <Table.Td>{t.summary}</Table.Td>
                <Table.Td ta="right">
                  <Button size="compact-sm" variant="light" onClick={() => restore(t)}>
                    Recuperar
                  </Button>
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      )}
    </Card>
  );
}

export default function BackupsPage() {
  return (
    <Stack gap="lg">
      <div data-tour="copias-cabecera">
        <Title order={2}>Copias de seguridad</Title>
        <Text c="dimmed">Para no perder nunca los datos, y para recuperar algo borrado sin querer.</Text>
      </div>
      <Tabs defaultValue="copias" keepMounted={false}>
        <Tabs.List>
          <Tabs.Tab value="copias" leftSection={<IconUsb size={16} />} data-tour="copias-tab-copias">
            Copias
          </Tabs.Tab>
          <Tabs.Tab value="papelera" leftSection={<IconTrash size={16} />} data-tour="copias-tab-papelera">
            Papelera
          </Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="copias" pt="md">
          <Backups />
        </Tabs.Panel>
        <Tabs.Panel value="papelera" pt="md" data-tour="copias-papelera">
          <Text size="sm" c="dimmed" mb="sm">
            Lo que se borra se guarda aquí 90 días. Después se elimina del todo.
          </Text>
          <Trash />
        </Tabs.Panel>
      </Tabs>
    </Stack>
  );
}

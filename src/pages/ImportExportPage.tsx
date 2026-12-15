import { useMemo, useState } from "react";
import {
  Alert,
  Badge,
  Button,
  Card,
  Group,
  List,
  SegmentedControl,
  Select,
  SimpleGrid,
  Stack,
  Table,
  Text,
  ThemeIcon,
  Title,
} from "@mantine/core";
import { DatePickerInput } from "@mantine/dates";
import { notifications } from "@mantine/notifications";
import { open, save } from "@tauri-apps/plugin-dialog";
import { IconFileSpreadsheet, IconFileTypeXls, IconFileUpload, IconPackageExport, IconTemplate } from "@tabler/icons-react";
import dayjs from "dayjs";

import { api, errorMessage, type ExportKind, type ImportKind, type ImportPreview } from "../api";
import MonthNav from "../components/MonthNav";

const EXPORTS: { value: ExportKind; label: string; usesPeriod: boolean }[] = [
  { value: "todo", label: "Todo (un Excel con una hoja por apartado)", usesPeriod: true },
  { value: "gastos", label: "Gastos", usesPeriod: true },
  { value: "combustible", label: "Tickets de combustible", usesPeriod: true },
  { value: "km", label: "Kilometraje", usesPeriod: true },
  { value: "nominas", label: "Nóminas", usesPeriod: true },
  { value: "facturas", label: "Facturas emitidas (libro para la gestoría)", usesPeriod: true },
  { value: "analisis", label: "Análisis de costes por mes y vehículo", usesPeriod: true },
  { value: "vehiculos", label: "Vehículos (ficha completa)", usesPeriod: false },
  { value: "trabajadores", label: "Trabajadores (ficha completa)", usesPeriod: false },
];

const IMPORTS: { value: ImportKind; label: string; hint: string }[] = [
  { value: "vehiculos", label: "Vehículos", hint: "La flota con sus cuotas, seguros y fechas." },
  { value: "trabajadores", label: "Trabajadores", hint: "La plantilla con contratos, costes y carnets." },
  { value: "km", label: "Histórico de km", hint: "Lecturas antiguas del cuentakilómetros (fecha, matrícula, km)." },
  { value: "combustible", label: "Tickets de combustible", hint: "Tickets antiguos. Los vehículos y trabajadores tienen que existir ya." },
  { value: "gastos", label: "Gastos", hint: "Facturas de taller, peajes, multas… de meses anteriores." },
];

type Period = "mes" | "mes-anterior" | "anio" | "anio-anterior" | "otro";

function periodRange(p: Period, custom: [string | null, string | null]): [string, string] | null {
  const now = dayjs();
  const fmt = (d: dayjs.Dayjs) => d.format("YYYY-MM-DD");
  switch (p) {
    case "mes":
      return [fmt(now.startOf("month")), fmt(now.endOf("month"))];
    case "mes-anterior": {
      const m = now.subtract(1, "month");
      return [fmt(m.startOf("month")), fmt(m.endOf("month"))];
    }
    case "anio":
      return [fmt(now.startOf("year")), fmt(now.endOf("year"))];
    case "anio-anterior": {
      const y = now.subtract(1, "year");
      return [fmt(y.startOf("year")), fmt(y.endOf("year"))];
    }
    case "otro":
      return custom[0] && custom[1] ? [custom[0], custom[1]] : null;
  }
}

function ExportCard() {
  const [kind, setKind] = useState<ExportKind>("todo");
  const [period, setPeriod] = useState<Period>("mes");
  const [custom, setCustom] = useState<[string | null, string | null]>([null, null]);
  const [busy, setBusy] = useState(false);
  const def = EXPORTS.find((e) => e.value === kind)!;
  const range = periodRange(period, custom);

  async function run() {
    const [from, to] = range ?? [dayjs().format("YYYY-MM-DD"), dayjs().format("YYYY-MM-DD")];
    const name = def.usesPeriod ? `${kind}-${from}-a-${to}.xlsx` : `${kind}-${dayjs().format("YYYY-MM-DD")}.xlsx`;
    const path = await save({ title: "Guardar Excel", defaultPath: name, filters: [{ name: "Excel", extensions: ["xlsx"] }] });
    if (!path) return;
    setBusy(true);
    try {
      await api.exportExcel(kind, from, to, path);
      notifications.show({ color: "teal", title: "Excel guardado", message: path, autoClose: 8000 });
    } catch (e) {
      notifications.show({ color: "red", title: "No se pudo exportar", message: errorMessage(e) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card withBorder padding="lg" data-tour="importar-exportar">
      <Group gap="sm" mb="sm">
        <ThemeIcon variant="light" size="lg" radius="xl">
          <IconFileSpreadsheet size={20} />
        </ThemeIcon>
        <Title order={4}>Exportar a Excel</Title>
      </Group>
      <Stack gap="sm">
        <Select
          label="¿Qué quieres sacar?"
          data={EXPORTS}
          value={kind}
          onChange={(v) => v && setKind(v as ExportKind)}
          allowDeselect={false}
          wrapperProps={{ "data-tour": "importar-exportar-que" }}
        />
        {def.usesPeriod && (
          <>
            <SegmentedControl
              data-tour="importar-exportar-periodo"
              fullWidth
              value={period}
              onChange={(v) => setPeriod(v as Period)}
              data={[
                { value: "mes", label: "Este mes" },
                { value: "mes-anterior", label: "Mes pasado" },
                { value: "anio", label: "Este año" },
                { value: "anio-anterior", label: "Año pasado" },
                { value: "otro", label: "Elegir…" },
              ]}
            />
            {period === "otro" && (
              <DatePickerInput type="range" label="Desde – hasta" valueFormat="DD/MM/YYYY" value={custom} onChange={setCustom} />
            )}
          </>
        )}
        <Group>
          <Button
            leftSection={<IconFileTypeXls size={18} />}
            onClick={run}
            loading={busy}
            disabled={def.usesPeriod && !range}
            data-tour="importar-exportar-boton"
          >
            Exportar a Excel…
          </Button>
        </Group>
      </Stack>
    </Card>
  );
}

function GestoriaCard() {
  const [month, setMonth] = useState(dayjs().subtract(1, "month").format("YYYY-MM"));
  const [busy, setBusy] = useState(false);

  async function run() {
    const path = await save({
      title: "Guardar paquete para la gestoría",
      defaultPath: `gestoria-${month}.zip`,
      filters: [{ name: "Paquete", extensions: ["zip"] }],
    });
    if (!path) return;
    setBusy(true);
    try {
      const r = await api.gestoriaPackage(month, path);
      notifications.show({
        color: r.withoutInvoice > 0 ? "yellow" : "teal",
        title: "Paquete preparado",
        autoClose: 12000,
        message: `${r.expenses} gastos y ${r.tickets} tickets, con ${r.invoicesAttached} facturas adjuntas.${
          r.withoutInvoice > 0 ? ` Ojo: ${r.withoutInvoice} sin factura (están en la hoja «Sin factura»).` : ""
        }`,
      });
    } catch (e) {
      notifications.show({ color: "red", title: "No se pudo preparar", message: errorMessage(e) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card withBorder padding="lg" data-tour="importar-gestoria">
      <Group gap="sm" mb="sm">
        <ThemeIcon variant="light" size="lg" radius="xl" color="teal">
          <IconPackageExport size={20} />
        </ThemeIcon>
        <Title order={4}>Paquete para la gestoría</Title>
      </Group>
      <Text size="sm" mb="sm">
        Un archivo .zip con un Excel de los gastos y tickets del mes y <b>todas las facturas</b> adjuntas, renombradas por
        fecha, proveedor e importe. Listo para mandar por correo a la gestoría.
      </Text>
      <Group>
        <MonthNav month={month} onChange={setMonth} />
        <Button leftSection={<IconPackageExport size={18} />} onClick={run} loading={busy}>
          Preparar paquete…
        </Button>
      </Group>
    </Card>
  );
}

function ImportCard() {
  const [kind, setKind] = useState<ImportKind>("vehiculos");
  const [file, setFile] = useState<string | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const def = IMPORTS.find((i) => i.value === kind)!;
  const fileName = useMemo(() => file?.split(/[\\/]/).pop() ?? null, [file]);

  function reset(k: ImportKind) {
    setKind(k);
    setFile(null);
    setPreview(null);
    setError(null);
  }

  async function template() {
    const path = await save({
      title: "Guardar plantilla",
      defaultPath: `plantilla-${kind}.xlsx`,
      filters: [{ name: "Excel", extensions: ["xlsx"] }],
    });
    if (!path) return;
    try {
      await api.importTemplate(kind, path);
      notifications.show({ color: "teal", title: "Plantilla guardada", message: `${path}. Rellénala y vuelve aquí para importarla.`, autoClose: 10000 });
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  async function choose() {
    const path = await open({
      title: "Elegir el Excel",
      multiple: false,
      directory: false,
      filters: [{ name: "Excel", extensions: ["xlsx", "xls", "xlsm", "ods"] }],
    });
    if (!path) return;
    setFile(path);
    setBusy("preview");
    setError(null);
    setPreview(null);
    try {
      setPreview(await api.importPreview(kind, path));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  async function commit() {
    if (!file) return;
    setBusy("commit");
    try {
      const r = await api.importCommit(kind, file);
      notifications.show({
        color: "teal",
        title: "Importación hecha",
        message: `${r.imported} filas importadas${r.skipped ? `, ${r.skipped} saltadas por errores` : ""}.`,
        autoClose: 10000,
      });
      reset(kind);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card withBorder padding="lg" data-tour="importar-importar">
      <Group gap="sm" mb="sm">
        <ThemeIcon variant="light" size="lg" radius="xl" color="grape">
          <IconFileUpload size={20} />
        </ThemeIcon>
        <Title order={4}>Importar desde Excel</Title>
      </Group>
      <Text size="sm" mb="md">
        Para pasar a la app datos que ya tienes en Excel. Descarga la plantilla, copia tus datos en ella y elígela: antes de
        guardar nada verás qué filas entran y cuáles tienen algún problema.
      </Text>
      <Stack gap="md">
        <SimpleGrid cols={{ base: 1, md: 3 }} style={{ alignItems: "end" }} data-tour="importar-pasos">
          <Select
            label="1. ¿Qué vas a importar?"
            description={def.hint}
            data={IMPORTS}
            value={kind}
            onChange={(v) => v && reset(v as ImportKind)}
            allowDeselect={false}
          />
          <Button variant="default" leftSection={<IconTemplate size={18} />} onClick={template}>
            2. Descargar plantilla…
          </Button>
          <Button variant="light" leftSection={<IconFileUpload size={18} />} onClick={choose} loading={busy === "preview"}>
            3. Elegir el Excel relleno…
          </Button>
        </SimpleGrid>

        {error && <Alert color="red">{error}</Alert>}

        {preview && (
          <Stack gap="sm">
            <Text size="sm">
              <b>{fileName}</b>: {preview.ok} filas correctas
              {preview.errors > 0 && <> y <Text span c="red" fw={600}>{preview.errors} con errores</Text></>}.
            </Text>
            {preview.missingColumns.length > 0 && (
              <Alert color="red" title="Faltan columnas obligatorias">
                {preview.missingColumns.join(", ")}. Usa la plantilla o pon esos títulos en la primera fila.
              </Alert>
            )}
            {preview.ignoredColumns.length > 0 && (
              <Alert color="yellow" title="Columnas que no se usarán">
                {preview.ignoredColumns.join(", ")}. Si deberían importarse, renómbralas como en la plantilla.
              </Alert>
            )}
            {preview.rows.length > 0 && (
              <Table.ScrollContainer minWidth={600} mah={360}>
                <Table striped verticalSpacing="xs" stickyHeader>
                  <Table.Thead>
                    <Table.Tr>
                      <Table.Th w={70}>Fila</Table.Th>
                      <Table.Th>Contenido</Table.Th>
                      <Table.Th>Resultado</Table.Th>
                    </Table.Tr>
                  </Table.Thead>
                  <Table.Tbody>
                    {preview.rows.map((r) => (
                      <Table.Tr key={r.line}>
                        <Table.Td>{r.line}</Table.Td>
                        <Table.Td>{r.summary}</Table.Td>
                        <Table.Td>
                          {r.error ? (
                            <Text size="sm" c="red">
                              {r.error}
                            </Text>
                          ) : (
                            <Badge color="teal" variant="light">
                              Se importará
                            </Badge>
                          )}
                        </Table.Td>
                      </Table.Tr>
                    ))}
                  </Table.Tbody>
                </Table>
              </Table.ScrollContainer>
            )}
            <Group>
              <Button onClick={commit} loading={busy === "commit"} disabled={preview.ok === 0}>
                4. Importar {preview.ok} {preview.ok === 1 ? "fila" : "filas"}
              </Button>
              {preview.errors > 0 && (
                <Text size="sm" c="dimmed">
                  Las filas con errores se saltan. Puedes corregirlas en el Excel y volver a elegirlo.
                </Text>
              )}
            </Group>
          </Stack>
        )}
      </Stack>
    </Card>
  );
}

export default function ImportExportPage() {
  return (
    <Stack gap="lg">
      <div data-tour="importar-cabecera">
        <Title order={2}>Importar y exportar</Title>
        <Text c="dimmed">Sacar los datos a Excel, preparar lo de la gestoría y traer datos que ya tengas.</Text>
      </div>
      <SimpleGrid cols={{ base: 1, lg: 2 }} spacing="lg">
        <ExportCard />
        <GestoriaCard />
      </SimpleGrid>
      <ImportCard />
      <List size="sm" c="dimmed" spacing={4} data-tour="importar-notas">
        <List.Item>Al importar, cada fila se comprueba igual que si la escribieras a mano en la app.</List.Item>
        <List.Item>Para tickets, gastos y km, los vehículos y trabajadores tienen que estar dados de alta antes.</List.Item>
      </List>
    </Stack>
  );
}

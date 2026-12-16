import { useEffect, useMemo, useState } from "react";
import dayjs from "dayjs";
import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Card,
  ColorSwatch,
  Group,
  Loader,
  Menu,
  Modal,
  Paper,
  Select,
  SimpleGrid,
  Stack,
  Table,
  Tabs,
  Text,
  Title,
  Tooltip,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { save } from "@tauri-apps/plugin-dialog";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import {
  IconArrowBackUp,
  IconBuildingStore,
  IconCash,
  IconCheck,
  IconDeviceFloppy,
  IconDots,
  IconEye,
  IconFileEuro,
  IconPencil,
  IconPlus,
  IconTemplate,
  IconTrash,
  IconUser,
} from "@tabler/icons-react";

import { api, errorMessage, type Client, type Invoice, type InvoiceTemplate, type Issuer } from "../api";
import AttachmentViewer from "../components/AttachmentViewer";
import { ClientForm, InvoiceForm, IssuerForm, nextNumber, TemplateForm } from "../components/InvoiceForms";
import StatTile from "../components/StatTile";
import { confirmAction } from "../lib/confirm";
import { fmtDate, fmtEuros, todayIso } from "../lib/format";
import { colorHex, fmtRate, suggestedInvoiceDate } from "../lib/invoices";
import { deleteWithUndo } from "../lib/undo";

type Tab = "facturas" | "plantillas" | "emisores" | "clientes";
type Edit =
  | { kind: "invoice"; invoice: Invoice | null }
  | { kind: "template"; template: InvoiceTemplate | null }
  | { kind: "issuer"; issuer: Issuer | null }
  | { kind: "client"; client: Client | null };

/** Guarda el PDF de la factura donde diga el usuario. */
async function savePdf(f: Invoice, fileName: string) {
  const path = await save({ title: "Guardar factura en PDF", defaultPath: fileName, filters: [{ name: "PDF", extensions: ["pdf"] }] });
  if (!path) return;
  try {
    await api.saveInvoicePdf(f.id, path);
    notifications.show({
      color: "teal",
      title: "PDF guardado",
      message: (
        <Text size="sm">
          {path}{" "}
          <Text span c="blue" style={{ cursor: "pointer" }} onClick={() => revealItemInDir(path)}>
            Abrir la carpeta
          </Text>
        </Text>
      ),
      autoClose: 10000,
    });
  } catch (e) {
    notifications.show({ color: "red", title: "No se ha podido guardar", message: errorMessage(e) });
  }
}

function StatusBadge({ f }: { f: Invoice }) {
  if (f.status === "borrador")
    return (
      <Badge variant="outline" color="gray">
        Borrador
      </Badge>
    );
  if (f.rectifiedBy.length > 0)
    return (
      <Stack gap={2} align="flex-start">
        <Badge variant="light" color="yellow">
          Rectificada
        </Badge>
        <Text size="xs" c="dimmed">
          con la {f.rectifiedBy.join(", ")}
        </Text>
      </Stack>
    );
  if (f.paidOn)
    return (
      <Badge variant="light" color="teal">
        Cobrada {fmtDate(f.paidOn)}
      </Badge>
    );
  if (f.totalCents <= 0)
    return (
      <Badge variant="light" color="grape">
        Rectificativa
      </Badge>
    );
  const late = f.dueDate != null && f.dueDate < todayIso();
  return (
    <Badge variant="light" color={late ? "red" : "blue"}>
      {late ? "Vencida, sin cobrar" : "Sin cobrar"}
    </Badge>
  );
}

export default function InvoicesPage() {
  const [tab, setTab] = useState<Tab>("facturas");
  const [year, setYear] = useState(String(dayjs().year()));
  const [invoices, setInvoices] = useState<Invoice[] | null>(null);
  const [issuers, setIssuers] = useState<Issuer[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [templates, setTemplates] = useState<InvoiceTemplate[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [edit, setEdit] = useState<(Edit & { key: number }) | null>(null);
  const [viewing, setViewing] = useState<Invoice | null>(null);
  const [making, setMaking] = useState<number | null>(null);

  async function load() {
    try {
      const [f, i, c, t] = await Promise.all([
        api.listInvoices(`${year}-01-01`, `${year}-12-31`),
        api.listInvoiceIssuers(true),
        api.listInvoiceClients(true),
        api.listInvoiceTemplates(),
      ]);
      setInvoices(f);
      setIssuers(i);
      setClients(c);
      setTemplates(t);
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
    }
  }
  useEffect(() => {
    load();
  }, [year]);

  const open = (e: Edit) => setEdit({ ...e, key: Date.now() });
  const activeIssuers = issuers.filter((i) => i.active);
  const activeClients = clients.filter((c) => c.active);

  const stats = useMemo(() => {
    const issued = (invoices ?? []).filter((f) => f.status === "emitida");
    const pending = issued.filter((f) => !f.paidOn && f.totalCents > 0 && f.rectifiedBy.length === 0);
    return {
      total: issued.reduce((s, f) => s + f.totalCents, 0),
      base: issued.reduce((s, f) => s + f.baseCents, 0),
      count: issued.length,
      pending: pending.reduce((s, f) => s + f.totalCents, 0),
      pendingCount: pending.length,
      drafts: (invoices ?? []).filter((f) => f.status === "borrador").length,
    };
  }, [invoices]);

  const years = useMemo(() => {
    const now = dayjs().year();
    return Array.from({ length: 6 }, (_, i) => String(now + 1 - i));
  }, []);

  async function fromTemplate(t: InvoiceTemplate) {
    setMaking(t.id);
    try {
      const f = await api.invoiceFromTemplate(t.id, suggestedInvoiceDate());
      if (dayjs(f.issueDate).year() !== Number(year)) setYear(String(dayjs(f.issueDate).year()));
      open({ kind: "invoice", invoice: f });
      load();
    } catch (e) {
      notifications.show({ color: "red", title: "No se ha podido hacer la factura", message: errorMessage(e) });
    } finally {
      setMaking(null);
    }
  }

  async function run(action: () => Promise<unknown>, done: string) {
    try {
      await action();
      notifications.show({ color: "teal", message: done });
      load();
    } catch (e) {
      notifications.show({ color: "red", title: "No se ha podido hacer", message: errorMessage(e) });
    }
  }

  async function issue(f: Invoice) {
    const i = issuers.find((x) => x.id === f.issuerId);
    const ok = await confirmAction({
      title: "Emitir la factura",
      message: `Tendrá el número ${i ? nextNumber(i, f.rectifiesId != null) : "siguiente"} y ya no se podrá cambiar ni borrar: si hay un error, se corrige con una factura rectificativa.`,
      confirmLabel: "Emitir",
    });
    if (ok) run(() => api.issueInvoice(f.id), "Factura emitida");
  }

  async function rectify(f: Invoice) {
    const ok = await confirmAction({
      title: `Rectificar la factura ${f.number}`,
      message:
        "Una factura emitida no se cambia: se hace otra, rectificativa, que la anula o la corrige. Se prepara un borrador con las mismas líneas en negativo para que lo revises.",
      confirmLabel: "Preparar rectificativa",
    });
    if (!ok) return;
    try {
      const r = await api.rectifyInvoice(f.id);
      open({ kind: "invoice", invoice: r });
      load();
    } catch (e) {
      notifications.show({ color: "red", title: "No se ha podido hacer", message: errorMessage(e) });
    }
  }

  const fileNameOf = (f: Invoice) =>
    `${f.number ? `Factura ${f.number}` : "Borrador de factura"} - ${f.client.name}`.replace(/[\\/:*?"<>|]/g, "-") + ".pdf";

  const noSetup = issuers.length === 0 || clients.length === 0;

  const invoiceTable =
    invoices === null ? (
      <Group p="xl" justify="center">
        <Loader />
      </Group>
    ) : invoices.length === 0 ? (
      <Stack align="center" p="xl" gap="xs">
        <IconFileEuro size={40} stroke={1.2} color="var(--mantine-color-dimmed)" />
        <Text c="dimmed">No hay facturas de {year}.</Text>
      </Stack>
    ) : (
      <Table.ScrollContainer minWidth={900}>
        <Table verticalSpacing="sm" horizontalSpacing="md" highlightOnHover>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Número</Table.Th>
              <Table.Th>Fecha</Table.Th>
              <Table.Th>Quién factura</Table.Th>
              <Table.Th>Cliente</Table.Th>
              <Table.Th className="num">Total</Table.Th>
              <Table.Th>Estado</Table.Th>
              <Table.Th w={110} />
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {invoices.map((f) => (
              <Table.Tr
                key={f.id}
                className="clickable-row"
                onClick={() => (f.status === "borrador" ? open({ kind: "invoice", invoice: f }) : setViewing(f))}
              >
                <Table.Td>
                  <Text size="sm" fw={700} c={f.number ? undefined : "dimmed"}>
                    {f.number ?? "—"}
                  </Text>
                </Table.Td>
                <Table.Td>
                  <Text size="sm">{fmtDate(f.issueDate)}</Text>
                </Table.Td>
                <Table.Td>
                  <Group gap={8} wrap="nowrap">
                    <ColorSwatch color={colorHex(f.issuer.color)} size={12} />
                    <Text size="sm">{f.issuer.name}</Text>
                  </Group>
                </Table.Td>
                <Table.Td>
                  <Text size="sm">{f.client.name}</Text>
                  {f.rectifiesNumber && (
                    <Text size="xs" c="dimmed">
                      Rectifica la {f.rectifiesNumber}
                    </Text>
                  )}
                </Table.Td>
                <Table.Td className="num">
                  <Text size="sm" fw={600}>
                    {fmtEuros(f.totalCents)}
                  </Text>
                  <Text size="xs" c="dimmed">
                    IVA {fmtRate(f.vatBp)}
                    {f.irpfBp > 0 && ` · IRPF ${fmtRate(f.irpfBp)}`}
                  </Text>
                </Table.Td>
                <Table.Td>
                  <StatusBadge f={f} />
                </Table.Td>
                <Table.Td onClick={(ev) => ev.stopPropagation()}>
                  <Group gap={2} wrap="nowrap" justify="flex-end">
                    <Tooltip label="Ver PDF">
                      <ActionIcon variant="subtle" onClick={() => setViewing(f)} aria-label="Ver PDF">
                        <IconEye size={18} />
                      </ActionIcon>
                    </Tooltip>
                    <Tooltip label="Guardar PDF">
                      <ActionIcon variant="subtle" onClick={() => savePdf(f, fileNameOf(f))} aria-label="Guardar PDF">
                        <IconDeviceFloppy size={18} />
                      </ActionIcon>
                    </Tooltip>
                    <Menu position="bottom-end" withinPortal>
                      <Menu.Target>
                        <ActionIcon variant="subtle" color="gray" aria-label="Más acciones">
                          <IconDots size={18} />
                        </ActionIcon>
                      </Menu.Target>
                      <Menu.Dropdown>
                        {f.status === "borrador" ? (
                          <>
                            <Menu.Item leftSection={<IconPencil size={16} />} onClick={() => open({ kind: "invoice", invoice: f })}>
                              Editar
                            </Menu.Item>
                            <Menu.Item leftSection={<IconCheck size={16} />} onClick={() => issue(f)}>
                              Emitir
                            </Menu.Item>
                            <Menu.Divider />
                            <Menu.Item
                              color="red"
                              leftSection={<IconTrash size={16} />}
                              onClick={() => deleteWithUndo(() => api.deleteInvoice(f.id), "Borrador borrado", load)}
                            >
                              Borrar borrador
                            </Menu.Item>
                          </>
                        ) : (
                          <>
                            {f.paidOn ? (
                              <Menu.Item leftSection={<IconArrowBackUp size={16} />} onClick={() => run(() => api.setInvoicePaid(f.id, null), "Marcada como no cobrada")}>
                                Quitar «cobrada»
                              </Menu.Item>
                            ) : (
                              <Menu.Item leftSection={<IconCash size={16} />} onClick={() => run(() => api.setInvoicePaid(f.id, todayIso()), "Marcada como cobrada hoy")}>
                                Marcar cobrada hoy
                              </Menu.Item>
                            )}
                            {f.rectifiesId == null && (
                              <Menu.Item leftSection={<IconArrowBackUp size={16} />} onClick={() => rectify(f)}>
                                Hacer rectificativa
                              </Menu.Item>
                            )}
                          </>
                        )}
                      </Menu.Dropdown>
                    </Menu>
                  </Group>
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
    );

  return (
    <Stack gap="lg">
      <Group justify="space-between" align="flex-end" data-tour="facturas-cabecera">
        <div>
          <Title order={2}>Facturas</Title>
          <Text c="dimmed">Facturas a tus clientes, en PDF. Las de cada mes, con un clic desde una plantilla.</Text>
        </div>
        <Group gap="xs">
          <Select data-tour="facturas-anio" data={years} value={year} onChange={(y) => y && setYear(y)} w={100} allowDeselect={false} aria-label="Año" />
          <Button data-tour="facturas-nueva" leftSection={<IconPlus size={18} />} onClick={() => open({ kind: "invoice", invoice: null })}>
            Nueva factura
          </Button>
        </Group>
      </Group>

      {error && <Alert color="red">{error}</Alert>}

      {noSetup && (
        <Alert color="blue" title="Para empezar">
          <Stack gap="xs">
            <Text size="sm">
              Apunta primero <b>quién factura</b> (tú como autónomo, tu sociedad…, cada uno con sus datos y su numeración) y{" "}
              <b>a quién</b>. Luego podrás hacer plantillas para las facturas que se repiten cada mes. También puedes darlos de alta desde la misma factura: en sus listas, la última opción es <b>Añadir…</b>.
            </Text>
            <Group gap="xs">
              {issuers.length === 0 && (
                <Button size="xs" leftSection={<IconUser size={16} />} onClick={() => open({ kind: "issuer", issuer: null })}>
                  Añadir quién factura
                </Button>
              )}
              {clients.length === 0 && (
                <Button size="xs" variant="light" leftSection={<IconBuildingStore size={16} />} onClick={() => open({ kind: "client", client: null })}>
                  Añadir un cliente
                </Button>
              )}
            </Group>
          </Stack>
        </Alert>
      )}

      {templates.length > 0 && (
        <SimpleGrid cols={{ base: 1, md: 2, lg: 3 }} data-tour="facturas-tarjetas">
          {templates.map((t) => (
            <Paper key={t.id} withBorder radius="md" p="md" style={{ borderLeft: `5px solid ${colorHex(t.color)}` }}>
              <Stack gap={6} h="100%" justify="space-between">
                <div>
                  <Text fw={700}>{t.name}</Text>
                  <Text size="sm" c="dimmed">
                    {t.issuerName} → {t.clientName ?? "sin cliente"}
                  </Text>
                  <Text size="xs" c="dimmed" mt={4}>
                    {t.lastDate ? `Última: ${fmtDate(t.lastDate)} · ${fmtEuros(t.lastTotalCents)}` : "Todavía sin facturas"}
                  </Text>
                </div>
                <Button
                  mt="xs"
                  variant="light"
                  leftSection={<IconFileEuro size={18} />}
                  loading={making === t.id}
                  onClick={() => fromTemplate(t)}
                >
                  Hacer la factura de {dayjs(suggestedInvoiceDate()).format("MMMM")}
                </Button>
              </Stack>
            </Paper>
          ))}
        </SimpleGrid>
      )}

      <SimpleGrid cols={{ base: 2, lg: 4 }} data-tour="facturas-resumen">
        <StatTile label={`Facturado en ${year}`} value={fmtEuros(stats.total)} hint={`${stats.count} facturas emitidas`} />
        <StatTile label="Base imponible" value={fmtEuros(stats.base)} hint="Sin IVA ni retenciones" />
        <StatTile
          label="Pendiente de cobro"
          value={fmtEuros(stats.pending)}
          hint={stats.pendingCount === 0 ? "Todo cobrado" : `${stats.pendingCount} facturas`}
        />
        <StatTile label="Borradores" value={String(stats.drafts)} hint={stats.drafts ? "Sin número: falta emitirlos" : "Ninguno pendiente"} />
      </SimpleGrid>

      <Tabs value={tab} onChange={(t) => t && setTab(t as Tab)}>
        <Tabs.List>
          <Tabs.Tab data-tour="facturas-tab-facturas" value="facturas" leftSection={<IconFileEuro size={16} />}>
            Facturas
          </Tabs.Tab>
          <Tabs.Tab data-tour="facturas-tab-plantillas" value="plantillas" leftSection={<IconTemplate size={16} />}>
            Plantillas
          </Tabs.Tab>
          <Tabs.Tab data-tour="facturas-tab-emisores" value="emisores" leftSection={<IconUser size={16} />}>
            Quién factura
          </Tabs.Tab>
          <Tabs.Tab data-tour="facturas-tab-clientes" value="clientes" leftSection={<IconBuildingStore size={16} />}>
            Clientes
          </Tabs.Tab>
        </Tabs.List>

        <Tabs.Panel value="facturas" pt="md">
          <Card withBorder padding={0} data-tour="facturas-lista">
            {invoiceTable}
          </Card>
        </Tabs.Panel>

        <Tabs.Panel value="plantillas" pt="md">
          <Stack data-tour="facturas-plantillas">
            <Group justify="space-between">
              <Text size="sm" c="dimmed">
                Las facturas que se repiten: quién factura, a quién, los conceptos y los impuestos. «{"{mes}"}» se cambia por el mes.
              </Text>
              <Button variant="light" leftSection={<IconPlus size={16} />} onClick={() => open({ kind: "template", template: null })}>
                Nueva plantilla
              </Button>
            </Group>
            <Card withBorder padding={0}>
              <Table verticalSpacing="sm" horizontalSpacing="md" highlightOnHover>
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>Plantilla</Table.Th>
                    <Table.Th>Quién factura</Table.Th>
                    <Table.Th>Cliente</Table.Th>
                    <Table.Th>Impuestos</Table.Th>
                    <Table.Th w={60} />
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {templates.length === 0 && (
                    <Table.Tr>
                      <Table.Td colSpan={5}>
                        <Text c="dimmed" ta="center" py="md">
                          Sin plantillas todavía.
                        </Text>
                      </Table.Td>
                    </Table.Tr>
                  )}
                  {templates.map((t) => (
                    <Table.Tr key={t.id} className="clickable-row" onClick={() => open({ kind: "template", template: t })}>
                      <Table.Td>
                        <Text size="sm" fw={600}>
                          {t.name}
                        </Text>
                      </Table.Td>
                      <Table.Td>
                        <Group gap={8} wrap="nowrap">
                          <ColorSwatch color={colorHex(t.color)} size={12} />
                          <Text size="sm">{t.issuerName}</Text>
                        </Group>
                      </Table.Td>
                      <Table.Td>
                        <Text size="sm">{t.clientName ?? "—"}</Text>
                      </Table.Td>
                      <Table.Td>
                        <Text size="sm">
                          IVA {fmtRate(t.vatBp)}
                          {t.irpfBp > 0 && ` · IRPF ${fmtRate(t.irpfBp)}`}
                        </Text>
                      </Table.Td>
                      <Table.Td onClick={(ev) => ev.stopPropagation()}>
                        <ActionIcon
                          variant="subtle"
                          color="red"
                          aria-label="Borrar plantilla"
                          onClick={() => deleteWithUndo(() => api.deleteInvoiceTemplate(t.id), "Plantilla borrada", load)}
                        >
                          <IconTrash size={16} />
                        </ActionIcon>
                      </Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            </Card>
          </Stack>
        </Tabs.Panel>

        <Tabs.Panel value="emisores" pt="md">
          <Stack data-tour="facturas-emisores">
            <Group justify="space-between">
              <Text size="sm" c="dimmed">
                Tú como autónomo, tu sociedad u otra empresa: cada uno con sus datos, su numeración y sus impuestos de siempre.
              </Text>
              <Button data-tour="facturas-nuevo-emisor" variant="light" leftSection={<IconPlus size={16} />} onClick={() => open({ kind: "issuer", issuer: null })}>
                Añadir
              </Button>
            </Group>
            <SimpleGrid cols={{ base: 1, md: 2 }}>
              {issuers.map((i) => (
                <Paper
                  key={i.id}
                  withBorder
                  radius="md"
                  p="md"
                  className="clickable-row"
                  style={{ borderTop: `5px solid ${colorHex(i.color)}`, opacity: i.active ? 1 : 0.55 }}
                  onClick={() => open({ kind: "issuer", issuer: i })}
                >
                  <Group justify="space-between" align="flex-start" wrap="nowrap">
                    <div>
                      <Text fw={700}>{i.name}</Text>
                      <Text size="sm" c="dimmed">
                        {i.taxId ?? "Sin NIF/CIF"}
                      </Text>
                    </div>
                    {!i.active && <Badge color="gray">Archivado</Badge>}
                  </Group>
                  <Text size="sm" mt="xs">
                    IVA {fmtRate(i.vatBp)} · {i.irpfBp > 0 ? `retención IRPF ${fmtRate(i.irpfBp)}` : "sin retención"}
                  </Text>
                  <Text size="sm" c="dimmed">
                    Próxima factura: <b>{nextNumber(i, false)}</b> · {i.issued} emitidas
                  </Text>
                  {(!i.taxId || !i.address) && (
                    <Text size="xs" c="orange.8" mt={4}>
                      Faltan el NIF/CIF o la dirección: hacen falta para emitir.
                    </Text>
                  )}
                  <Group mt="xs" onClick={(ev) => ev.stopPropagation()}>
                    <Button
                      size="compact-xs"
                      variant="subtle"
                      color="gray"
                      onClick={() =>
                        run(() => api.setInvoiceIssuerActive(i.id, !i.active), i.active ? "Archivado: ya no sale al hacer facturas" : "Recuperado")
                      }
                    >
                      {i.active ? "Archivar" : "Recuperar"}
                    </Button>
                  </Group>
                </Paper>
              ))}
            </SimpleGrid>
          </Stack>
        </Tabs.Panel>

        <Tabs.Panel value="clientes" pt="md">
          <Stack data-tour="facturas-clientes">
            <Group justify="space-between">
              <Text size="sm" c="dimmed">
                A quién facturas. El NIF/CIF y la dirección hacen falta para emitirle una factura.
              </Text>
              <Button variant="light" leftSection={<IconPlus size={16} />} onClick={() => open({ kind: "client", client: null })}>
                Añadir cliente
              </Button>
            </Group>
            <Card withBorder padding={0}>
              <Table verticalSpacing="sm" horizontalSpacing="md" highlightOnHover>
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>Cliente</Table.Th>
                    <Table.Th>NIF/CIF</Table.Th>
                    <Table.Th>Dirección</Table.Th>
                    <Table.Th w={140} />
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {clients.map((c) => (
                    <Table.Tr
                      key={c.id}
                      className="clickable-row"
                      style={{ opacity: c.active ? 1 : 0.55 }}
                      onClick={() => open({ kind: "client", client: c })}
                    >
                      <Table.Td>
                        <Text size="sm" fw={600}>
                          {c.name}
                        </Text>
                      </Table.Td>
                      <Table.Td>
                        <Text size="sm" c={c.taxId ? undefined : "orange.8"}>
                          {c.taxId ?? "Falta"}
                        </Text>
                      </Table.Td>
                      <Table.Td>
                        <Text size="sm" c={c.address ? undefined : "orange.8"} style={{ whiteSpace: "pre-line" }}>
                          {c.address ?? "Falta"}
                        </Text>
                      </Table.Td>
                      <Table.Td onClick={(ev) => ev.stopPropagation()}>
                        <Button
                          size="compact-xs"
                          variant="subtle"
                          color="gray"
                          onClick={() => run(() => api.setInvoiceClientActive(c.id, !c.active), c.active ? "Cliente archivado" : "Cliente recuperado")}
                        >
                          {c.active ? "Archivar" : "Recuperar"}
                        </Button>
                      </Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            </Card>
          </Stack>
        </Tabs.Panel>
      </Tabs>

      <Modal
        opened={edit !== null}
        onClose={() => setEdit(null)}
        size={edit?.kind === "client" ? "lg" : "xl"}
        title={
          <Text fw={600} size="lg">
            {edit?.kind === "invoice"
              ? edit.invoice?.rectifiesId != null
                ? "Factura rectificativa"
                : edit.invoice
                  ? "Borrador de factura"
                  : "Nueva factura"
              : edit?.kind === "template"
                ? edit.template
                  ? "Plantilla"
                  : "Nueva plantilla"
                : edit?.kind === "issuer"
                  ? edit.issuer
                    ? edit.issuer.name
                    : "Quién factura"
                  : edit?.client
                    ? edit.client.name
                    : "Nuevo cliente"}
          </Text>
        }
      >
        {edit?.kind === "invoice" && (
          <InvoiceForm
            key={edit.key}
            onCreated={load}
            invoice={edit.invoice}
            issuers={activeIssuers}
            clients={activeClients}
            onCancel={() => setEdit(null)}
            onSaved={(f, issued) => {
              setEdit(null);
              load();
              notifications.show({ color: "teal", message: issued ? `Factura ${f.number} emitida` : "Borrador guardado" });
              if (issued) setViewing(f);
            }}
          />
        )}
        {edit?.kind === "template" && (
          <TemplateForm
            key={edit.key}
            onCreated={load}
            template={edit.template}
            issuers={activeIssuers}
            clients={activeClients}
            onCancel={() => setEdit(null)}
            onSaved={() => {
              setEdit(null);
              load();
              notifications.show({ color: "teal", message: "Plantilla guardada" });
            }}
          />
        )}
        {edit?.kind === "issuer" && (
          <IssuerForm
            key={edit.key}
            issuer={edit.issuer}
            onCancel={() => setEdit(null)}
            onSaved={() => {
              setEdit(null);
              load();
              notifications.show({ color: "teal", message: "Datos guardados" });
            }}
          />
        )}
        {edit?.kind === "client" && (
          <ClientForm
            key={edit.key}
            client={edit.client}
            onCancel={() => setEdit(null)}
            onSaved={() => {
              setEdit(null);
              load();
              notifications.show({ color: "teal", message: "Cliente guardado" });
            }}
          />
        )}
      </Modal>

      <Modal
        opened={viewing !== null}
        onClose={() => setViewing(null)}
        size="xl"
        title={
          <Group gap="sm">
            <Text fw={600} size="lg">
              {viewing?.number ? `Factura ${viewing.number}` : "Borrador de factura"} · {viewing?.client.name}
            </Text>
            {viewing && (
              <Button size="xs" variant="light" leftSection={<IconDeviceFloppy size={16} />} onClick={() => savePdf(viewing, fileNameOf(viewing))}>
                Guardar PDF
              </Button>
            )}
          </Group>
        }
      >
        {viewing && <AttachmentViewer key={viewing.id + (viewing.number ?? "")} load={() => api.invoicePdf(viewing.id)} />}
      </Modal>
    </Stack>
  );
}

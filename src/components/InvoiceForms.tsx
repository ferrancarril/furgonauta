// Formularios de facturas: líneas, impuestos, factura, plantilla, emisor y cliente.
import { useState } from "react";
import {
  ActionIcon,
  Alert,
  Button,
  ColorSwatch,
  Group,
  NumberInput,
  Paper,
  SimpleGrid,
  Stack,
  Text,
  Textarea,
  TextInput,
  Tooltip,
} from "@mantine/core";
import { DateInput } from "@mantine/dates";
import { useForm } from "@mantine/form";
import { IconCheck, IconPlus, IconTrash } from "@tabler/icons-react";

import {
  api,
  errorMessage,
  type Client,
  type ClientInput,
  type Invoice,
  type InvoiceInput,
  type InvoiceLine,
  type InvoiceTemplate,
  type Issuer,
  type IssuerInput,
  type TemplateInput,
} from "../api";
import { confirmAction } from "../lib/confirm";
import { fmtEuros, todayIso } from "../lib/format";
import { colorHex, fmtRate, INVOICE_COLORS, invoiceTotals, IRPF_CHOICES, lineAmount, suggestedInvoiceDate } from "../lib/invoices";
import { CreatableSelect } from "./CreatableSelect";

// ---------------------------------------------------------------------------
// Líneas e impuestos
// ---------------------------------------------------------------------------

/** Línea tal como se escribe en pantalla: cantidad y precio en unidades y euros. */
export interface EditLine {
  description: string;
  quantity: number | string;
  price: number | string;
}

const toLine = (e: EditLine): InvoiceLine => ({
  description: e.description,
  quantityCentis: Math.round(Number(e.quantity || 0) * 100),
  unitPriceCents: Math.round(Number(e.price || 0) * 100),
});
const fromLine = (l: InvoiceLine): EditLine => ({
  description: l.description,
  quantity: l.quantityCentis / 100,
  price: l.unitPriceCents / 100,
});
const emptyLine = (): EditLine => ({ description: "", quantity: 1, price: "" });
const money = { thousandSeparator: ".", decimalSeparator: ",", decimalScale: 2, hideControls: true } as const;

function LinesEditor({
  lines,
  onChange,
  hint,
}: {
  lines: EditLine[];
  onChange: (lines: EditLine[]) => void;
  hint?: string;
}) {
  const set = (i: number, patch: Partial<EditLine>) => onChange(lines.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  return (
    <Stack gap={6} data-tour="factura-lineas">
      <Group gap="xs" wrap="nowrap">
        <Text size="sm" fw={500} style={{ flex: 1 }}>
          Concepto
        </Text>
        <Text size="sm" fw={500} w={80}>
          Cantidad
        </Text>
        <Text size="sm" fw={500} w={120}>
          Precio
        </Text>
        <Text size="sm" fw={500} w={110} ta="right">
          Importe
        </Text>
        <div style={{ width: 28 }} />
      </Group>
      {lines.map((l, i) => (
        <Group key={i} gap="xs" wrap="nowrap" align="flex-start">
          <Textarea
            style={{ flex: 1 }}
            autosize
            minRows={1}
            placeholder="Servicios de transporte de {mes}"
            value={l.description}
            onChange={(e) => set(i, { description: e.currentTarget.value })}
            aria-label="Concepto"
          />
          <NumberInput w={80} {...money} value={l.quantity} onChange={(v) => set(i, { quantity: v })} aria-label="Cantidad" />
          <NumberInput w={120} {...money} suffix=" €" value={l.price} onChange={(v) => set(i, { price: v })} aria-label="Precio" />
          <Text w={110} ta="right" fw={600} pt={6}>
            {fmtEuros(lineAmount(toLine(l)))}
          </Text>
          <ActionIcon
            variant="subtle"
            color="gray"
            mt={4}
            aria-label="Quitar línea"
            disabled={lines.length === 1}
            onClick={() => onChange(lines.filter((_, j) => j !== i))}
          >
            <IconTrash size={16} />
          </ActionIcon>
        </Group>
      ))}
      <Group justify="space-between">
        <Button variant="subtle" size="compact-sm" leftSection={<IconPlus size={14} />} onClick={() => onChange([...lines, emptyLine()])}>
          Añadir línea
        </Button>
        {hint && (
          <Text size="xs" c="dimmed">
            {hint}
          </Text>
        )}
      </Group>
    </Stack>
  );
}

function TaxFields({
  vat,
  irpf,
  onVat,
  onIrpf,
}: {
  vat: number | string;
  irpf: number | string;
  onVat: (v: number | string) => void;
  onIrpf: (v: number | string) => void;
}) {
  return (
    <SimpleGrid cols={2} data-tour="factura-impuestos">
      <NumberInput label="IVA" {...money} suffix=" %" value={vat} onChange={onVat} description="Lo normal es 21 %" />
      <div>
        <NumberInput
          label="Retención de IRPF"
          {...money}
          suffix=" %"
          value={irpf}
          onChange={onIrpf}
          description="Se resta del total. Si dudas, pregúntalo a tu gestoría"
        />
        <Group gap={4} mt={6}>
          {IRPF_CHOICES.map((c) => (
            <Tooltip key={c.bp} label={c.hint} withArrow>
              <Button
                size="compact-xs"
                variant={Math.round(Number(irpf || 0) * 100) === c.bp ? "filled" : "default"}
                onClick={() => onIrpf(c.bp / 100)}
              >
                {c.label}
              </Button>
            </Tooltip>
          ))}
        </Group>
      </div>
    </SimpleGrid>
  );
}

function TotalsBox({ lines, vat, irpf }: { lines: EditLine[]; vat: number | string; irpf: number | string }) {
  const vatBp = Math.round(Number(vat || 0) * 100);
  const irpfBp = Math.round(Number(irpf || 0) * 100);
  const t = invoiceTotals(lines.map(toLine), vatBp, irpfBp);
  const row = (label: string, cents: number, strong = false) => (
    <Group justify="space-between">
      <Text size={strong ? "lg" : "sm"} fw={strong ? 700 : 400} c={strong ? undefined : "dimmed"}>
        {label}
      </Text>
      <Text size={strong ? "lg" : "sm"} fw={strong ? 700 : 500}>
        {fmtEuros(cents)}
      </Text>
    </Group>
  );
  return (
    <Paper withBorder p="sm" radius="md" bg="var(--mantine-color-gray-0)" ml="auto" w={320} data-tour="factura-totales">
      <Stack gap={4}>
        {row("Base imponible", t.baseCents)}
        {row(`IVA ${fmtRate(vatBp)}`, t.vatCents)}
        {irpfBp > 0 && row(`Retención IRPF ${fmtRate(irpfBp)}`, -t.irpfCents)}
        {row("Total", t.totalCents, true)}
      </Stack>
    </Paper>
  );
}

const pct = (v: number | string) => Math.round(Number(v || 0) * 100);

// ---------------------------------------------------------------------------
// Factura
// ---------------------------------------------------------------------------

interface InvoiceValues {
  issuerId: string | null;
  clientId: string | null;
  issueDate: string | null;
  dueDate: string | null;
  lines: EditLine[];
  vat: number | string;
  irpf: number | string;
  notes: string;
  rectifyReason: string;
}

/** Número que tomará la factura al emitirla. */
export const nextNumber = (issuer: Issuer, rect: boolean) =>
  rect ? `${issuer.rectSeries}${issuer.nextRectNumber}` : `${issuer.series}${issuer.nextNumber}`;

export function InvoiceForm({
  invoice,
  issuers,
  clients,
  onSaved,
  onCancel,
  onCreated,
}: {
  invoice: Invoice | null;
  issuers: Issuer[];
  clients: Client[];
  onSaved: (f: Invoice, issued: boolean) => void;
  onCancel: () => void;
  /** Tras dar de alta algo desde una de sus listas, para que la pantalla las recargue. */
  onCreated?: () => void;
}) {
  const rect = invoice?.rectifiesId != null;
  const first = issuers.length === 1 ? issuers[0] : undefined;
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const form = useForm<InvoiceValues>({
    initialValues: {
      issuerId: invoice ? String(invoice.issuerId) : first ? String(first.id) : null,
      clientId: invoice ? String(invoice.clientId) : clients.length === 1 ? String(clients[0].id) : null,
      issueDate: invoice?.issueDate ?? todayIso(),
      dueDate: invoice?.dueDate ?? null,
      lines: invoice?.lines.length ? invoice.lines.map(fromLine) : [emptyLine()],
      vat: (invoice?.vatBp ?? first?.vatBp ?? 2100) / 100,
      irpf: (invoice?.irpfBp ?? first?.irpfBp ?? 0) / 100,
      notes: invoice?.notes ?? "",
      rectifyReason: invoice?.rectifyReason ?? "",
    },
    validate: {
      issuerId: (v) => (v ? null : "Elige quién factura"),
      clientId: (v) => (v ? null : "Elige el cliente"),
      issueDate: (v) => (v ? null : "Pon la fecha"),
    },
  });
  const v = form.values;
  const issuer = issuers.find((i) => String(i.id) === v.issuerId);

  function pickIssuer(id: string | null) {
    form.setFieldValue("issuerId", id);
    const i = issuers.find((x) => String(x.id) === id);
    // Al cambiar de emisor se ponen sus impuestos de siempre.
    if (i) {
      form.setFieldValue("vat", i.vatBp / 100);
      form.setFieldValue("irpf", i.irpfBp / 100);
    }
  }

  const input = (x: InvoiceValues): InvoiceInput => ({
    issuerId: Number(x.issuerId),
    clientId: Number(x.clientId),
    issueDate: x.issueDate!,
    dueDate: x.dueDate,
    lines: x.lines.map(toLine),
    vatBp: pct(x.vat),
    irpfBp: pct(x.irpf),
    notes: x.notes || null,
    rectifyReason: x.rectifyReason || null,
  });

  async function save(x: InvoiceValues, issue: boolean) {
    setSaving(true);
    setError(null);
    try {
      let f = invoice ? await api.updateInvoice(invoice.id, input(x)) : await api.createInvoice(input(x));
      if (issue) {
        const i = issuers.find((y) => y.id === f.issuerId);
        const ok = await confirmAction({
          title: "Emitir la factura",
          message: `Tendrá el número ${i ? nextNumber(i, rect) : "siguiente"} y ya no se podrá cambiar ni borrar: si hay un error, se corrige con una factura rectificativa. Revisa el PDF antes si quieres (queda guardada como borrador).`,
          confirmLabel: "Emitir",
        });
        if (!ok) {
          onSaved(f, false);
          return;
        }
        f = await api.issueInvoice(f.id);
      }
      onSaved(f, issue);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={form.onSubmit((x) => save(x, false))}>
      <Stack>
        {rect && (
          <Alert color="yellow">
            Rectificativa de la factura {invoice?.rectifiesNumber}. Viene con las líneas en negativo, que anulan la factura entera:
            si solo hay que corregir una parte, deja la diferencia.
          </Alert>
        )}
        <SimpleGrid cols={2}>
          <CreatableSelect create="emisor" onCreated={onCreated}
            label="Quién factura"
            data={issuers.map((i) => ({ value: String(i.id), label: i.name }))}
            required
            disabled={rect}
            leftSection={issuer ? <ColorSwatch color={colorHex(issuer.color)} size={14} /> : undefined}
            {...form.getInputProps("issuerId")}
            onChange={pickIssuer}
          />
          <CreatableSelect create="cliente" onCreated={onCreated}
            label="Cliente"
            data={clients.map((c) => ({ value: String(c.id), label: c.name }))}
            searchable
            required
            {...form.getInputProps("clientId")}
          />
        </SimpleGrid>
        <SimpleGrid cols={3}>
          <DateInput label="Fecha" valueFormat="DD/MM/YYYY" required {...form.getInputProps("issueDate")} />
          <DateInput label="Vencimiento" valueFormat="DD/MM/YYYY" clearable minDate={v.issueDate ?? undefined} {...form.getInputProps("dueDate")} />
          <Stack gap={2} justify="flex-end">
            <Button variant="subtle" size="compact-sm" onClick={() => form.setFieldValue("issueDate", suggestedInvoiceDate())}>
              Último día del mes
            </Button>
          </Stack>
        </SimpleGrid>
        <LinesEditor lines={v.lines} onChange={(l) => form.setFieldValue("lines", l)} />
        <TaxFields vat={v.vat} irpf={v.irpf} onVat={(x) => form.setFieldValue("vat", x)} onIrpf={(x) => form.setFieldValue("irpf", x)} />
        <TotalsBox lines={v.lines} vat={v.vat} irpf={v.irpf} />
        {rect && <TextInput label="Motivo de la rectificación" required placeholder="Importe equivocado, servicio no prestado…" {...form.getInputProps("rectifyReason")} />}
        <Textarea label="Observaciones" description="Salen en la factura" autosize minRows={1} {...form.getInputProps("notes")} />
        {error && <Alert color="red">{error}</Alert>}
        <Group justify="flex-end" data-tour="factura-botones">
          <Button variant="default" onClick={onCancel} data-tour="formulario-cancelar">
            Cancelar
          </Button>
          <Button type="submit" variant="light" loading={saving}>
            Guardar borrador
          </Button>
          <Button
            leftSection={<IconCheck size={18} />}
            loading={saving}
            onClick={() => {
              const r = form.validate();
              if (!r.hasErrors) save(form.values, true);
            }}
          >
            Guardar y emitir
          </Button>
        </Group>
      </Stack>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Plantilla
// ---------------------------------------------------------------------------

interface TemplateValues {
  name: string;
  issuerId: string | null;
  clientId: string | null;
  lines: EditLine[];
  vat: number | string;
  irpf: number | string;
  notes: string;
}

export function TemplateForm({
  template,
  issuers,
  clients,
  onSaved,
  onCancel,
  onCreated,
}: {
  template: InvoiceTemplate | null;
  issuers: Issuer[];
  clients: Client[];
  onSaved: () => void;
  onCancel: () => void;
  /** Tras dar de alta algo desde una de sus listas, para que la pantalla las recargue. */
  onCreated?: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const first = issuers.length === 1 ? issuers[0] : undefined;
  const form = useForm<TemplateValues>({
    initialValues: {
      name: template?.name ?? "",
      issuerId: template ? String(template.issuerId) : first ? String(first.id) : null,
      clientId: template?.clientId != null ? String(template.clientId) : null,
      lines: template?.lines.length ? template.lines.map(fromLine) : [{ description: "Servicios de transporte de {mes}", quantity: 1, price: "" }],
      vat: (template?.vatBp ?? first?.vatBp ?? 2100) / 100,
      irpf: (template?.irpfBp ?? first?.irpfBp ?? 0) / 100,
      notes: template?.notes ?? "",
    },
    validate: {
      name: (x) => (x.trim() ? null : "Ponle un nombre"),
      issuerId: (x) => (x ? null : "Elige quién factura"),
      clientId: (x) => (x ? null : "Elige el cliente"),
    },
  });
  const v = form.values;

  async function save(x: TemplateValues) {
    setSaving(true);
    setError(null);
    const input: TemplateInput = {
      name: x.name,
      issuerId: Number(x.issuerId),
      clientId: x.clientId ? Number(x.clientId) : null,
      lines: x.lines.map(toLine),
      vatBp: pct(x.vat),
      irpfBp: pct(x.irpf),
      notes: x.notes || null,
    };
    try {
      if (template) await api.updateInvoiceTemplate(template.id, input);
      else await api.createInvoiceTemplate(input);
      onSaved();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={form.onSubmit(save)}>
      <Stack>
        <TextInput label="Nombre de la plantilla" placeholder="Mensual · Grandes Almacenes" required data-autofocus {...form.getInputProps("name")} />
        <SimpleGrid cols={2}>
          <CreatableSelect create="emisor" onCreated={onCreated}
            label="Quién factura"
            data={issuers.map((i) => ({ value: String(i.id), label: i.name }))}
            required
            {...form.getInputProps("issuerId")}
            onChange={(id) => {
              form.setFieldValue("issuerId", id);
              const i = issuers.find((y) => String(y.id) === id);
              if (i) {
                form.setFieldValue("vat", i.vatBp / 100);
                form.setFieldValue("irpf", i.irpfBp / 100);
              }
            }}
          />
          <CreatableSelect create="cliente" onCreated={onCreated}
            label="Cliente"
            data={clients.map((c) => ({ value: String(c.id), label: c.name }))}
            searchable
            required
            {...form.getInputProps("clientId")}
          />
        </SimpleGrid>
        <LinesEditor
          lines={v.lines}
          onChange={(l) => form.setFieldValue("lines", l)}
          hint="{mes} se cambia por el mes de la factura: «diciembre de 2026». El precio puede quedar vacío si cambia cada mes."
        />
        <TaxFields vat={v.vat} irpf={v.irpf} onVat={(x) => form.setFieldValue("vat", x)} onIrpf={(x) => form.setFieldValue("irpf", x)} />
        <Textarea label="Observaciones" description="Salen en cada factura" autosize minRows={1} {...form.getInputProps("notes")} />
        {error && <Alert color="red">{error}</Alert>}
        <Group justify="flex-end">
          <Button variant="default" onClick={onCancel} data-tour="formulario-cancelar">
            Cancelar
          </Button>
          <Button type="submit" loading={saving}>
            Guardar
          </Button>
        </Group>
      </Stack>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Emisor
// ---------------------------------------------------------------------------

interface IssuerValues {
  name: string;
  taxId: string;
  address: string;
  phone: string;
  email: string;
  iban: string;
  series: string;
  nextNumber: number | string;
  rectSeries: string;
  nextRectNumber: number | string;
  vat: number | string;
  irpf: number | string;
  color: Issuer["color"];
  footer: string;
}

export function IssuerForm({ issuer, onSaved, onCancel }: { issuer: Issuer | null; onSaved: (saved: Issuer) => void; onCancel: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const form = useForm<IssuerValues>({
    initialValues: {
      name: issuer?.name ?? "",
      taxId: issuer?.taxId ?? "",
      address: issuer?.address ?? "",
      phone: issuer?.phone ?? "",
      email: issuer?.email ?? "",
      iban: issuer?.iban ?? "",
      series: issuer?.series ?? "",
      nextNumber: issuer?.nextNumber ?? 1,
      rectSeries: issuer?.rectSeries ?? "R",
      nextRectNumber: issuer?.nextRectNumber ?? 1,
      vat: (issuer?.vatBp ?? 2100) / 100,
      irpf: (issuer?.irpfBp ?? 0) / 100,
      color: issuer?.color ?? "azul",
      footer: issuer?.footer ?? "",
    },
    validate: { name: (x) => (x.trim() ? null : "Pon el nombre") },
  });
  const v = form.values;

  async function save(x: IssuerValues) {
    setSaving(true);
    setError(null);
    const input: IssuerInput = {
      name: x.name,
      taxId: x.taxId || null,
      address: x.address || null,
      phone: x.phone || null,
      email: x.email || null,
      iban: x.iban || null,
      series: x.series,
      nextNumber: Number(x.nextNumber || 1),
      rectSeries: x.rectSeries,
      nextRectNumber: Number(x.nextRectNumber || 1),
      vatBp: pct(x.vat),
      irpfBp: pct(x.irpf),
      color: x.color,
      footer: x.footer || null,
    };
    try {
      const saved = issuer ? await api.updateInvoiceIssuer(issuer.id, input) : await api.createInvoiceIssuer(input);
      onSaved(saved);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={form.onSubmit(save)}>
      <Stack>
        <SimpleGrid cols={2}>
          <TextInput label="Nombre o razón social" placeholder="Tu nombre, o el de la sociedad" required data-autofocus {...form.getInputProps("name")} />
          <TextInput label="NIF / CIF" {...form.getInputProps("taxId")} />
        </SimpleGrid>
        <Textarea label="Dirección" autosize minRows={2} placeholder={"Calle, número\nCódigo postal y población"} {...form.getInputProps("address")} />
        <SimpleGrid cols={3}>
          <TextInput label="Teléfono" {...form.getInputProps("phone")} />
          <TextInput label="Correo" {...form.getInputProps("email")} />
          <TextInput label="IBAN para cobrar" description="Sale en la factura" {...form.getInputProps("iban")} />
        </SimpleGrid>
        <TaxFields vat={v.vat} irpf={v.irpf} onVat={(x) => form.setFieldValue("vat", x)} onIrpf={(x) => form.setFieldValue("irpf", x)} />
        <Paper withBorder p="sm" radius="md" data-tour="emisor-numeracion">
          <Text size="sm" fw={600} mb={4}>
            Numeración
          </Text>
          <Text size="xs" c="dimmed" mb="xs">
            Si ya hacías facturas en Word, pon como siguiente número el que te tocaba (la última más uno). La serie es lo que va
            delante del número, por ejemplo «2026-»; puede quedar vacía. Las rectificativas llevan su propia serie.
          </Text>
          <SimpleGrid cols={4}>
            <TextInput label="Serie" {...form.getInputProps("series")} />
            <NumberInput label="Siguiente número" min={1} allowDecimal={false} {...form.getInputProps("nextNumber")} />
            <TextInput label="Serie rectificativas" required {...form.getInputProps("rectSeries")} />
            <NumberInput label="Siguiente" min={1} allowDecimal={false} {...form.getInputProps("nextRectNumber")} />
          </SimpleGrid>
          <Text size="xs" c="dimmed" mt={6}>
            La próxima factura será la <b>{`${v.series}${v.nextNumber}`}</b> y la próxima rectificativa, la{" "}
            <b>{`${v.rectSeries}${v.nextRectNumber}`}</b>.
          </Text>
        </Paper>
        <div>
          <Text size="sm" fw={500} mb={4}>
            Color de sus facturas
          </Text>
          <Group gap="xs">
            {INVOICE_COLORS.map((c) => (
              <Tooltip key={c.value} label={c.label}>
                <ColorSwatch
                  component="button"
                  type="button"
                  color={c.hex}
                  size={30}
                  onClick={() => form.setFieldValue("color", c.value)}
                  style={{ cursor: "pointer", outline: v.color === c.value ? `3px solid ${c.hex}` : undefined, outlineOffset: 2 }}
                  aria-label={c.label}
                >
                  {v.color === c.value && <IconCheck size={16} color="white" />}
                </ColorSwatch>
              </Tooltip>
            ))}
          </Group>
        </div>
        <Textarea
          label="Texto al pie"
          description="Opcional: datos del registro mercantil de una sociedad, condiciones de pago…"
          autosize
          minRows={1}
          {...form.getInputProps("footer")}
        />
        {error && <Alert color="red">{error}</Alert>}
        <Group justify="flex-end">
          <Button variant="default" onClick={onCancel} data-tour="formulario-cancelar">
            Cancelar
          </Button>
          <Button type="submit" loading={saving}>
            Guardar
          </Button>
        </Group>
      </Stack>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Cliente
// ---------------------------------------------------------------------------

export function ClientForm({ client, onSaved, onCancel }: { client: Client | null; onSaved: (saved: Client) => void; onCancel: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const form = useForm<ClientInput & { taxId: string; address: string; email: string; notes: string }>({
    initialValues: {
      name: client?.name ?? "",
      taxId: client?.taxId ?? "",
      address: client?.address ?? "",
      email: client?.email ?? "",
      notes: client?.notes ?? "",
    },
    validate: { name: (x) => (x.trim() ? null : "Pon el nombre") },
  });

  async function save(x: typeof form.values) {
    setSaving(true);
    setError(null);
    const input: ClientInput = {
      name: x.name,
      taxId: x.taxId || null,
      address: x.address || null,
      email: x.email || null,
      notes: x.notes || null,
    };
    try {
      const saved = client ? await api.updateInvoiceClient(client.id, input) : await api.createInvoiceClient(input);
      onSaved(saved);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={form.onSubmit(save)}>
      <Stack>
        <SimpleGrid cols={2}>
          <TextInput label="Nombre o razón social" required data-autofocus {...form.getInputProps("name")} />
          <TextInput label="NIF / CIF" description="Hace falta para emitirle facturas" {...form.getInputProps("taxId")} />
        </SimpleGrid>
        <Textarea label="Dirección" description="También hace falta" autosize minRows={2} {...form.getInputProps("address")} />
        <TextInput label="Correo" {...form.getInputProps("email")} />
        <Textarea label="Notas" description="Para ti; no salen en la factura" autosize minRows={1} {...form.getInputProps("notes")} />
        {error && <Alert color="red">{error}</Alert>}
        <Group justify="flex-end">
          <Button variant="default" onClick={onCancel} data-tour="formulario-cancelar">
            Cancelar
          </Button>
          <Button type="submit" loading={saving}>
            Guardar
          </Button>
        </Group>
      </Stack>
    </form>
  );
}

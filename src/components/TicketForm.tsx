import { useMemo, useState } from "react";
import {
  Alert,
  Autocomplete,
  Button,
  Checkbox,
  FileInput,
  Group,
  NumberInput,
  SegmentedControl,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
  Textarea,
} from "@mantine/core";
import { DateInput } from "@mantine/dates";
import { useForm } from "@mantine/form";
import { IconPaperclip } from "@tabler/icons-react";

import { api, errorMessage, type Payment, type Ticket, type TicketInput } from "../api";
import { PHOTO_ACCEPT, preparePhoto } from "../lib/files";
import { fmtPricePerLiter, todayIso } from "../lib/format";
import { showAllWhenChosen } from "../lib/suggest";
import { CreatableSelect } from "./CreatableSelect";

export interface Option {
  value: string;
  label: string;
}

interface FormValues {
  ticketDate: string | null;
  vehicleId: string | null;
  payment: Payment;
  employeeId: string | null;
  amount: number | string;
  liters: number | string;
  station: string;
  invoiceNumber: string;
  withInvoice: boolean;
  notes: string;
}

/** Lo que se conserva al pulsar «Guardar y otro» para meter varios tickets seguidos. */
export interface TicketDefaults {
  ticketDate: string;
  payment: Payment;
  employeeId: number | null;
}

export default function TicketForm({
  ticket,
  defaults,
  vehicles,
  employees,
  stations,
  onSaved,
  onCancel,
  onCreated,
}: {
  ticket: Ticket | null;
  defaults?: TicketDefaults;
  vehicles: Option[];
  employees: Option[];
  stations: string[];
  onSaved: (again: TicketDefaults | null) => void;
  onCancel: () => void;
  /** Tras dar de alta algo desde una de sus listas, para que la pantalla las recargue. */
  onCreated?: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [photo, setPhoto] = useState<File | null>(null);
  // Si el ticket se guarda pero falla la foto, reintentar no debe crear un duplicado.
  const [savedId, setSavedId] = useState<number | null>(ticket?.id ?? null);

  const form = useForm<FormValues>({
    initialValues: {
      ticketDate: ticket?.ticketDate ?? defaults?.ticketDate ?? todayIso(),
      vehicleId: ticket ? String(ticket.vehicleId) : null,
      payment: ticket?.payment ?? defaults?.payment ?? "efectivo",
      employeeId: ticket?.employeeId != null
        ? String(ticket.employeeId)
        : defaults?.employeeId != null
          ? String(defaults.employeeId)
          : null,
      amount: ticket ? ticket.amountCents / 100 : "",
      liters: ticket?.litersCentis != null ? ticket.litersCentis / 100 : "",
      station: ticket?.station ?? "",
      invoiceNumber: ticket?.invoiceNumber ?? "",
      withInvoice: ticket?.withInvoice ?? false,
      notes: ticket?.notes ?? "",
    },
    validate: {
      ticketDate: (v) => (v ? null : "Indica la fecha"),
      vehicleId: (v) => (v ? null : "Elige el vehículo"),
      employeeId: (v, values) => (values.payment === "efectivo" && !v ? "¿Quién pagó?" : null),
      amount: (v) => (v === "" || Number(v) <= 0 ? "Indica el importe" : null),
    },
  });

  const v = form.values;
  const pricePerLiter = useMemo(() => {
    const amount = Number(v.amount);
    const liters = Number(v.liters);
    return amount > 0 && liters > 0 ? Math.round((amount / liters) * 100) : null;
  }, [v.amount, v.liters]);

  async function save(values: FormValues, again: boolean) {
    setSaving(true);
    setError(null);
    setPhotoError(null);
    const input: TicketInput = {
      ticketDate: values.ticketDate!,
      vehicleId: Number(values.vehicleId),
      employeeId: values.employeeId ? Number(values.employeeId) : null,
      payment: values.payment,
      amountCents: Math.round(Number(values.amount) * 100),
      litersCentis: values.liters === "" ? null : Math.round(Number(values.liters) * 100),
      station: values.station || null,
      invoiceNumber: values.invoiceNumber || null,
      withInvoice: values.withInvoice,
      notes: values.notes || null,
    };
    try {
      const saved =
        savedId != null ? await api.updateFuelTicket(savedId, input) : await api.createFuelTicket(input);
      setSavedId(saved.id);
      if (photo) {
        try {
          const p = await preparePhoto(photo);
          await api.setTicketPhoto(saved.id, p.base64, p.ext);
        } catch (e) {
          setPhotoError(`El ticket sí se ha guardado, pero la foto no: ${errorMessage(e)}. Prueba a adjuntarla otra vez.`);
          return;
        }
      }
      onSaved(again ? { ticketDate: input.ticketDate, payment: input.payment, employeeId: input.employeeId } : null);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  const submitAgain = () => {
    const result = form.validate();
    if (!result.hasErrors) save(form.values, true);
  };

  return (
    <form onSubmit={form.onSubmit((values) => save(values, false))}>
      <Stack gap="md">
        <SimpleGrid cols={2} data-tour="ticket-fecha-vehiculo">
          <DateInput
            label="Fecha del ticket"
            valueFormat="DD/MM/YYYY"
            maxDate={todayIso()}
            required
            {...form.getInputProps("ticketDate")}
          />
          <CreatableSelect create="vehiculo" onCreated={onCreated}
            label="Vehículo"
            placeholder="Matrícula"
            data={vehicles}
            searchable
            selectFirstOptionOnChange
            required
            data-autofocus
            nothingFoundMessage="No hay vehículos"
            {...form.getInputProps("vehicleId")}
          />
        </SimpleGrid>

        <div data-tour="ticket-pago">
          <Text size="sm" fw={500} mb={4}>
            Forma de pago
          </Text>
          <SegmentedControl
            fullWidth
            data={[
              { value: "efectivo", label: "Efectivo entregado al trabajador" },
              { value: "tarjeta", label: "Tarjeta de la empresa" },
              { value: "otro", label: "Lo pagué yo / otro" },
            ]}
            {...form.getInputProps("payment")}
          />
        </div>

        <CreatableSelect create="trabajador" onCreated={onCreated}
          label={v.payment === "efectivo" ? "Trabajador que pagó" : "Trabajador (opcional)"}
          description={
            v.payment === "efectivo"
              ? "Se descuenta del efectivo que tiene pendiente"
              : v.payment === "otro"
                ? "De tu bolsillo, por transferencia, cuenta en la gasolinera… No toca el efectivo de nadie"
                : undefined
          }
          data={employees}
          searchable
          selectFirstOptionOnChange
          clearable
          required={v.payment === "efectivo"}
          wrapperProps={{ "data-tour": "ticket-trabajador" }}
          nothingFoundMessage="Da de alta trabajadores en «Trabajadores»"
          {...form.getInputProps("employeeId")}
        />

        <SimpleGrid cols={3} style={{ alignItems: "end" }} data-tour="ticket-importe">
          <NumberInput
            label="Importe total"
            description="IVA incluido"
            required
            thousandSeparator="."
            decimalSeparator=","
            decimalScale={2}
            allowNegative={false}
            hideControls
            suffix=" €"
            {...form.getInputProps("amount")}
          />
          <NumberInput
            label="Litros"
            thousandSeparator="."
            decimalSeparator=","
            decimalScale={2}
            allowNegative={false}
            hideControls
            suffix=" l"
            {...form.getInputProps("liters")}
          />
          <TextInput
            label="Precio por litro"
            value={fmtPricePerLiter(pricePerLiter)}
            readOnly
            variant="filled"
            error={pricePerLiter != null && (pricePerLiter < 50 || pricePerLiter > 500) ? "¿Litros bien escritos?" : undefined}
          />
        </SimpleGrid>

        <SimpleGrid cols={2} data-tour="ticket-factura">
          <Autocomplete label="Gasolinera" placeholder="Repsol Getafe…" data={stations} filter={showAllWhenChosen} {...form.getInputProps("station")} />
          <TextInput label="Nº de factura" {...form.getInputProps("invoiceNumber")} />
        </SimpleGrid>
        <Checkbox
          label="Tiene factura (no solo el ticket)"
          {...form.getInputProps("withInvoice", { type: "checkbox" })}
        />

        <FileInput
          label={ticket?.hasPhoto ? "Sustituir foto o PDF" : "Foto o PDF del ticket"}
          placeholder="Elegir archivo…"
          accept={PHOTO_ACCEPT}
          clearable
          leftSection={<IconPaperclip size={16} />}
          value={photo}
          onChange={setPhoto}
        />

        <Textarea label="Notas" autosize minRows={1} {...form.getInputProps("notes")} />

        {photoError && (
          <Alert color="orange" title="Falta la foto">
            {photoError}
          </Alert>
        )}
        {error && (
          <Alert color="red" title="No se ha guardado">
            {error}
          </Alert>
        )}

        <Group justify="flex-end">
          <Button variant="default" onClick={onCancel} data-tour="formulario-cancelar">
            Cancelar
          </Button>
          {!ticket && (
            <Button variant="light" onClick={submitAgain} loading={saving}>
              Guardar y añadir otro
            </Button>
          )}
          <Button type="submit" loading={saving}>
            {ticket ? "Guardar cambios" : "Guardar"}
          </Button>
        </Group>
      </Stack>
    </form>
  );
}

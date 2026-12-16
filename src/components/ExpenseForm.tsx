import { useEffect, useState } from "react";
import {
  Alert,
  Anchor,
  Autocomplete,
  Button,
  Checkbox,
  FileInput,
  Group,
  NumberInput,
  Select,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
  Textarea,
} from "@mantine/core";
import { DateInput } from "@mantine/dates";
import { useForm } from "@mantine/form";
import { IconPaperclip } from "@tabler/icons-react";

import { api, errorMessage, type Expense, type ExpenseCategory, type ExpenseInput, type Team } from "../api";
import { PHOTO_ACCEPT, preparePhoto } from "../lib/files";
import { todayIso } from "../lib/format";
import { showAllWhenChosen } from "../lib/suggest";
import { CATEGORY_OPTIONS, VEHICLE_CATEGORIES } from "../lib/labels";
import type { Option } from "./TicketForm";
import { CreatableSelect } from "./CreatableSelect";

interface FormValues {
  expenseDate: string | null;
  category: ExpenseCategory | null;
  vehicleId: string | null;
  employeeId: string | null;
  amount: number | string;
  description: string;
  supplier: string;
  invoiceNumber: string;
  withInvoice: boolean;
  notes: string;
  /** Devolución o abono: se guarda en negativo. */
  isRefund: boolean;
  paidWithCash: boolean;
}

export interface ExpenseDefaults {
  expenseDate: string;
  category: ExpenseCategory;
}

export default function ExpenseForm({
  expense,
  defaults,
  vehicles,
  employees,
  suppliers,
  onSaved,
  onCancel,
  onCreated,
}: {
  expense: Expense | null;
  defaults?: ExpenseDefaults;
  vehicles: Option[];
  employees: Option[];
  suppliers: string[];
  onSaved: (again: ExpenseDefaults | null) => void;
  onCancel: () => void;
  /** Tras dar de alta algo desde una de sus listas, para que la pantalla las recargue. */
  onCreated?: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [photo, setPhoto] = useState<File | null>(null);
  const [savedId, setSavedId] = useState<number | null>(expense?.id ?? null);
  const [team, setTeam] = useState<Team | null>(null);

  const form = useForm<FormValues>({
    initialValues: {
      expenseDate: expense?.expenseDate ?? defaults?.expenseDate ?? todayIso(),
      category: expense?.category ?? defaults?.category ?? null,
      vehicleId: expense?.vehicleId != null ? String(expense.vehicleId) : null,
      employeeId: expense?.employeeId != null ? String(expense.employeeId) : null,
      amount: expense ? Math.abs(expense.amountCents) / 100 : "",
      description: expense?.description ?? "",
      supplier: expense?.supplier ?? "",
      invoiceNumber: expense?.invoiceNumber ?? "",
      withInvoice: expense?.withInvoice ?? false,
      notes: expense?.notes ?? "",
      isRefund: (expense?.amountCents ?? 0) < 0,
      paidWithCash: expense?.paidWithCash ?? false,
    },
    validate: {
      expenseDate: (v) => (v ? null : "Indica la fecha"),
      category: (v) => (v ? null : "Elige la categoría"),
      amount: (v) => (v === "" || Number(v) <= 0 ? "Indica el importe" : null),
      employeeId: (v, values) => (values.paidWithCash && !values.isRefund && !v ? "¿Quién lo pagó?" : null),
    },
  });
  const v = form.values;
  const isFine = v.category === "multas";

  // En una multa, busca qué equipo llevaba el vehículo ese día para sugerir el conductor.
  useEffect(() => {
    if (!isFine || !v.vehicleId || !v.expenseDate) {
      setTeam(null);
      return;
    }
    api
      .teamOfVehicle(Number(v.vehicleId), v.expenseDate)
      .then(setTeam)
      .catch(() => setTeam(null));
  }, [isFine, v.vehicleId, v.expenseDate]);

  async function save(values: FormValues, again: boolean) {
    setSaving(true);
    setError(null);
    setPhotoError(null);
    const input: ExpenseInput = {
      expenseDate: values.expenseDate!,
      category: values.category!,
      vehicleId: values.vehicleId ? Number(values.vehicleId) : null,
      employeeId: values.employeeId ? Number(values.employeeId) : null,
      amountCents: (values.isRefund ? -1 : 1) * Math.round(Number(values.amount) * 100),
      description: values.description || null,
      supplier: values.supplier || null,
      invoiceNumber: values.invoiceNumber || null,
      withInvoice: values.withInvoice,
      notes: values.notes || null,
      paidWithCash: values.paidWithCash && !values.isRefund,
    };
    try {
      const saved = savedId != null ? await api.updateExpense(savedId, input) : await api.createExpense(input);
      setSavedId(saved.id);
      if (photo) {
        try {
          const p = await preparePhoto(photo);
          await api.setExpensePhoto(saved.id, p.base64, p.ext);
        } catch (e) {
          setPhotoError(`El gasto sí se ha guardado, pero la factura no: ${errorMessage(e)}. Prueba a adjuntarla otra vez.`);
          return;
        }
      }
      onSaved(again ? { expenseDate: input.expenseDate, category: input.category } : null);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  const submitAgain = () => {
    if (!form.validate().hasErrors) save(form.values, true);
  };

  const suggestDriver = team && String(team.driverId) !== v.employeeId;

  return (
    <form onSubmit={form.onSubmit((values) => save(values, false))}>
      <Stack gap="md">
        <SimpleGrid cols={3} data-tour="gasto-basico">
          <DateInput label="Fecha" valueFormat="DD/MM/YYYY" maxDate={todayIso()} required {...form.getInputProps("expenseDate")} />
          <Select
            label="Categoría"
            data={CATEGORY_OPTIONS}
            searchable
            selectFirstOptionOnChange
            required
            data-autofocus
            {...form.getInputProps("category")}
          />
          <NumberInput
            label={v.isRefund ? "Importe devuelto" : "Importe total"}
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
        </SimpleGrid>

        <TextInput
          label="Concepto"
          placeholder="Cambio de aceite y filtros, peaje AP-7…"
          wrapperProps={{ "data-tour": "gasto-concepto" }}
          {...form.getInputProps("description")}
        />

        <SimpleGrid cols={2} data-tour="gasto-vehiculo-trabajador">
          <CreatableSelect create="vehiculo" onCreated={onCreated}
            label="Vehículo"
            description={
              v.category && VEHICLE_CATEGORIES.includes(v.category)
                ? "Para saber cuánto cuesta cada vehículo"
                : "Déjalo vacío si es un gasto general"
            }
            placeholder="Gasto general"
            data={vehicles}
            searchable
            selectFirstOptionOnChange
            clearable
            {...form.getInputProps("vehicleId")}
          />
          <CreatableSelect create="trabajador" onCreated={onCreated}
            label={
              v.paidWithCash && !v.isRefund ? "Trabajador que lo pagó" : isFine ? "Conductor responsable" : "Trabajador (opcional)"
            }
            description={
              v.paidWithCash && !v.isRefund
                ? "Se descuenta del efectivo que tiene pendiente"
                : isFine
                  ? "Quién conducía cuando se puso la multa"
                  : " "
            }
            required={v.paidWithCash && !v.isRefund}
            data={employees}
            searchable
            selectFirstOptionOnChange
            clearable
            {...form.getInputProps("employeeId")}
          />
        </SimpleGrid>
        {suggestDriver && (
          <Text size="sm" c="dimmed" mt={-8}>
            Ese día {team.plate} lo llevaba {team.driverName}
            {team.helperName ? ` con ${team.helperName}` : ""}.{" "}
            <Anchor component="button" type="button" size="sm" onClick={() => form.setFieldValue("employeeId", String(team.driverId))}>
              Poner a {team.driverName}
            </Anchor>
          </Text>
        )}

        <SimpleGrid cols={2} data-tour="gasto-proveedor">
          <Autocomplete label="Proveedor" placeholder="Taller, gestoría…" data={suppliers} filter={showAllWhenChosen} {...form.getInputProps("supplier")} />
          <TextInput label="Nº de factura" {...form.getInputProps("invoiceNumber")} />
        </SimpleGrid>
        <Group gap="xl" data-tour="gasto-casillas">
          <Checkbox label="Tiene factura" {...form.getInputProps("withInvoice", { type: "checkbox" })} />
          <Checkbox
            label="Lo pagó un trabajador con el efectivo entregado"
            disabled={v.isRefund}
            {...form.getInputProps("paidWithCash", { type: "checkbox" })}
          />
          <Checkbox
            label="Es una devolución o abono (resta)"
            {...form.getInputProps("isRefund", { type: "checkbox" })}
          />
        </Group>

        <FileInput
          label={expense?.hasPhoto ? "Sustituir foto o PDF" : "Foto o PDF de la factura"}
          placeholder="Elegir archivo…"
          accept={PHOTO_ACCEPT}
          clearable
          leftSection={<IconPaperclip size={16} />}
          wrapperProps={{ "data-tour": "gasto-foto" }}
          value={photo}
          onChange={setPhoto}
        />
        <Textarea label="Notas" autosize minRows={1} {...form.getInputProps("notes")} />

        {v.category === "seguros" && (
          <Text size="xs" c="dimmed">
            El seguro de cada vehículo ya se cuenta desde su ficha. Usa esta categoría solo para otros seguros.
          </Text>
        )}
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

        <Group justify="flex-end" data-tour="gasto-botones">
          <Button variant="default" onClick={onCancel} data-tour="formulario-cancelar">
            Cancelar
          </Button>
          {!expense && (
            <Button variant="light" onClick={submitAgain} loading={saving}>
              Guardar y añadir otro
            </Button>
          )}
          <Button type="submit" loading={saving}>
            {expense ? "Guardar cambios" : "Guardar"}
          </Button>
        </Group>
      </Stack>
    </form>
  );
}

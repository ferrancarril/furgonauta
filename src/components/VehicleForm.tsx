import { useState } from "react";
import {
  Alert,
  Button,
  Divider,
  Group,
  NumberInput,
  SegmentedControl,
  Select,
  SimpleGrid,
  Stack,
  Switch,
  Text,
  TextInput,
  Textarea,
} from "@mantine/core";
import { DateInput } from "@mantine/dates";
import { useForm } from "@mantine/form";
import { notifications } from "@mantine/notifications";
import dayjs from "dayjs";

import { api, errorMessage, type FuelType, type Ownership, type Vehicle, type VehicleInput, type VehicleKind } from "../api";
import { fromCents, toCents } from "../lib/format";
import { FUEL_LABEL, toOptions } from "../lib/labels";
import VehicleDocuments, { documentSlots, savePendingDocs, type PendingDocs } from "./VehicleDocuments";

interface FormValues {
  plate: string;
  brand: string;
  model: string;
  kind: VehicleKind;
  fuelType: FuelType;
  vin: string;
  mmaKg: number | string;
  ownership: Ownership;
  purchaseDate: string | null;
  purchasePrice: number | string;
  financed: boolean;
  monthlyCost: number | string;
  registrationDate: string | null;
  contractStart: string | null;
  contractEnd: string | null;
  contractKmPerYear: number | string;
  itvDue: string | null;
  insuranceCompany: string;
  insuranceDue: string | null;
  insuranceAnnual: number | string;
  hasTachograph: boolean;
  tachographDue: string | null;
  notes: string;
  currentKm: number | string;
  costsFrom: string | null;
}

const euroProps = {
  thousandSeparator: ".",
  decimalSeparator: ",",
  decimalScale: 2,
  allowNegative: false,
  hideControls: true,
  suffix: " €",
} as const;

const intProps = {
  thousandSeparator: ".",
  decimalSeparator: ",",
  allowDecimal: false,
  allowNegative: false,
  hideControls: true,
} as const;

function DateField(props: { label: string; value: string | null; onChange: (v: string | null) => void; description?: string }) {
  return (
    <DateInput
      label={props.label}
      description={props.description}
      value={props.value}
      onChange={props.onChange}
      valueFormat="DD/MM/YYYY"
      placeholder="dd/mm/aaaa"
      clearable
    />
  );
}

export default function VehicleForm({
  vehicle,
  onSaved,
  onCancel,
}: {
  vehicle: Vehicle | null;
  onSaved: (saved: Vehicle) => void;
  onCancel: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [pendingDocs, setPendingDocs] = useState<PendingDocs>({});

  const form = useForm<FormValues>({
    initialValues: {
      plate: vehicle?.plate ?? "",
      brand: vehicle?.brand ?? "",
      model: vehicle?.model ?? "",
      kind: vehicle?.kind ?? "camion",
      fuelType: vehicle?.fuelType ?? "diesel",
      vin: vehicle?.vin ?? "",
      mmaKg: vehicle?.mmaKg ?? "",
      ownership: vehicle?.ownership ?? "renting",
      purchaseDate: vehicle?.purchaseDate ?? null,
      purchasePrice: fromCents(vehicle?.purchasePriceCents ?? null),
      financed: vehicle?.ownership === "propio" && vehicle.monthlyCostCents != null,
      monthlyCost: fromCents(vehicle?.monthlyCostCents ?? null),
      registrationDate: vehicle?.registrationDate ?? null,
      contractStart: vehicle?.contractStart ?? null,
      contractEnd: vehicle?.contractEnd ?? null,
      contractKmPerYear: vehicle?.contractKmPerYear ?? "",
      itvDue: vehicle?.itvDue ?? null,
      insuranceCompany: vehicle?.insuranceCompany ?? "",
      insuranceDue: vehicle?.insuranceDue ?? null,
      insuranceAnnual: fromCents(vehicle?.insuranceAnnualCents ?? null),
      hasTachograph: vehicle?.hasTachograph ?? false,
      tachographDue: vehicle?.tachographDue ?? null,
      notes: vehicle?.notes ?? "",
      currentKm: "",
      costsFrom: dayjs().startOf("month").format("YYYY-MM-DD"),
    },
    validate: {
      plate: (v) => (v.replace(/[^a-z0-9]/gi, "").length < 4 ? "Indica la matrícula" : null),
      vin: (v) => {
        const clean = v.replace(/[^a-z0-9]/gi, "");
        return clean && clean.length !== 17 ? "El bastidor tiene 17 caracteres" : null;
      },
    },
  });

  const v = form.values;
  const isContract = v.ownership !== "propio";
  const own = v.ownership === "propio";
  const heavy = v.mmaKg !== "" && Number(v.mmaKg) > 3500;
  // Al editar, si cambia la cuota/letra o el seguro, se pregunta desde cuándo vale el cambio
  // para no reescribir los meses anteriores en los análisis.
  const hasPaymentsNow = v.ownership !== "propio" || v.financed;
  const costsChanged =
    vehicle != null &&
    ((hasPaymentsNow ? toCents(v.monthlyCost) : null) !== vehicle.monthlyCostCents ||
      toCents(v.insuranceAnnual) !== vehicle.insuranceAnnualCents);

  async function submit(values: FormValues) {
    setSaving(true);
    setError(null);
    const contract = values.ownership !== "propio";
    // Propio sin financiar: sin letra ni fechas de financiación.
    const hasPayments = contract || values.financed;
    const input: VehicleInput = {
      plate: values.plate,
      brand: values.brand || null,
      model: values.model || null,
      kind: values.kind,
      fuelType: values.fuelType,
      vin: values.vin || null,
      mmaKg: values.mmaKg === "" ? null : Number(values.mmaKg),
      purchaseDate: contract ? null : values.purchaseDate,
      purchasePriceCents: contract ? null : toCents(values.purchasePrice),
      ownership: values.ownership,
      monthlyCostCents: hasPayments ? toCents(values.monthlyCost) : null,
      registrationDate: values.registrationDate,
      contractStart: hasPayments ? values.contractStart : null,
      contractEnd: hasPayments ? values.contractEnd : null,
      contractKmPerYear:
        contract && values.contractKmPerYear !== "" ? Number(values.contractKmPerYear) : null,
      itvDue: values.itvDue,
      insuranceCompany: values.insuranceCompany || null,
      insuranceDue: values.insuranceDue,
      insuranceAnnualCents: toCents(values.insuranceAnnual),
      hasTachograph: values.hasTachograph,
      tachographDue: values.hasTachograph ? values.tachographDue : null,
      notes: values.notes || null,
      costsFrom: costsChanged ? values.costsFrom : null,
    };
    try {
      let saved: Vehicle;
      if (vehicle) {
        saved = await api.updateVehicle(vehicle.id, input);
      } else {
        const km = values.currentKm === "" ? null : Number(values.currentKm);
        saved = await api.createVehicle(input, km);
      }
      // Los papeles elegidos, solo los que siguen teniendo sitio (si se cambió de renting a propio, el
      // contrato de renting ya no se pide).
      const slots = documentSlots(values.ownership, values.financed, values.hasTachograph);
      const failed = await savePendingDocs(
        saved.id,
        Object.fromEntries(Object.entries(pendingDocs).filter(([t]) => slots.includes(t))),
      );
      if (failed.length > 0)
        notifications.show({
          color: "red",
          autoClose: false,
          title: "El vehículo se ha guardado, pero algún documento no",
          message: failed.join(". "),
        });
      onSaved(saved);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={form.onSubmit(submit)}>
      <Stack gap="md">
        <Divider label="Datos básicos" labelPosition="left" />
        <SimpleGrid cols={3} style={{ alignItems: "end" }} data-tour="vehiculos-form-basicos">
          <TextInput
            label="Matrícula"
            placeholder="1234 BCD"
            required
            data-autofocus
            styles={{ input: { textTransform: "uppercase", fontFamily: "monospace" } }}
            {...form.getInputProps("plate")}
          />
          <TextInput label="Marca" placeholder="Iveco, Mercedes…" {...form.getInputProps("brand")} />
          <TextInput label="Modelo" placeholder="Daily 35S" {...form.getInputProps("model")} />
          <Select
            label="Tipo"
            data={[
              { value: "camion", label: "Camión" },
              { value: "furgoneta", label: "Furgoneta" },
              { value: "otro", label: "Otro" },
            ]}
            allowDeselect={false}
            {...form.getInputProps("kind")}
          />
          <Select label="Combustible" data={toOptions(FUEL_LABEL)} allowDeselect={false} {...form.getInputProps("fuelType")} />
          <DateField
            label="Fecha de matriculación"
            value={v.registrationDate}
            onChange={(d) => form.setFieldValue("registrationDate", d)}
          />
          <NumberInput
            label="MMA"
            description={heavy ? "Más de 3.500 kg: hace falta carnet C" : "Masa máxima autorizada"}
            suffix=" kg"
            {...intProps}
            {...form.getInputProps("mmaKg")}
          />
          <TextInput
            label="Nº de bastidor"
            description="17 caracteres (permiso de circulación, E)"
            styles={{ input: { textTransform: "uppercase", fontFamily: "monospace" } }}
            {...form.getInputProps("vin")}
          />
          {!vehicle && (
            <NumberInput
              label="Km actuales"
              description="Lo que marca hoy el cuentakilómetros"
              suffix=" km"
              {...intProps}
              {...form.getInputProps("currentKm")}
            />
          )}
        </SimpleGrid>

        <Divider label="Régimen y coste" labelPosition="left" mt="xs" />
        <SegmentedControl
          data-tour="vehiculos-form-regimen"
          data={[
            { value: "renting", label: "Renting" },
            { value: "leasing", label: "Leasing" },
            { value: "propio", label: "Propio" },
          ]}
          {...form.getInputProps("ownership")}
        />
        {isContract ? (
          <SimpleGrid cols={4} style={{ alignItems: "end" }} data-tour="vehiculos-form-cuota">
            <NumberInput label="Cuota mensual" description="Lo que se paga cada mes" {...euroProps} {...form.getInputProps("monthlyCost")} />
            <DateField label="Inicio del contrato" value={v.contractStart} onChange={(d) => form.setFieldValue("contractStart", d)} />
            <DateField label="Fin del contrato" value={v.contractEnd} onChange={(d) => form.setFieldValue("contractEnd", d)} />
            <NumberInput
              label="Km/año contratados"
              description="Para avisar antes de pasarse"
              suffix=" km"
              {...intProps}
              {...form.getInputProps("contractKmPerYear")}
            />
          </SimpleGrid>
        ) : (
          <>
            <SimpleGrid cols={3} style={{ alignItems: "end" }}>
              <DateField label="Fecha de compra" value={v.purchaseDate} onChange={(d) => form.setFieldValue("purchaseDate", d)} />
              <NumberInput label="Precio de compra" {...euroProps} {...form.getInputProps("purchasePrice")} />
              <Switch
                label="Comprado con financiación"
                description="Préstamo o letras pendientes"
                {...form.getInputProps("financed", { type: "checkbox" })}
              />
            </SimpleGrid>
            {own && v.financed && (
              <SimpleGrid cols={3} style={{ alignItems: "end" }}>
                <NumberInput label="Letra mensual" {...euroProps} {...form.getInputProps("monthlyCost")} />
                <DateField label="Primera letra" value={v.contractStart} onChange={(d) => form.setFieldValue("contractStart", d)} />
                <DateField
                  label="Última letra"
                  description="Cuándo se termina de pagar"
                  value={v.contractEnd}
                  onChange={(d) => form.setFieldValue("contractEnd", d)}
                />
              </SimpleGrid>
            )}
          </>
        )}

        <Divider label="Seguro y revisiones" labelPosition="left" mt="xs" />
        <SimpleGrid cols={3} style={{ alignItems: "end" }} data-tour="vehiculos-form-seguro">
          <TextInput label="Aseguradora" {...form.getInputProps("insuranceCompany")} />
          <NumberInput label="Coste anual del seguro" {...euroProps} {...form.getInputProps("insuranceAnnual")} />
          <DateField
            label="Vencimiento del seguro"
            value={v.insuranceDue}
            onChange={(d) => form.setFieldValue("insuranceDue", d)}
          />
          <DateField label="Próxima ITV" value={v.itvDue} onChange={(d) => form.setFieldValue("itvDue", d)} />
          {v.hasTachograph ? (
            <DateField
              label="Revisión del tacógrafo"
              value={v.tachographDue}
              onChange={(d) => form.setFieldValue("tachographDue", d)}
            />
          ) : (
            <div />
          )}
        </SimpleGrid>
        <Switch
          label="Lleva tacógrafo"
          description={
            heavy && !v.hasTachograph
              ? "Con más de 3.500 kg normalmente sí lo lleva"
              : "Los de más de 3.500 kg. Si no lo lleva, no se pide la revisión ni se avisa de ella."
          }
          {...form.getInputProps("hasTachograph", { type: "checkbox" })}
        />

        <VehicleDocuments
          vehicleId={vehicle?.id ?? null}
          slots={documentSlots(v.ownership, v.financed, v.hasTachograph)}
          pending={pendingDocs}
          onChange={setPendingDocs}
        />

        {costsChanged && (
          <Alert color="blue" variant="light" title="Has cambiado un importe">
            <Group align="flex-end" gap="md">
              <Text size="sm" style={{ flex: 1 }}>
                Los meses anteriores se quedan con el importe antiguo. ¿Desde qué día vale el nuevo?
              </Text>
              <DateInput
                valueFormat="DD/MM/YYYY"
                value={v.costsFrom}
                onChange={(d) => form.setFieldValue("costsFrom", d)}
                w={160}
                aria-label="Fecha desde la que vale el nuevo importe"
              />
            </Group>
          </Alert>
        )}

        <Textarea label="Notas" autosize minRows={2} {...form.getInputProps("notes")} />

        {error && (
          <Alert color="red" title="No se ha guardado">
            {error}
          </Alert>
        )}

        <Group justify="space-between" mt="sm">
          <Text size="xs" c="dimmed">
            Se avisará en el inicio 30 días antes de cada vencimiento{own && v.financed ? " y de la última letra" : ""}.
          </Text>
          <Group>
            <Button variant="default" onClick={onCancel} data-tour="formulario-cancelar">
              Cancelar
            </Button>
            <Button type="submit" loading={saving}>
              {vehicle ? "Guardar cambios" : "Dar de alta"}
            </Button>
          </Group>
        </Group>
      </Stack>
    </form>
  );
}

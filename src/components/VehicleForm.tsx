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
  Text,
  TextInput,
  Textarea,
} from "@mantine/core";
import { DateInput } from "@mantine/dates";
import { useForm } from "@mantine/form";

import { api, errorMessage, type Ownership, type Vehicle, type VehicleInput, type VehicleKind } from "../api";
import { fromCents, toCents } from "../lib/format";

interface FormValues {
  plate: string;
  brand: string;
  model: string;
  kind: VehicleKind;
  ownership: Ownership;
  monthlyCost: number | string;
  registrationDate: string | null;
  contractStart: string | null;
  contractEnd: string | null;
  contractKmPerYear: number | string;
  itvDue: string | null;
  insuranceCompany: string;
  insuranceDue: string | null;
  insuranceAnnual: number | string;
  tachographDue: string | null;
  notes: string;
  currentKm: number | string;
}

const euroProps = {
  thousandSeparator: ".",
  decimalSeparator: ",",
  decimalScale: 2,
  allowNegative: false,
  hideControls: true,
  suffix: " €",
} as const;

const kmProps = {
  thousandSeparator: ".",
  decimalSeparator: ",",
  allowDecimal: false,
  allowNegative: false,
  hideControls: true,
  suffix: " km",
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
  onSaved: () => void;
  onCancel: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const form = useForm<FormValues>({
    initialValues: {
      plate: vehicle?.plate ?? "",
      brand: vehicle?.brand ?? "",
      model: vehicle?.model ?? "",
      kind: vehicle?.kind ?? "camion",
      ownership: vehicle?.ownership ?? "renting",
      monthlyCost: fromCents(vehicle?.monthlyCostCents ?? null),
      registrationDate: vehicle?.registrationDate ?? null,
      contractStart: vehicle?.contractStart ?? null,
      contractEnd: vehicle?.contractEnd ?? null,
      contractKmPerYear: vehicle?.contractKmPerYear ?? "",
      itvDue: vehicle?.itvDue ?? null,
      insuranceCompany: vehicle?.insuranceCompany ?? "",
      insuranceDue: vehicle?.insuranceDue ?? null,
      insuranceAnnual: fromCents(vehicle?.insuranceAnnualCents ?? null),
      tachographDue: vehicle?.tachographDue ?? null,
      notes: vehicle?.notes ?? "",
      currentKm: "",
    },
    validate: {
      plate: (v) => (v.replace(/[^a-z0-9]/gi, "").length < 4 ? "Indica la matrícula" : null),
    },
  });

  const v = form.values;
  const isContract = v.ownership !== "propio";

  async function submit(values: FormValues) {
    setSaving(true);
    setError(null);
    const contract = values.ownership !== "propio";
    const input: VehicleInput = {
      plate: values.plate,
      brand: values.brand || null,
      model: values.model || null,
      kind: values.kind,
      ownership: values.ownership,
      monthlyCostCents: toCents(values.monthlyCost),
      registrationDate: values.registrationDate,
      contractStart: contract ? values.contractStart : null,
      contractEnd: contract ? values.contractEnd : null,
      contractKmPerYear:
        contract && values.contractKmPerYear !== "" ? Number(values.contractKmPerYear) : null,
      itvDue: values.itvDue,
      insuranceCompany: values.insuranceCompany || null,
      insuranceDue: values.insuranceDue,
      insuranceAnnualCents: toCents(values.insuranceAnnual),
      tachographDue: values.tachographDue,
      notes: values.notes || null,
    };
    try {
      if (vehicle) {
        await api.updateVehicle(vehicle.id, input);
      } else {
        const km = values.currentKm === "" ? null : Number(values.currentKm);
        await api.createVehicle(input, km);
      }
      onSaved();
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
        <SimpleGrid cols={3} style={{ alignItems: "end" }}>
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
          <DateField
            label="Fecha de matriculación"
            value={v.registrationDate}
            onChange={(d) => form.setFieldValue("registrationDate", d)}
          />
          {!vehicle && (
            <NumberInput
              label="Km actuales"
              description="Lo que marca hoy el cuentakilómetros"
              {...kmProps}
              {...form.getInputProps("currentKm")}
            />
          )}
        </SimpleGrid>

        <Divider label="Régimen y coste" labelPosition="left" mt="xs" />
        <SegmentedControl
          data={[
            { value: "renting", label: "Renting" },
            { value: "leasing", label: "Leasing" },
            { value: "propio", label: "Propio" },
          ]}
          {...form.getInputProps("ownership")}
        />
        <SimpleGrid cols={isContract ? 4 : 3} style={{ alignItems: "end" }}>
          <NumberInput
            label={isContract ? "Cuota mensual" : "Coste mensual"}
            description={isContract ? "Lo que se paga cada mes" : "Préstamo, amortización… (opcional)"}
            {...euroProps}
            {...form.getInputProps("monthlyCost")}
          />
          {isContract && (
            <>
              <DateField
                label="Inicio del contrato"
                value={v.contractStart}
                onChange={(d) => form.setFieldValue("contractStart", d)}
              />
              <DateField
                label="Fin del contrato"
                value={v.contractEnd}
                onChange={(d) => form.setFieldValue("contractEnd", d)}
              />
              <NumberInput
                label="Km/año contratados"
                description="Para avisar antes de pasarse"
                {...kmProps}
                {...form.getInputProps("contractKmPerYear")}
              />
            </>
          )}
        </SimpleGrid>

        <Divider label="Seguro y revisiones" labelPosition="left" mt="xs" />
        <SimpleGrid cols={3} style={{ alignItems: "end" }}>
          <TextInput label="Aseguradora" {...form.getInputProps("insuranceCompany")} />
          <NumberInput label="Coste anual del seguro" {...euroProps} {...form.getInputProps("insuranceAnnual")} />
          <DateField
            label="Vencimiento del seguro"
            value={v.insuranceDue}
            onChange={(d) => form.setFieldValue("insuranceDue", d)}
          />
          <DateField label="Próxima ITV" value={v.itvDue} onChange={(d) => form.setFieldValue("itvDue", d)} />
          <DateField
            label="Revisión del tacógrafo"
            value={v.tachographDue}
            onChange={(d) => form.setFieldValue("tachographDue", d)}
          />
        </SimpleGrid>

        <Textarea label="Notas" autosize minRows={2} {...form.getInputProps("notes")} />

        {error && (
          <Alert color="red" title="No se ha guardado">
            {error}
          </Alert>
        )}

        <Group justify="space-between" mt="sm">
          <Text size="xs" c="dimmed">
            Se avisará en el inicio 30 días antes de cada vencimiento.
          </Text>
          <Group>
            <Button variant="default" onClick={onCancel}>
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

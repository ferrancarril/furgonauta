import { useEffect, useState } from "react";
import { Alert, Button, Chip, Divider, Group, NumberInput, Select, SimpleGrid, Stack, Switch, Text, TextInput, Textarea } from "@mantine/core";
import { DateInput } from "@mantine/dates";
import { useForm } from "@mantine/form";
import dayjs from "dayjs";

import { api, errorMessage, type ContractType, type Employee, type EmployeeInput, type Role } from "../api";
import { fromCents, toCents } from "../lib/format";
import { CONTRACT_LABEL, ROLE_LABEL, toOptions } from "../lib/labels";

const WEEKDAYS: [string, string][] = [
  ["1", "Lunes"],
  ["2", "Martes"],
  ["3", "Miércoles"],
  ["4", "Jueves"],
  ["5", "Viernes"],
  ["6", "Sábado"],
  ["7", "Domingo"],
];

interface FormValues {
  name: string;
  dni: string;
  phone: string;
  notes: string;
  role: Role;
  contractType: ContractType | null;
  hireDate: string | null;
  contractEnd: string | null;
  monthlyCost: number | string;
  vacationDaysPerYear: number | string;
  licenseTypes: string;
  licenseExpiry: string | null;
  capExpiry: string | null;
  professionalDriver: boolean;
  /** Días ISO que trabaja ("1" = lunes … "7" = domingo). */
  workDays: string[];
  /** "empresa" = como diga el calendario laboral de la empresa. */
  vacationCounting: "empresa" | "naturales" | "laborables";
  personalDaysPerYear: number | string;
  tachographCardExpiry: string | null;
  costsFrom: string | null;
}

const dateProps = { valueFormat: "DD/MM/YYYY", placeholder: "dd/mm/aaaa", clearable: true } as const;

export default function EmployeeForm({
  employee,
  onSaved,
  onCancel,
}: {
  employee: Employee | null;
  onSaved: (saved: Employee) => void;
  onCancel: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const form = useForm<FormValues>({
    initialValues: {
      name: employee?.name ?? "",
      dni: employee?.dni ?? "",
      phone: employee?.phone ?? "",
      notes: employee?.notes ?? "",
      role: employee?.role ?? "conductor",
      contractType: employee?.contractType ?? null,
      hireDate: employee?.hireDate ?? null,
      contractEnd: employee?.contractEnd ?? null,
      monthlyCost: fromCents(employee?.monthlyCostCents ?? null),
      vacationDaysPerYear: employee?.vacationDaysPerYear ?? 30,
      licenseTypes: employee?.licenseTypes ?? "",
      licenseExpiry: employee?.licenseExpiry ?? null,
      capExpiry: employee?.capExpiry ?? null,
      professionalDriver: employee?.professionalDriver ?? false,
      workDays: (employee?.workDays ?? "12345").split(""),
      vacationCounting: employee?.vacationCounting ?? "empresa",
      personalDaysPerYear: employee?.personalDaysPerYear ?? 0,
      tachographCardExpiry: employee?.tachographCardExpiry ?? null,
      costsFrom: dayjs().startOf("month").format("YYYY-MM-DD"),
    },
    validate: {
      name: (v) => (v.trim() ? null : "Indica el nombre"),
      workDays: (v) => (v.length ? null : "Marca al menos un día"),
    },
  });
  const isDriver = form.values.role === "conductor";
  // Cómo cuenta la empresa las vacaciones, para explicar la opción «Como la empresa».
  const [companyCounting, setCompanyCounting] = useState<"naturales" | "laborables" | null>(null);
  useEffect(() => {
    api.workSettings().then((s) => setCompanyCounting(s.vacationCounting)).catch(() => setCompanyCounting(null));
  }, []);
  const counting = form.values.vacationCounting === "empresa" ? companyCounting : form.values.vacationCounting;
  const costChanged = employee != null && toCents(form.values.monthlyCost) !== employee.monthlyCostCents;

  async function submit(v: FormValues) {
    setSaving(true);
    setError(null);
    const input: EmployeeInput = {
      name: v.name,
      dni: v.dni || null,
      phone: v.phone || null,
      notes: v.notes || null,
      role: v.role,
      contractType: v.contractType,
      hireDate: v.hireDate,
      contractEnd: v.contractEnd,
      monthlyCostCents: toCents(v.monthlyCost),
      vacationDaysPerYear: v.vacationDaysPerYear === "" ? 30 : Number(v.vacationDaysPerYear),
      licenseTypes: v.licenseTypes || null,
      licenseExpiry: v.licenseExpiry,
      capExpiry: v.professionalDriver ? v.capExpiry : null,
      professionalDriver: v.professionalDriver,
      workDays: [...v.workDays].sort().join(""),
      vacationCounting: v.vacationCounting === "empresa" ? null : v.vacationCounting,
      personalDaysPerYear: v.personalDaysPerYear === "" ? 0 : Number(v.personalDaysPerYear),
      tachographCardExpiry: v.professionalDriver ? v.tachographCardExpiry : null,
      costsFrom: costChanged ? v.costsFrom : null,
    };
    try {
      const saved = employee ? await api.updateEmployee(employee.id, input) : await api.createEmployee(input);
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
        <Divider label="Datos personales" labelPosition="left" />
        <SimpleGrid cols={3}>
          <TextInput label="Nombre y apellidos" required data-autofocus {...form.getInputProps("name")} />
          <TextInput label="DNI / NIE" {...form.getInputProps("dni")} />
          <TextInput label="Teléfono" {...form.getInputProps("phone")} />
        </SimpleGrid>

        <Divider label="Contrato" labelPosition="left" mt="xs" />
        <SimpleGrid cols={3} style={{ alignItems: "end" }} data-tour="trabajadores-form-contrato">
          <Select
            label="Puesto"
            description="Si te apuntas tú (porque a veces conduces), usa «Otro» y deja el coste vacío"
            data={toOptions(ROLE_LABEL)}
            allowDeselect={false}
            {...form.getInputProps("role")}
          />
          <Select label="Tipo de contrato" data={toOptions(CONTRACT_LABEL)} clearable {...form.getInputProps("contractType")} />
          <NumberInput
            wrapperProps={{ "data-tour": "trabajadores-form-coste" }}
            label="Coste empresa al mes"
            description="Bruto + Seguridad Social (lo da la gestoría)"
            thousandSeparator="."
            decimalSeparator=","
            decimalScale={2}
            allowNegative={false}
            hideControls
            suffix=" €"
            {...form.getInputProps("monthlyCost")}
          />
          <DateInput label="Fecha de alta" {...dateProps} {...form.getInputProps("hireDate")} />
          <DateInput label="Fin de contrato" description="Si es temporal" {...dateProps} {...form.getInputProps("contractEnd")} />
          <NumberInput
            wrapperProps={{ "data-tour": "trabajadores-form-vacaciones" }}
            label={counting ? `Vacaciones al año (días ${counting})` : "Vacaciones al año"}
            description="Lo que diga su contrato o convenio"
            min={0}
            max={60}
            allowDecimal={false}
            {...form.getInputProps("vacationDaysPerYear")}
          />
          <Select
            label="Cómo se cuentan sus vacaciones"
            description="Naturales: todos los días. Laborables: sin días libres ni festivos."
            data={[
              {
                value: "empresa",
                label: companyCounting ? `Como la empresa (días ${companyCounting})` : "Como la empresa",
              },
              { value: "naturales", label: "Días naturales" },
              { value: "laborables", label: "Días laborables" },
            ]}
            allowDeselect={false}
            {...form.getInputProps("vacationCounting")}
          />
          <NumberInput
            label="Asuntos propios al año"
            description="Días de libre disposición del convenio (0 si no tiene)"
            min={0}
            max={30}
            allowDecimal={false}
            {...form.getInputProps("personalDaysPerYear")}
          />
        </SimpleGrid>

        <div data-tour="trabajadores-form-dias">
          <Text size="sm" fw={500}>
            Días que trabaja
          </Text>
          <Text size="xs" c="dimmed" mb={6}>
            Los demás son sus días libres: no gastan vacaciones si se cuentan en laborables.
          </Text>
          <Chip.Group multiple {...form.getInputProps("workDays")}>
            <Group gap={6}>
              {WEEKDAYS.map(([value, label]) => (
                <Chip key={value} value={value} size="sm">
                  {label}
                </Chip>
              ))}
            </Group>
          </Chip.Group>
          {form.errors.workDays && (
            <Text size="xs" c="red" mt={4}>
              {form.errors.workDays}
            </Text>
          )}
        </div>

        {costChanged && (
          <Alert color="blue" variant="light" title="Has cambiado el coste mensual">
            <Group align="flex-end" gap="md">
              <Text size="sm" style={{ flex: 1 }}>
                Los meses anteriores se quedan con el coste antiguo. ¿Desde qué día vale el nuevo?
              </Text>
              <DateInput
                valueFormat="DD/MM/YYYY"
                w={160}
                aria-label="Fecha desde la que vale el nuevo coste"
                {...form.getInputProps("costsFrom")}
              />
            </Group>
          </Alert>
        )}

        <Divider label="Carnets y tarjetas" labelPosition="left" mt="xs" />
        <SimpleGrid cols={2} style={{ alignItems: "end" }} data-tour="trabajadores-form-carnets">
          <TextInput label="Permisos de conducir" placeholder="B, C, C+E" {...form.getInputProps("licenseTypes")} />
          <DateInput label="Caducidad del carnet" {...dateProps} {...form.getInputProps("licenseExpiry")} />
          {form.values.professionalDriver && (
            <>
              <DateInput
                label="Caducidad del CAP"
                description="Certificado de Aptitud Profesional (se renueva cada 5 años)"
                {...dateProps}
                {...form.getInputProps("capExpiry")}
              />
              <DateInput label="Caducidad de la tarjeta de tacógrafo" {...dateProps} {...form.getInputProps("tachographCardExpiry")} />
            </>
          )}
        </SimpleGrid>
        <Switch
          label="Conduce camiones de más de 3.500 kg"
          description="Entonces necesita CAP y tarjeta de tacógrafo. Si no, no se piden ni se avisa de ellos."
          {...form.getInputProps("professionalDriver", { type: "checkbox" })}
        />
        {isDriver && (
          <Text size="xs" c="dimmed" mt={-6}>
            Se avisará en el inicio 30 días antes de que caduque cualquiera de estos documentos.
          </Text>
        )}

        <Textarea label="Notas" autosize minRows={2} {...form.getInputProps("notes")} />
        {error && <Alert color="red">{error}</Alert>}
        <Group justify="flex-end">
          <Button variant="default" onClick={onCancel} data-tour="formulario-cancelar">
            Cancelar
          </Button>
          <Button type="submit" loading={saving}>
            {employee ? "Guardar cambios" : "Dar de alta"}
          </Button>
        </Group>
      </Stack>
    </form>
  );
}

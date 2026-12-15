import { useEffect, useMemo, useState } from "react";
import { BarChart, LineChart } from "@mantine/charts";
import { Alert, Card, Collapse, Group, Loader, SegmentedControl, SimpleGrid, Stack, Table, Text, ThemeIcon, Title, UnstyledButton } from "@mantine/core";
import { IconBulb, IconChevronDown, IconChevronRight } from "@tabler/icons-react";
import dayjs from "dayjs";

import { api, errorMessage, type Analytics } from "../api";
import StatTile from "../components/StatTile";
import { capitalize, fmtDecimal, fmtEuros, fmtKm, fmtLiters, fmtNumber, fmtPricePerLiter } from "../lib/format";
import { CATEGORY_LABEL, ROLE_LABEL } from "../lib/labels";

// Paleta categórica validada (orden fijo, nunca rotar). Ver skill de visualización.
const SERIES = { staff: "#2a78d6", fixed: "#eb6834", fuel: "#1baf7a", expenses: "#eda100" } as const;
const SINGLE = "#2a78d6";

const PERIODS = [
  { value: "3", label: "3 meses" },
  { value: "6", label: "6 meses" },
  { value: "12", label: "12 meses" },
  { value: "year", label: "Este año" },
];

const euros = (cents: number) => Math.round(cents) / 100;
const eurFmt = new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR", maximumFractionDigits: 0, useGrouping: "always" });
const fmtAxisEuros = (v: number) => eurFmt.format(v);
const fmtTooltipEuros = (v: number) => fmtEuros(Math.round(v * 100));
const thisMonth = () => dayjs().format("YYYY-MM");
// El mes actual va marcado: todavía faltan tickets y gastos por apuntar y no es comparable.
const monthLabel = (m: string) => capitalize(dayjs(`${m}-01`).format("MMM YY")) + (m === thisMonth() ? " (en curso)" : "");
const pct = (part: number, total: number) => (total > 0 ? Math.round((part / total) * 100) : 0);

function ChartCard({
  title,
  subtitle,
  children,
  table,
  tour,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  table?: React.ReactNode;
  /** Marca para el recorrido guiado (`data-tour`). */
  tour?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Card withBorder padding="lg" data-tour={tour}>
      <Title order={4}>{title}</Title>
      {subtitle && (
        <Text size="sm" c="dimmed" mb="md">
          {subtitle}
        </Text>
      )}
      {!subtitle && <div style={{ height: 12 }} />}
      {children}
      {table && (
        <>
          <UnstyledButton onClick={() => setOpen((o) => !o)} mt="sm">
            <Group gap={4}>
              {open ? <IconChevronDown size={14} /> : <IconChevronRight size={14} />}
              <Text size="xs" c="dimmed">
                {open ? "Ocultar datos" : "Ver datos en tabla"}
              </Text>
            </Group>
          </UnstyledButton>
          <Collapse in={open}>
            <div style={{ marginTop: 8 }}>{table}</div>
          </Collapse>
        </>
      )}
    </Card>
  );
}

/** Conclusiones automáticas en lenguaje sencillo. */
function insights(a: Analytics): string[] {
  const out: string[] = [];
  const sum = (f: (m: Analytics["months"][number]) => number) => a.months.reduce((s, m) => s + f(m), 0);
  const total = a.totalCents;
  if (total > 0) {
    const parts = [
      ["personal", sum((m) => m.staffCents)],
      ["cuotas y seguros de vehículos", sum((m) => m.vehicleFixedCents)],
      ["combustible", sum((m) => m.fuelCents)],
      ["otros gastos", sum((m) => m.expensesCents)],
    ] as const;
    const [name, value] = [...parts].sort((x, y) => y[1] - x[1])[0];
    out.push(`La partida más grande es ${name}: ${pct(value, total)} % del coste total (${fmtEuros(value)}).`);
  }

  const done = a.months.filter((m) => m.month < thisMonth());
  if (done.length >= 2) {
    const [prev, last] = done.slice(-2);
    if (prev.totalCents > 0) {
      const change = pct(last.totalCents - prev.totalCents, prev.totalCents);
      if (Math.abs(change) >= 5) {
        out.push(
          `En ${dayjs(`${last.month}-01`).format("MMMM")} el coste ${change > 0 ? "subió" : "bajó"} un ${Math.abs(change)} % respecto a ${dayjs(`${prev.month}-01`).format("MMMM")}.`,
        );
      }
    }
  }

  const withKm = a.vehicles.filter((v) => v.centsPerKm != null && v.km >= 500);
  if (withKm.length >= 2) {
    const fleet = withKm.reduce((s, v) => s + v.totalCents, 0) / withKm.reduce((s, v) => s + v.km, 0);
    const worst = [...withKm].sort((x, y) => (y.centsPerKm ?? 0) - (x.centsPerKm ?? 0))[0];
    const over = pct(worst.centsPerKm! - fleet, fleet);
    if (over >= 15) {
      out.push(
        `${worst.plate} es el vehículo más caro por km: ${fmtDecimal(worst.centsPerKm)} cént./km, un ${over} % por encima de la media de la flota (${fmtDecimal(fleet)} cént./km).`,
      );
    }
  }
  const withConsumption = a.vehicles.filter((v) => v.litersPer100km != null && v.km >= 500);
  if (withConsumption.length >= 2) {
    const avg = withConsumption.reduce((s, v) => s + v.litersPer100km!, 0) / withConsumption.length;
    const worst = [...withConsumption].sort((x, y) => y.litersPer100km! - x.litersPer100km!)[0];
    if (worst.litersPer100km! > avg * 1.15) {
      out.push(
        `${worst.plate} gasta ${fmtDecimal(worst.litersPer100km, " l/100 km")}, bastante más que la media (${fmtDecimal(avg, " l/100 km")}). Puede merecer una revisión.`,
      );
    }
  }

  const prices = a.months.filter((m) => m.avgFuelCentsPerLiter != null);
  if (prices.length >= 2) {
    const first = prices[0].avgFuelCentsPerLiter!;
    const last = prices[prices.length - 1].avgFuelCentsPerLiter!;
    const change = pct(last - first, first);
    if (Math.abs(change) >= 3) {
      out.push(`El gasóleo ha pasado de ${fmtPricePerLiter(first)} a ${fmtPricePerLiter(last)} (${change > 0 ? "+" : ""}${change} %).`);
    }
  }

  const fined = [...a.employees].filter((e) => e.finesCount > 0).sort((x, y) => y.finesCents - x.finesCents)[0];
  if (fined) {
    out.push(`${fined.name} acumula ${fined.finesCount} ${fined.finesCount === 1 ? "multa" : "multas"} (${fmtEuros(fined.finesCents)}) en el periodo.`);
  }

  if (a.unassignedExpensesCents > 0 && total > 0) {
    out.push(`${fmtEuros(a.unassignedExpensesCents)} de gastos no están asignados a ningún vehículo (gestoría, teléfono…).`);
  }
  if (a.months.some((m) => m.staffEstimated)) {
    out.push("Hay meses sin nómina apuntada: para esos meses el coste de personal es el habitual de cada ficha.");
  }
  return out;
}

export default function AnalyticsPage() {
  const [period, setPeriod] = useState("6");
  const [data, setData] = useState<Analytics | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { fromMonth, toMonth } = useMemo(() => {
    const now = dayjs();
    const to = now.format("YYYY-MM");
    const from = period === "year" ? now.startOf("year").format("YYYY-MM") : now.subtract(Number(period) - 1, "month").format("YYYY-MM");
    return { fromMonth: from, toMonth: to };
  }, [period]);

  useEffect(() => {
    setData(null);
    setError(null);
    api.analytics(fromMonth, toMonth).then(setData).catch((e) => setError(errorMessage(e)));
  }, [fromMonth, toMonth]);

  const monthly = useMemo(
    () =>
      (data?.months ?? []).map((m) => ({
        month: monthLabel(m.month),
        staff: euros(m.staffCents),
        fixed: euros(m.vehicleFixedCents),
        fuel: euros(m.fuelCents),
        expenses: euros(m.expensesCents),
        km: m.km,
        perKm: m.centsPerKm != null ? Math.round(m.centsPerKm) / 100 : null,
        price: m.avgFuelCentsPerLiter != null ? m.avgFuelCentsPerLiter / 100 : null,
      })),
    [data],
  );

  if (error) return <Alert color="red" title="No se pudo calcular el análisis">{error}</Alert>;

  const months = data?.months.length ?? 1;
  // Las medias solo con meses cerrados: el mes en curso está a medias y las bajaría.
  const closed = data?.months.filter((m) => m.month < thisMonth()) ?? [];
  const avgBase = closed.length > 0 ? closed : (data?.months ?? []);
  const avgMonths = Math.max(avgBase.length, 1);
  const avgCost = avgBase.reduce((s, m) => s + m.totalCents, 0) / avgMonths;
  const avgKm = avgBase.reduce((s, m) => s + m.km, 0) / avgMonths;
  const avgHint = closed.length > 0 && closed.length < months ? "Sin contar el mes en curso" : undefined;
  const costPerKm = data && data.km > 0 ? data.totalCents / data.km : null;
  const fuelTotal = data?.months.reduce((s, m) => s + m.fuelCents, 0) ?? 0;
  const litersTotal = data?.months.reduce((s, m) => s + m.litersCentis, 0) ?? 0;
  const notes = data ? insights(data) : [];
  const hasData = !!data && (data.totalCents > 0 || data.km > 0);

  return (
    <Stack gap="lg">
      <Group justify="space-between" align="flex-end" data-tour="analisis-cabecera">
        <div>
          <Title order={2}>Análisis</Title>
          <Text c="dimmed">
            Cuánto cuesta la empresa cada mes, cada vehículo y cada kilómetro. Los ingresos se sumarán cuando esté el módulo de rutas.
          </Text>
        </div>
        <SegmentedControl data-tour="analisis-periodo" data={PERIODS} value={period} onChange={setPeriod} />
      </Group>

      {!data ? (
        <Group p="xl" justify="center">
          <Loader />
        </Group>
      ) : !hasData ? (
        // Sin datos, el recorrido ilumina este aviso en lugar de las cifras.
        <Alert color="gray" title="Todavía no hay datos en este periodo" data-tour="analisis-totales">
          Apunta kilómetros, tickets de combustible, gastos y nóminas, y aquí aparecerán los gráficos.
        </Alert>
      ) : (
        <>
          <SimpleGrid cols={{ base: 2, lg: 4 }} data-tour="analisis-totales">
            <StatTile label="Coste total" value={fmtEuros(data.totalCents)} hint={`${months} ${months === 1 ? "mes" : "meses"}`} />
            <StatTile label="Coste medio al mes" value={fmtEuros(Math.round(avgCost))} hint={avgHint} />
            <StatTile label="Km recorridos" value={fmtKm(data.km)} hint={`${fmtNumber(Math.round(avgKm))} km/mes de media`} />
            <StatTile
              label="Coste por km"
              value={costPerKm != null ? `${fmtDecimal(costPerKm / 100, "", 2)} €/km` : "—"}
              hint={litersTotal > 0 ? `Combustible: ${fmtLiters(litersTotal)} · ${fmtEuros(fuelTotal)}` : undefined}
            />
          </SimpleGrid>

          {notes.length > 0 && (
            <Card withBorder padding="lg" data-tour="analisis-destacado">
              <Group gap="xs" mb="sm">
                <ThemeIcon variant="light" radius="xl">
                  <IconBulb size={18} />
                </ThemeIcon>
                <Title order={4}>Lo más destacado</Title>
              </Group>
              <Stack gap={6}>
                {notes.map((n) => (
                  <Text key={n} size="sm">
                    • {n}
                  </Text>
                ))}
              </Stack>
            </Card>
          )}

          <ChartCard
            title="Coste mensual por partida"
            tour="analisis-mensual"
            subtitle="Personal, cuotas y seguros de vehículos, combustible y otros gastos"
            table={
              <Table striped fz="sm">
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>Mes</Table.Th>
                    <Table.Th className="num">Personal</Table.Th>
                    <Table.Th className="num">Vehículos</Table.Th>
                    <Table.Th className="num">Combustible</Table.Th>
                    <Table.Th className="num">Otros</Table.Th>
                    <Table.Th className="num">Total</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {data.months.map((m) => (
                    <Table.Tr key={m.month}>
                      <Table.Td>{monthLabel(m.month)}</Table.Td>
                      <Table.Td className="num">
                        {fmtEuros(m.staffCents)}
                        {m.staffEstimated ? " *" : ""}
                      </Table.Td>
                      <Table.Td className="num">{fmtEuros(m.vehicleFixedCents)}</Table.Td>
                      <Table.Td className="num">{fmtEuros(m.fuelCents)}</Table.Td>
                      <Table.Td className="num">{fmtEuros(m.expensesCents)}</Table.Td>
                      <Table.Td className="num" fw={600}>
                        {fmtEuros(m.totalCents)}
                      </Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
                <Table.Caption>* Personal estimado con el coste habitual de cada ficha.</Table.Caption>
              </Table>
            }
          >
            <BarChart
              h={300}
              data={monthly}
              dataKey="month"
              type="stacked"
              series={[
                { name: "staff", label: "Personal", color: SERIES.staff },
                { name: "fixed", label: "Cuotas y seguros", color: SERIES.fixed },
                { name: "fuel", label: "Combustible", color: SERIES.fuel },
                { name: "expenses", label: "Otros gastos", color: SERIES.expenses },
              ]}
              valueFormatter={fmtTooltipEuros}
              yAxisProps={{ tickFormatter: fmtAxisEuros, width: 80 }}
              withLegend
              legendProps={{ verticalAlign: "bottom" }}
              gridAxis="x"
              maxBarWidth={44}
            />
          </ChartCard>

          <SimpleGrid cols={{ base: 1, lg: 2 }} spacing="lg" data-tour="analisis-km">
            <ChartCard title="Km recorridos por mes" subtitle="Toda la flota, según las lecturas diarias">
              <BarChart
                h={240}
                data={monthly}
                dataKey="month"
                series={[{ name: "km", label: "Km", color: SINGLE }]}
                valueFormatter={(v) => fmtKm(v)}
                yAxisProps={{ tickFormatter: (v: number) => fmtNumber(v), width: 70 }}
                gridAxis="x"
                maxBarWidth={36}
                barProps={{ radius: [4, 4, 0, 0] }}
              />
            </ChartCard>
            <ChartCard title="Coste por km" subtitle="Coste total del mes dividido entre los km del mes">
              <LineChart
                h={240}
                data={monthly}
                dataKey="month"
                series={[{ name: "perKm", label: "€/km", color: SINGLE }]}
                valueFormatter={(v) => `${fmtDecimal(v, "", 2)} €/km`}
                yAxisProps={{ tickFormatter: (v: number) => `${fmtDecimal(v, "", 2)} €`, width: 70, domain: ["auto", "auto"] }}
                gridAxis="x"
                curveType="linear"
                strokeWidth={2}
                connectNulls={false}
              />
            </ChartCard>
          </SimpleGrid>

          <SimpleGrid cols={{ base: 1, lg: 2 }} spacing="lg">
            <ChartCard
              title="Coste por vehículo"
              tour="analisis-vehiculos"
              subtitle="Combustible, gastos imputados y cuotas/seguro en el periodo"
              table={
                <Table striped fz="sm">
                  <Table.Thead>
                    <Table.Tr>
                      <Table.Th>Vehículo</Table.Th>
                      <Table.Th className="num">Km</Table.Th>
                      <Table.Th className="num">Total</Table.Th>
                      <Table.Th className="num">€/km</Table.Th>
                      <Table.Th className="num">l/100 km</Table.Th>
                    </Table.Tr>
                  </Table.Thead>
                  <Table.Tbody>
                    {data.vehicles.map((v) => (
                      <Table.Tr key={v.vehicleId}>
                        <Table.Td ff="monospace">{v.plate}</Table.Td>
                        <Table.Td className="num">{fmtKm(v.km)}</Table.Td>
                        <Table.Td className="num">{fmtEuros(v.totalCents)}</Table.Td>
                        <Table.Td className="num">{v.centsPerKm != null ? fmtDecimal(v.centsPerKm / 100, "", 2) : "—"}</Table.Td>
                        <Table.Td className="num">{fmtDecimal(v.litersPer100km)}</Table.Td>
                      </Table.Tr>
                    ))}
                  </Table.Tbody>
                </Table>
              }
            >
              <BarChart
                h={Math.max(200, data.vehicles.length * 36 + 60)}
                data={data.vehicles.map((v) => ({
                  plate: v.plate,
                  fuel: euros(v.fuelCents),
                  expenses: euros(v.expensesCents),
                  fixed: euros(v.fixedCents),
                }))}
                dataKey="plate"
                type="stacked"
                orientation="vertical"
                series={[
                  { name: "fixed", label: "Cuotas y seguro", color: SERIES.fixed },
                  { name: "fuel", label: "Combustible", color: SERIES.fuel },
                  { name: "expenses", label: "Gastos", color: SERIES.expenses },
                ]}
                valueFormatter={fmtTooltipEuros}
                xAxisProps={{ tickFormatter: fmtAxisEuros }}
                yAxisProps={{ width: 80 }}
                withLegend
                legendProps={{ verticalAlign: "bottom" }}
                gridAxis="y"
                maxBarWidth={24}
              />
            </ChartCard>

            <ChartCard tour="analisis-categorias" title="Gastos por categoría" subtitle="Sin combustible, cuotas ni nóminas">
              {data.categories.length === 0 ? (
                <Text c="dimmed" size="sm">
                  No hay gastos apuntados en este periodo.
                </Text>
              ) : (
                <BarChart
                  h={Math.max(200, data.categories.length * 32 + 40)}
                  data={data.categories.map((c) => ({ category: CATEGORY_LABEL[c.category], amount: euros(c.amountCents) }))}
                  dataKey="category"
                  orientation="vertical"
                  series={[{ name: "amount", label: "Importe", color: SINGLE }]}
                  valueFormatter={fmtTooltipEuros}
                  xAxisProps={{ tickFormatter: fmtAxisEuros }}
                  yAxisProps={{ width: 150 }}
                  gridAxis="y"
                  maxBarWidth={22}
                  barProps={{ radius: [0, 4, 4, 0] }}
                />
              )}
            </ChartCard>
          </SimpleGrid>

          {/* A todo el ancho: la tabla de personal tiene cinco columnas y a media tarjeta se cortaba. */}
          <SimpleGrid cols={1} spacing="lg">
            <ChartCard tour="analisis-gasoleo" title="Precio medio del gasóleo" subtitle="Según los tickets con litros apuntados">
              {monthly.some((m) => m.price != null) ? (
                <LineChart
                  h={220}
                  data={monthly}
                  dataKey="month"
                  series={[{ name: "price", label: "€/l", color: SINGLE }]}
                  valueFormatter={(v) => fmtPricePerLiter(Math.round(v * 100))}
                  yAxisProps={{ tickFormatter: (v: number) => `${fmtDecimal(v, "", 2)} €`, width: 64, domain: ["auto", "auto"] }}
                  gridAxis="x"
                  curveType="linear"
                  strokeWidth={2}
                />
              ) : (
                <Text c="dimmed" size="sm">
                  No hay tickets con litros en este periodo.
                </Text>
              )}
            </ChartCard>

            <Card withBorder padding="lg" data-tour="analisis-personal">
              <Title order={4}>Personal</Title>
              <Text size="sm" c="dimmed" mb="md">
                Coste, ausencias y multas de cada trabajador en el periodo
              </Text>
              <Table.ScrollContainer minWidth={480}>
                <Table striped fz="sm">
                  <Table.Thead>
                    <Table.Tr>
                      <Table.Th>Trabajador</Table.Th>
                      <Table.Th className="num">Coste</Table.Th>
                      <Table.Th className="num">Vacaciones</Table.Th>
                      <Table.Th className="num">Baja</Table.Th>
                      <Table.Th className="num">Multas</Table.Th>
                    </Table.Tr>
                  </Table.Thead>
                  <Table.Tbody>
                    {data.employees.map((e) => (
                      <Table.Tr key={e.employeeId}>
                        <Table.Td>
                          <Text size="sm">{e.name}</Text>
                          <Text size="xs" c="dimmed">
                            {ROLE_LABEL[e.role]}
                          </Text>
                        </Table.Td>
                        <Table.Td className="num">
                          {fmtEuros(e.costCents)}
                          {e.costEstimated ? " *" : ""}
                        </Table.Td>
                        <Table.Td className="num">{e.vacationDays} d</Table.Td>
                        <Table.Td className="num">{e.sickDays} d</Table.Td>
                        <Table.Td className="num">{e.finesCount > 0 ? `${e.finesCount} · ${fmtEuros(e.finesCents)}` : "—"}</Table.Td>
                      </Table.Tr>
                    ))}
                  </Table.Tbody>
                  <Table.Caption>* Incluye meses estimados con el coste habitual de la ficha.</Table.Caption>
                </Table>
              </Table.ScrollContainer>
            </Card>
          </SimpleGrid>
        </>
      )}
    </Stack>
  );
}

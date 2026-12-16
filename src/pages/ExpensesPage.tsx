import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Card,
  Group,
  Loader,
  Menu,
  Modal,
  Select,
  SimpleGrid,
  Stack,
  Table,
  Text,
  Title,
  Tooltip,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { IconDots, IconPaperclip, IconPencil, IconPhotoOff, IconPlus, IconReceipt2, IconTrash } from "@tabler/icons-react";
import dayjs from "dayjs";

import { api, errorMessage, type Expense, type ExpenseCategory } from "../api";
import AttachmentViewer from "../components/AttachmentViewer";
import { confirmAction } from "../lib/confirm";
import { deleteWithUndo } from "../lib/undo";
import ExpenseForm, { type ExpenseDefaults } from "../components/ExpenseForm";
import MonthNav from "../components/MonthNav";
import StatTile from "../components/StatTile";
import type { Option } from "../components/TicketForm";
import type { NavIntent } from "../App";
import { capitalize, fmtDate, fmtEuros, monthRange } from "../lib/format";
import { CATEGORY_LABEL, CATEGORY_OPTIONS } from "../lib/labels";

type ExpenseModal = { expense: Expense | null; defaults?: ExpenseDefaults; key: number };

export default function ExpensesPage({ intent }: { intent?: NavIntent }) {
  const [month, setMonth] = useState(dayjs().format("YYYY-MM"));
  const [rows, setRows] = useState<Expense[] | null>(null);
  const [vehicles, setVehicles] = useState<Option[]>([]);
  const [employees, setEmployees] = useState<Option[]>([]);
  const [category, setCategory] = useState<string | null>(null);
  const [vehicleFilter, setVehicleFilter] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [modal, setModal] = useState<ExpenseModal | null>(null);
  const [photoFor, setPhotoFor] = useState<Expense | null>(null);

  const { from, to } = monthRange(month);

  const load = useCallback(() => {
    setError(null);
    api.listExpenses(from, to).then(setRows).catch((e) => setError(errorMessage(e)));
  }, [from, to]);

  useEffect(load, [load]);

  // Las listas de vehículos y trabajadores; se recargan si se da de alta uno desde un formulario.
  const loadOptions = useCallback(() => {
    Promise.all([api.listVehicles(true), api.listEmployees(true)])
      .then(([vs, es]) => {
        setVehicles(vs.map((v) => ({ value: String(v.id), label: v.active ? v.plate : `${v.plate} (de baja)` })));
        setEmployees(es.map((e) => ({ value: String(e.id), label: e.active ? e.name : `${e.name} (de baja)` })));
      })
      .catch((e) => setError(errorMessage(e)));
  }, []);
  useEffect(loadOptions, [loadOptions]);

  const filtered = useMemo(
    () =>
      (rows ?? []).filter(
        (x) =>
          (!category || x.category === category) &&
          (!vehicleFilter ||
            (vehicleFilter === "general" ? x.vehicleId == null : String(x.vehicleId) === vehicleFilter)),
      ),
    [rows, category, vehicleFilter],
  );

  const total = filtered.reduce((s, x) => s + x.amountCents, 0);
  const general = filtered.filter((x) => x.vehicleId == null).reduce((s, x) => s + x.amountCents, 0);
  const withoutInvoice = filtered.filter((x) => !x.withInvoice).length;
  const topCategory = useMemo(() => {
    const sums = new Map<ExpenseCategory, number>();
    filtered.forEach((x) => sums.set(x.category, (sums.get(x.category) ?? 0) + x.amountCents));
    return [...sums.entries()].sort((a, b) => b[1] - a[1])[0] ?? null;
  }, [filtered]);
  const suppliers = useMemo(
    () => [...new Set((rows ?? []).map((x) => x.supplier).filter((s): s is string => !!s))].sort(),
    [rows],
  );

  async function remove(x: Expense) {
    await deleteWithUndo(() => api.deleteExpense(x.id), "Gasto", load);
  }

  async function removePhoto(x: Expense) {
    const ok = await confirmAction({
      title: "Quitar la factura",
      message: `La foto o PDF del gasto de ${fmtEuros(x.amountCents)} del ${fmtDate(x.expenseDate)} se borrará. El gasto se queda.`,
      confirmLabel: "Quitar factura",
      danger: true,
    });
    if (!ok) return;
    try {
      await api.deleteExpensePhoto(x.id);
      load();
    } catch (e) {
      notifications.show({ color: "red", message: errorMessage(e) });
    }
  }

  const openNew = (defaults?: ExpenseDefaults) => setModal({ expense: null, defaults, key: Date.now() });

  // Desde Inicio («Apuntar un gasto») se llega con el formulario ya abierto.
  useEffect(() => {
    if (intent?.action === "new") openNew();
  }, [intent]);

  return (
    <Stack gap="lg">
      <Group justify="space-between" align="flex-end" data-tour="gastos-cabecera">
        <div>
          <Title order={2}>Gastos</Title>
          <Text c="dimmed">Talleres, peajes, multas, gestoría… todo lo que no es combustible ni nómina.</Text>
        </div>
        <Group gap="xs">
          <MonthNav month={month} onChange={setMonth} />
          <Button leftSection={<IconPlus size={18} />} onClick={() => openNew()} data-tour="gastos-nuevo">
            Nuevo gasto
          </Button>
        </Group>
      </Group>

      {error && <Alert color="red">{error}</Alert>}

      <SimpleGrid cols={{ base: 2, lg: 4 }} data-tour="gastos-resumen">
        <StatTile label={`Gastos de ${dayjs(from).format("MMMM")}`} value={fmtEuros(total)} hint={`${filtered.length} apuntes`} />
        <StatTile
          label="Mayor partida"
          value={topCategory ? fmtEuros(topCategory[1]) : "—"}
          hint={topCategory ? CATEGORY_LABEL[topCategory[0]] : "Sin gastos"}
        />
        <StatTile label="Gastos generales" value={fmtEuros(general)} hint="Sin vehículo asignado" />
        <StatTile
          label="Sin factura"
          value={String(withoutInvoice)}
          hint={withoutInvoice > 0 ? "Pídela para poder deducir el IVA" : "Todo con factura"}
        />
      </SimpleGrid>

      <Group gap="sm" data-tour="gastos-filtros">
        <Select
          placeholder="Todas las categorías"
          data={CATEGORY_OPTIONS}
          value={category}
          onChange={setCategory}
          clearable
          w={230}
        />
        <Select
          placeholder="Todos los vehículos"
          data={[{ value: "general", label: "Solo gastos generales" }, ...vehicles]}
          value={vehicleFilter}
          onChange={setVehicleFilter}
          clearable
          searchable
          w={230}
        />
      </Group>

      <Card withBorder padding={0} data-tour="gastos-lista">
        {rows === null ? (
          <Group p="xl" justify="center">
            <Loader />
          </Group>
        ) : filtered.length === 0 ? (
          <Stack align="center" p="xl" gap="xs">
            <IconReceipt2 size={40} stroke={1.2} color="var(--mantine-color-dimmed)" />
            <Text c="dimmed">No hay gastos en {capitalize(dayjs(from).format("MMMM YYYY"))}.</Text>
            <Button variant="light" onClick={() => openNew()}>
              Añadir gasto
            </Button>
          </Stack>
        ) : (
          <Table.ScrollContainer minWidth={900}>
            <Table verticalSpacing="sm" horizontalSpacing="md" highlightOnHover>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Fecha</Table.Th>
                  <Table.Th>Categoría</Table.Th>
                  <Table.Th>Concepto</Table.Th>
                  <Table.Th>Vehículo</Table.Th>
                  <Table.Th>Trabajador</Table.Th>
                  <Table.Th className="num">Importe</Table.Th>
                  <Table.Th>Factura</Table.Th>
                  <Table.Th w={80} />
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {filtered.map((x) => (
                  <Table.Tr key={x.id} className="clickable-row" onClick={() => setModal({ expense: x, key: Date.now() })}>
                    <Table.Td>
                      <Text size="sm">{fmtDate(x.expenseDate)}</Text>
                    </Table.Td>
                    <Table.Td>
                      <Text size="sm">{CATEGORY_LABEL[x.category]}</Text>
                    </Table.Td>
                    <Table.Td>
                      <Text size="sm">{x.description ?? "—"}</Text>
                      {x.supplier && (
                        <Text size="xs" c="dimmed">
                          {x.supplier}
                        </Text>
                      )}
                    </Table.Td>
                    <Table.Td>
                      {x.plate ? (
                        <Text size="sm" fw={600} ff="monospace">
                          {x.plate}
                        </Text>
                      ) : (
                        <Text size="sm" c="dimmed">
                          General
                        </Text>
                      )}
                    </Table.Td>
                    <Table.Td>
                      <Text size="sm">{x.employeeName ?? "—"}</Text>
                      {x.paidWithCash && (
                        <Text size="xs" c="dimmed">
                          Con el efectivo entregado
                        </Text>
                      )}
                    </Table.Td>
                    <Table.Td className="num">
                      <Text size="sm" fw={600} c={x.amountCents < 0 ? "teal" : undefined}>
                        {fmtEuros(x.amountCents)}
                      </Text>
                      {x.amountCents < 0 && (
                        <Text size="xs" c="dimmed">
                          Devolución
                        </Text>
                      )}
                    </Table.Td>
                    <Table.Td>
                      {x.withInvoice ? (
                        <Badge size="sm" variant="light" color="teal">
                          {x.invoiceNumber ?? "Sí"}
                        </Badge>
                      ) : (
                        <Badge size="sm" variant="outline" color="gray">
                          Sin factura
                        </Badge>
                      )}
                    </Table.Td>
                    <Table.Td onClick={(ev) => ev.stopPropagation()}>
                      <Group gap={2} wrap="nowrap" justify="flex-end">
                        {x.hasPhoto && (
                          <Tooltip label="Ver factura">
                            <ActionIcon variant="subtle" onClick={() => setPhotoFor(x)} aria-label="Ver factura">
                              <IconPaperclip size={16} />
                            </ActionIcon>
                          </Tooltip>
                        )}
                        <Menu position="bottom-end" withinPortal>
                          <Menu.Target>
                            <ActionIcon variant="subtle" color="gray" aria-label="Acciones">
                              <IconDots size={18} />
                            </ActionIcon>
                          </Menu.Target>
                          <Menu.Dropdown>
                            <Menu.Item leftSection={<IconPencil size={16} />} onClick={() => setModal({ expense: x, key: Date.now() })}>
                              Editar
                            </Menu.Item>
                            {x.hasPhoto && (
                              <Menu.Item leftSection={<IconPhotoOff size={16} />} onClick={() => removePhoto(x)}>
                                Quitar foto
                              </Menu.Item>
                            )}
                            <Menu.Divider />
                            <Menu.Item color="red" leftSection={<IconTrash size={16} />} onClick={() => remove(x)}>
                              Borrar
                            </Menu.Item>
                          </Menu.Dropdown>
                        </Menu>
                      </Group>
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        )}
      </Card>

      <Modal
        opened={modal !== null}
        onClose={() => setModal(null)}
        title={<Text fw={600} size="lg">{modal?.expense ? "Editar gasto" : "Nuevo gasto"}</Text>}
        size="lg"
      >
        {modal && (
          <ExpenseForm
            key={modal.key}
            onCreated={loadOptions}
            expense={modal.expense}
            defaults={modal.defaults}
            vehicles={vehicles}
            employees={employees}
            suppliers={suppliers}
            onCancel={() => setModal(null)}
            onSaved={(again) => {
              notifications.show({ color: "teal", message: modal.expense ? "Gasto actualizado" : "Gasto guardado" });
              if (again) openNew(again);
              else setModal(null);
              load();
            }}
          />
        )}
      </Modal>

      <Modal
        opened={photoFor !== null}
        onClose={() => setPhotoFor(null)}
        size="xl"
        title={<Text fw={600} size="lg">Factura · {fmtDate(photoFor?.expenseDate)}</Text>}
      >
        {photoFor && <AttachmentViewer key={photoFor.id} load={() => api.getExpensePhoto(photoFor.id)} />}
      </Modal>
    </Stack>
  );
}

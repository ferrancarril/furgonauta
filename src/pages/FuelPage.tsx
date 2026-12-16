import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Card,
  Drawer,
  Group,
  Loader,
  Menu,
  Modal,
  SimpleGrid,
  Stack,
  Table,
  Tabs,
  Text,
  Title,
  Tooltip,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import {
  IconCash,
  IconDots,
  IconFileInvoice,
  IconGasStation,
  IconPaperclip,
  IconPencil,
  IconPhotoOff,
  IconPlus,
  IconTrash,
} from "@tabler/icons-react";
import dayjs from "dayjs";

import { api, errorMessage, type CashBalance, type CashKind, type FuelSummary, type Ticket } from "../api";
import CashLedger from "../components/CashLedger";
import CashMovementForm from "../components/CashMovementForm";
import QuickCash from "../components/QuickCash";
import TicketForm, { type Option, type TicketDefaults } from "../components/TicketForm";
import AttachmentViewer from "../components/AttachmentViewer";
import MonthNav from "../components/MonthNav";
import { confirmAction } from "../lib/confirm";
import { deleteWithUndo } from "../lib/undo";
import { PAYMENT_LABEL } from "../lib/labels";
import {
  capitalize,
  fmtDate,
  fmtDecimal,
  fmtEuros,
  fmtKm,
  fmtLiters,
  fmtPricePerLiter,
  monthRange,
} from "../lib/format";

function StatTile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Card withBorder padding="md">
      <Text size="sm" c="dimmed">
        {label}
      </Text>
      <Text fz={24} fw={650} className="num" ta="left" mt={2}>
        {value}
      </Text>
      {hint && (
        <Text size="xs" c="dimmed" mt={2}>
          {hint}
        </Text>
      )}
    </Card>
  );
}

type TicketModal = { ticket: Ticket | null; defaults?: TicketDefaults; key: number };

export default function FuelPage() {
  const [month, setMonth] = useState(dayjs().format("YYYY-MM"));
  const [tab, setTab] = useState<string | null>("tickets");
  const [tickets, setTickets] = useState<Ticket[] | null>(null);
  const [summary, setSummary] = useState<FuelSummary | null>(null);
  const [balances, setBalances] = useState<CashBalance[] | null>(null);
  const [vehicles, setVehicles] = useState<Option[]>([]);
  const [employees, setEmployees] = useState<Option[]>([]);
  const [error, setError] = useState<string | null>(null);

  const [ticketModal, setTicketModal] = useState<TicketModal | null>(null);
  const [cashModal, setCashModal] = useState<{ employeeId?: number; kind: CashKind } | null>(null);
  const [ledgerFor, setLedgerFor] = useState<CashBalance | null>(null);
  const [quickCash, setQuickCash] = useState(false);
  const [photoFor, setPhotoFor] = useState<Ticket | null>(null);

  const { from, to } = monthRange(month);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [t, s, b] = await Promise.all([
        api.listFuelTickets(from, to),
        api.fuelSummary(from, to),
        api.cashBalances(),
      ]);
      setTickets(t);
      setSummary(s);
      setBalances(b);
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [from, to]);

  useEffect(() => {
    load();
  }, [load]);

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

  const stations = useMemo(
    () => [...new Set((tickets ?? []).map((t) => t.station).filter((s): s is string => !!s))].sort(),
    [tickets],
  );

  const openNewTicket = (defaults?: TicketDefaults) => setTicketModal({ ticket: null, defaults, key: Date.now() });

  async function deleteTicket(t: Ticket) {
    await deleteWithUndo(() => api.deleteFuelTicket(t.id), "Ticket", load);
  }

  async function removePhoto(t: Ticket) {
    const ok = await confirmAction({
      title: "Quitar la foto",
      message: `La foto del ticket de ${t.plate} del ${fmtDate(t.ticketDate)} se borrará. El ticket se queda.`,
      confirmLabel: "Quitar foto",
      danger: true,
    });
    if (!ok) return;
    try {
      await api.deleteTicketPhoto(t.id);
      load();
    } catch (e) {
      notifications.show({ color: "red", message: errorMessage(e) });
    }
  }

  const pendingTotal = (balances ?? []).filter((b) => b.balanceCents > 0).reduce((s, b) => s + b.balanceCents, 0);

  return (
    <Stack gap="lg">
      <Group justify="space-between" align="flex-end" data-tour="combustible-cabecera">
        <div>
          <Title order={2}>Combustible</Title>
          <Text c="dimmed">Tickets de gasolinera y efectivo entregado a los trabajadores.</Text>
        </div>
        <Group gap="xs">
          <MonthNav month={month} onChange={setMonth} />
          <Button
            variant="light"
            leftSection={<IconCash size={18} />}
            onClick={() => setQuickCash(true)}
            data-tour="combustible-entregar"
          >
            Entregar dinero
          </Button>
          <Button leftSection={<IconPlus size={18} />} onClick={() => openNewTicket()} data-tour="combustible-nuevo-ticket">
            Nuevo ticket
          </Button>
        </Group>
      </Group>

      {error && <Alert color="red">{error}</Alert>}

      {summary && (
        <SimpleGrid cols={{ base: 2, lg: 4 }} data-tour="combustible-resumen">
          <StatTile
            label={`Gasto en ${dayjs(from).format("MMMM")}`}
            value={fmtEuros(summary.totalCents)}
            hint={
              `${summary.tickets} tickets · efectivo ${fmtEuros(summary.cashCents)} · tarjeta ${fmtEuros(summary.cardCents)}` +
              (summary.otherCents > 0 ? ` · otros ${fmtEuros(summary.otherCents)}` : "")
            }
          />
          <StatTile label="Litros" value={fmtLiters(summary.litersCentis)} />
          <StatTile label="Precio medio" value={fmtPricePerLiter(summary.avgCentsPerLiter)} hint="Solo tickets con litros" />
          <StatTile
            label="Efectivo pendiente"
            value={fmtEuros(pendingTotal)}
            hint={
              summary.withoutInvoice > 0
                ? `${summary.withoutInvoice} ${summary.withoutInvoice === 1 ? "ticket" : "tickets"} del mes sin factura`
                : "Todos los tickets del mes con factura"
            }
          />
        </SimpleGrid>
      )}

      <Tabs value={tab} onChange={setTab} keepMounted={false}>
        <Tabs.List>
          <Tabs.Tab data-tour="combustible-tab-tickets" value="tickets" leftSection={<IconGasStation size={16} />}>
            Tickets
          </Tabs.Tab>
          <Tabs.Tab data-tour="combustible-tab-efectivo" value="efectivo" leftSection={<IconCash size={16} />}>
            Efectivo por trabajador
          </Tabs.Tab>
          <Tabs.Tab data-tour="combustible-tab-vehiculos" value="vehiculos" leftSection={<IconFileInvoice size={16} />}>
            Consumo por vehículo
          </Tabs.Tab>
        </Tabs.List>

        <Tabs.Panel value="tickets" pt="md">
          <Card withBorder padding={0} data-tour="combustible-tickets">
            {tickets === null ? (
              <Group p="xl" justify="center">
                <Loader />
              </Group>
            ) : tickets.length === 0 ? (
              <Stack align="center" p="xl" gap="xs">
                <IconGasStation size={40} stroke={1.2} color="var(--mantine-color-dimmed)" />
                <Text c="dimmed">No hay tickets en {capitalize(dayjs(from).format("MMMM YYYY"))}.</Text>
                <Button variant="light" onClick={() => openNewTicket()}>
                  Añadir ticket
                </Button>
              </Stack>
            ) : (
              <Table.ScrollContainer minWidth={950}>
                <Table verticalSpacing="sm" horizontalSpacing="md" highlightOnHover>
                  <Table.Thead>
                    <Table.Tr>
                      <Table.Th>Fecha</Table.Th>
                      <Table.Th>Vehículo</Table.Th>
                      <Table.Th>Pagó</Table.Th>
                      <Table.Th>Gasolinera</Table.Th>
                      <Table.Th className="num">Litros</Table.Th>
                      <Table.Th className="num">€/l</Table.Th>
                      <Table.Th className="num">Importe</Table.Th>
                      <Table.Th>Factura</Table.Th>
                      <Table.Th w={80} />
                    </Table.Tr>
                  </Table.Thead>
                  <Table.Tbody>
                    {tickets.map((t) => (
                      <Table.Tr key={t.id} className="clickable-row" onClick={() => setTicketModal({ ticket: t, key: Date.now() })}>
                        <Table.Td>
                          <Text size="sm">{fmtDate(t.ticketDate)}</Text>
                        </Table.Td>
                        <Table.Td>
                          <Text size="sm" fw={600} ff="monospace">
                            {t.plate}
                          </Text>
                        </Table.Td>
                        <Table.Td>
                          <Text size="sm">{t.employeeName ?? "—"}</Text>
                          <Text size="xs" c="dimmed">
                            {t.payment === "otro" ? "Lo pagué yo / otro" : PAYMENT_LABEL[t.payment]}
                          </Text>
                        </Table.Td>
                        <Table.Td>
                          <Text size="sm">{t.station ?? "—"}</Text>
                        </Table.Td>
                        <Table.Td className="num">{fmtLiters(t.litersCentis)}</Table.Td>
                        <Table.Td className="num">
                          {t.litersCentis ? fmtPricePerLiter(Math.round((t.amountCents * 100) / t.litersCentis)) : "—"}
                        </Table.Td>
                        <Table.Td className="num">
                          <Text size="sm" fw={600}>
                            {fmtEuros(t.amountCents)}
                          </Text>
                        </Table.Td>
                        <Table.Td>
                          {t.withInvoice ? (
                            <Badge size="sm" variant="light" color="teal">
                              {t.invoiceNumber ?? "Sí"}
                            </Badge>
                          ) : (
                            <Badge size="sm" variant="outline" color="gray">
                              Sin factura
                            </Badge>
                          )}
                        </Table.Td>
                        <Table.Td onClick={(ev) => ev.stopPropagation()}>
                          <Group gap={2} wrap="nowrap" justify="flex-end">
                            {t.hasPhoto && (
                              <Tooltip label="Ver foto">
                                <ActionIcon variant="subtle" onClick={() => setPhotoFor(t)} aria-label="Ver foto">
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
                                <Menu.Item
                                  leftSection={<IconPencil size={16} />}
                                  onClick={() => setTicketModal({ ticket: t, key: Date.now() })}
                                >
                                  Editar
                                </Menu.Item>
                                {t.hasPhoto && (
                                  <Menu.Item leftSection={<IconPhotoOff size={16} />} onClick={() => removePhoto(t)}>
                                    Quitar foto
                                  </Menu.Item>
                                )}
                                <Menu.Divider />
                                <Menu.Item color="red" leftSection={<IconTrash size={16} />} onClick={() => deleteTicket(t)}>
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
        </Tabs.Panel>

        <Tabs.Panel value="efectivo" pt="md">
          <Card withBorder padding={0} data-tour="combustible-efectivo">
            {balances === null ? (
              <Group p="xl" justify="center">
                <Loader />
              </Group>
            ) : balances.length === 0 ? (
              <Text p="xl" c="dimmed" ta="center">
                No hay trabajadores. Dalos de alta en «Trabajadores».
              </Text>
            ) : (
              <Table.ScrollContainer minWidth={900}>
              <Table verticalSpacing="sm" horizontalSpacing="sm" highlightOnHover>
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>Trabajador</Table.Th>
                    <Table.Th className="num">Entregado</Table.Th>
                    <Table.Th className="num">Justificado con tickets</Table.Th>
                    <Table.Th className="num">Devuelto</Table.Th>
                    <Table.Th className="num">Pendiente</Table.Th>
                    <Table.Th style={{ whiteSpace: "nowrap" }}>Último apunte</Table.Th>
                    <Table.Th />
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {balances.map((b) => (
                    <Table.Tr key={b.employeeId} style={{ opacity: b.active ? 1 : 0.55 }}>
                      <Table.Td>
                        <Text fw={600} size="sm" style={{ whiteSpace: "nowrap" }}>
                          {b.name}
                        </Text>
                      </Table.Td>
                      <Table.Td className="num">{fmtEuros(b.givenCents)}</Table.Td>
                      <Table.Td className="num">{fmtEuros(b.spentCents)}</Table.Td>
                      <Table.Td className="num">{fmtEuros(b.returnedCents)}</Table.Td>
                      <Table.Td className="num">
                        {b.balanceCents === 0 ? (
                          <Text size="sm" c="dimmed">
                            Al día
                          </Text>
                        ) : b.balanceCents > 0 ? (
                          <Text size="sm" fw={700}>
                            {fmtEuros(b.balanceCents)}
                          </Text>
                        ) : (
                          <Text size="sm" fw={700}>
                            Se le deben {fmtEuros(-b.balanceCents)}
                          </Text>
                        )}
                      </Table.Td>
                      <Table.Td>
                        <Text size="sm">{fmtDate(b.lastDate)}</Text>
                      </Table.Td>
                      <Table.Td>
                        <Group gap={6} justify="flex-end" wrap="nowrap">
                          <Button size="compact-sm" variant="subtle" onClick={() => setLedgerFor(b)}>
                            Movimientos
                          </Button>
                          <Button
                            size="compact-sm"
                            variant="light"
                            onClick={() => setCashModal({ employeeId: b.employeeId, kind: "entrega" })}
                          >
                            Entregar
                          </Button>
                          {b.balanceCents > 0 && (
                            <Button
                              size="compact-sm"
                              variant="default"
                              onClick={() => setCashModal({ employeeId: b.employeeId, kind: "devolucion" })}
                            >
                              Devolución
                            </Button>
                          )}
                        </Group>
                      </Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
              </Table.ScrollContainer>
            )}
          </Card>
          <Text size="xs" c="dimmed" mt="xs">
            Pendiente = entregado − tickets pagados en efectivo − devuelto. El saldo es acumulado, no solo de este mes.
          </Text>
        </Tabs.Panel>

        <Tabs.Panel value="vehiculos" pt="md">
          <Card withBorder padding={0} data-tour="combustible-consumo">
            {!summary ? (
              <Group p="xl" justify="center">
                <Loader />
              </Group>
            ) : summary.byVehicle.length === 0 ? (
              <Text p="xl" c="dimmed" ta="center">
                No hay vehículos.
              </Text>
            ) : (
              <Table verticalSpacing="sm" horizontalSpacing="md" highlightOnHover>
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>Vehículo</Table.Th>
                    <Table.Th className="num">Tickets</Table.Th>
                    <Table.Th className="num">Litros</Table.Th>
                    <Table.Th className="num">Gasto</Table.Th>
                    <Table.Th className="num">Km del mes</Table.Th>
                    <Table.Th className="num">Consumo</Table.Th>
                    <Table.Th className="num">Coste por km</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {summary.byVehicle.map((v) => (
                    <Table.Tr key={v.vehicleId}>
                      <Table.Td>
                        <Text size="sm" fw={600} ff="monospace">
                          {v.plate}
                        </Text>
                      </Table.Td>
                      <Table.Td className="num">{v.tickets}</Table.Td>
                      <Table.Td className="num">{fmtLiters(v.litersCentis)}</Table.Td>
                      <Table.Td className="num">{fmtEuros(v.amountCents)}</Table.Td>
                      <Table.Td className="num">{fmtKm(v.km)}</Table.Td>
                      <Table.Td className="num">{fmtDecimal(v.litersPer100km, " l/100 km")}</Table.Td>
                      <Table.Td className="num">
                        {v.centsPerKm == null ? "—" : `${fmtDecimal(v.centsPerKm)} cént./km`}
                      </Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            )}
          </Card>
          <Text size="xs" c="dimmed" mt="xs">
            El consumo mensual es aproximado: depende de que los repostajes caigan dentro del mes y de tener los km
            diarios apuntados.
          </Text>
        </Tabs.Panel>
      </Tabs>

      <Modal
        opened={ticketModal !== null}
        onClose={() => setTicketModal(null)}
        title={
          <Text fw={600} size="lg">
            {ticketModal?.ticket ? "Editar ticket" : "Nuevo ticket de combustible"}
          </Text>
        }
        size="lg"
      >
        {ticketModal && (
          <TicketForm
            key={ticketModal.key}
            onCreated={loadOptions}
            ticket={ticketModal.ticket}
            defaults={ticketModal.defaults}
            vehicles={vehicles}
            employees={employees}
            stations={stations}
            onCancel={() => setTicketModal(null)}
            onSaved={(again) => {
              notifications.show({ color: "teal", message: ticketModal.ticket ? "Ticket actualizado" : "Ticket guardado" });
              if (again) openNewTicket(again);
              else setTicketModal(null);
              load();
            }}
          />
        )}
      </Modal>

      <Modal
        opened={cashModal !== null}
        onClose={() => setCashModal(null)}
        title={<Text fw={600} size="lg">Efectivo</Text>}
      >
        {cashModal && (
          <CashMovementForm
            onCreated={loadOptions}
            employees={employees}
            employeeId={cashModal.employeeId}
            kind={cashModal.kind}
            onCancel={() => setCashModal(null)}
            onSaved={() => {
              notifications.show({ color: "teal", message: "Movimiento guardado" });
              setCashModal(null);
              load();
            }}
          />
        )}
      </Modal>

      <Modal
        opened={quickCash}
        onClose={() => setQuickCash(false)}
        size="xl"
        title={<Text fw={600} size="lg">Entregar dinero</Text>}
      >
        {quickCash && (
          <QuickCash
            onCancel={() => setQuickCash(false)}
            onDone={() => {
              setQuickCash(false);
              setTab("efectivo");
              load();
            }}
          />
        )}
      </Modal>

      <Drawer
        opened={ledgerFor !== null}
        onClose={() => setLedgerFor(null)}
        position="right"
        size="lg"
        title={<Text fw={600} size="lg">Efectivo · {ledgerFor?.name}</Text>}
      >
        {ledgerFor && <CashLedger employeeId={ledgerFor.employeeId} onChanged={load} />}
      </Drawer>

      <Modal
        opened={photoFor !== null}
        onClose={() => setPhotoFor(null)}
        size="xl"
        title={
          <Text fw={600} size="lg">
            Ticket · {photoFor?.plate} · {fmtDate(photoFor?.ticketDate)}
          </Text>
        }
      >
        {photoFor && <AttachmentViewer key={photoFor.id} load={() => api.getTicketPhoto(photoFor.id)} />}
      </Modal>
    </Stack>
  );
}

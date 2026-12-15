// Entrega rápida de efectivo: el mismo importe a varios trabajadores con un clic.
// Llega ya rellena: hoy, el importe de la última vez y marcados los mismos que la última vez
// (sin los que faltan, libran o ya han recibido ese día).
import { useEffect, useState } from "react";
import { Alert, Badge, Button, Checkbox, Group, Loader, NumberInput, Paper, SimpleGrid, Stack, Text } from "@mantine/core";
import { DateInput } from "@mantine/dates";
import { notifications } from "@mantine/notifications";
import { IconCash } from "@tabler/icons-react";

import { api, errorMessage, type HandoutPerson, type HandoutPlan } from "../api";
import { fmtDate, fmtEuros, todayIso } from "../lib/format";
import { ABSENCE_LABEL } from "../lib/labels";
import type { AbsenceKind } from "../api";

const plural = (n: number) => (n === 1 ? "1 trabajador" : `${n} trabajadores`);

function why(p: HandoutPerson) {
  if (p.absent) return { text: ABSENCE_LABEL[p.absent as AbsenceKind] ?? "Ausente", color: "orange" };
  if (p.givenCents > 0) return { text: `Ya recibió ${fmtEuros(p.givenCents)} este día`, color: "yellow" };
  if (p.dayOff) return { text: "Ese día libra", color: "gray" };
  return null;
}

export default function QuickCash({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
  const [date, setDate] = useState<string | null>(todayIso());
  const [plan, setPlan] = useState<HandoutPlan | null>(null);
  const [amount, setAmount] = useState<number | string>("");
  const [chosen, setChosen] = useState<Set<number>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!date) return;
    let live = true;
    setError(null);
    api
      .cashHandoutPlan(date)
      .then((p) => {
        if (!live) return;
        setPlan(p);
        // El importe solo se propone la primera vez; si ya lo ha cambiado, se respeta.
        setAmount((a) => (a === "" ? p.amountCents / 100 : a));
        setChosen(new Set(p.people.filter((x) => x.suggested).map((x) => x.employeeId)));
      })
      .catch((e) => live && setError(errorMessage(e)));
    return () => {
      live = false;
    };
  }, [date]);

  const cents = Math.round(Number(amount || 0) * 100);
  const toggle = (id: number) =>
    setChosen((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  async function give() {
    if (!date || cents <= 0 || chosen.size === 0) return;
    setSaving(true);
    setError(null);
    try {
      const ids = await api.giveCash({ employeeIds: [...chosen], movementDate: date, amountCents: cents, notes: null });
      const key = `handout-${ids[0]}`;
      notifications.show({
        id: key,
        color: "teal",
        autoClose: 10_000,
        title: `Entregados ${fmtEuros(cents)} a ${plural(ids.length)}`,
        message: (
          <Group justify="space-between" wrap="nowrap" gap="sm">
            <Text size="sm" c="dimmed">
              Total {fmtEuros(cents * ids.length)}
            </Text>
            <Button
              size="compact-sm"
              variant="light"
              onClick={async () => {
                try {
                  await api.deleteCashMovements(ids);
                  notifications.hide(key);
                  notifications.show({ color: "gray", message: "Entrega deshecha" });
                  onDone();
                } catch (e) {
                  notifications.show({ color: "red", title: "No se pudo deshacer", message: errorMessage(e) });
                }
              }}
            >
              Deshacer
            </Button>
          </Group>
        ),
      });
      onDone();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  const people = plan?.people ?? [];
  const working = people.filter((p) => p.workingIn && !p.absent && !p.dayOff && p.givenCents === 0);

  return (
    <Stack>
      <Group grow align="flex-start" data-tour="reparto-importe">
        <DateInput label="Día" valueFormat="DD/MM/YYYY" maxDate={todayIso()} value={date} onChange={setDate} required />
        <NumberInput
          label="Importe a cada uno"
          thousandSeparator="."
          decimalSeparator=","
          decimalScale={2}
          allowNegative={false}
          hideControls
          suffix=" €"
          value={amount}
          onChange={setAmount}
          data-autofocus
        />
      </Group>
      <Group gap={6}>
        {[20, 30, 50, 100].map((n) => (
          <Button key={n} size="compact-sm" variant={cents === n * 100 ? "filled" : "default"} onClick={() => setAmount(n)}>
            {n} €
          </Button>
        ))}
      </Group>

      <Group justify="space-between" align="flex-end">
        <Text size="sm" c="dimmed">
          {plan?.lastDate
            ? `Marcados los mismos que el ${fmtDate(plan.lastDate)}, menos quien falta o libra.`
            : "Marcados los que conducen ese día."}
        </Text>
        <Group gap={6}>
          <Button size="compact-sm" variant="subtle" onClick={() => setChosen(new Set(working.map((p) => p.employeeId)))}>
            Los que trabajan ese día
          </Button>
          <Button size="compact-sm" variant="subtle" color="gray" onClick={() => setChosen(new Set())}>
            Ninguno
          </Button>
        </Group>
      </Group>

      {plan === null && !error ? (
        <Group justify="center" p="md">
          <Loader size="sm" />
        </Group>
      ) : (
        <SimpleGrid cols={2} spacing="xs" data-tour="reparto-personas">
          {people.map((p) => {
            const note = why(p);
            const on = chosen.has(p.employeeId);
            return (
              <Paper
                key={p.employeeId}
                withBorder
                p="xs"
                radius="md"
                onClick={() => toggle(p.employeeId)}
                style={{
                  cursor: "pointer",
                  borderColor: on ? "var(--mantine-color-blue-5)" : undefined,
                  background: on ? "var(--mantine-color-blue-0)" : undefined,
                }}
              >
                <Group gap="sm" wrap="nowrap" align="flex-start">
                  <Checkbox checked={on} readOnly tabIndex={-1} mt={3} aria-label={p.name} style={{ pointerEvents: "none" }} />
                  <div style={{ minWidth: 0 }}>
                    <Text size="sm" fw={600}>
                      {p.name}
                    </Text>
                    <Group gap={6}>
                      {p.workingIn && (
                        <Text size="xs" c="dimmed">
                          En {p.workingIn}
                        </Text>
                      )}
                      {p.balanceCents > 0 && (
                        <Text size="xs" c="dimmed">
                          · pendiente {fmtEuros(p.balanceCents)}
                        </Text>
                      )}
                    </Group>
                    {note && (
                      <Badge size="xs" variant="light" color={note.color} tt="none" mt={2}>
                        {note.text}
                      </Badge>
                    )}
                  </div>
                </Group>
              </Paper>
            );
          })}
        </SimpleGrid>
      )}

      {error && <Alert color="red">{error}</Alert>}
      <Group justify="flex-end">
        <Button variant="default" onClick={onCancel} data-tour="formulario-cancelar">
          Cancelar
        </Button>
        <Button
          data-tour="reparto-dar"
          size="md"
          leftSection={<IconCash size={20} />}
          loading={saving}
          disabled={!date || cents <= 0 || chosen.size === 0}
          onClick={give}
        >
          {chosen.size === 0
            ? "Marca a quién"
            : `Dar ${fmtEuros(cents)} a ${plural(chosen.size)}${chosen.size > 1 ? ` (${fmtEuros(cents * chosen.size)})` : ""}`}
        </Button>
      </Group>
    </Stack>
  );
}

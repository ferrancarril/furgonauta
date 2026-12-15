import { useEffect, useState } from "react";
import { Alert, Button, Group, Modal, NumberInput, Stack, Text, TextInput } from "@mantine/core";
import { DateInput } from "@mantine/dates";
import { notifications } from "@mantine/notifications";

import { api, errorMessage, type VehicleListItem } from "../api";
import { fmtDate, fmtKm, todayIso } from "../lib/format";

const normalize = (s: string) => s.replace(/[^0-9a-z]/gi, "").toUpperCase();

/**
 * Reinicio del cuentakilómetros (cambio de cuadro, puesta a cero) con doble confirmación:
 * primero se explica y se piden los datos; después hay que escribir la matrícula para hacerlo.
 */
export default function OdometerResetModal({
  vehicle,
  onClose,
  onDone,
}: {
  vehicle: VehicleListItem | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const [step, setStep] = useState<1 | 2>(1);
  const [date, setDate] = useState<string | null>(todayIso());
  const [km, setKm] = useState<number | string>("");
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setStep(1);
    setDate(todayIso());
    setKm("");
    setTyped("");
    setError(null);
  }, [vehicle?.id]);

  if (!vehicle) return null;
  const plate = vehicle.plate;
  const ready = !!date && km !== "" && Number(km) >= 0;

  async function confirm() {
    if (!date || km === "") return;
    setSaving(true);
    setError(null);
    try {
      await api.resetOdometer(vehicle!.id, date, Number(km));
      notifications.show({ color: "teal", message: `Cuentakilómetros de ${plate} reiniciado el ${fmtDate(date)}` });
      onDone();
      onClose();
    } catch (e) {
      setError(errorMessage(e));
      setStep(1);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal opened onClose={onClose} title={<Text fw={600} size="lg">Reiniciar cuentakilómetros · {plate}</Text>} size="lg">
      {step === 1 ? (
        <Stack>
          <Text size="sm">
            Úsalo solo si se ha cambiado el cuadro o el cuentakilómetros se ha puesto a cero. Los km apuntados hasta
            ahora se conservan; a partir de ese día se cuenta desde la cifra nueva.
          </Text>
          {vehicle.lastKm != null && vehicle.lastReadingDate && (
            <Text size="sm" c="dimmed">
              Última lectura: {fmtKm(vehicle.lastKm)} el {fmtDate(vehicle.lastReadingDate)}.
            </Text>
          )}
          <Group grow align="flex-start">
            <DateInput
              label="Día del cambio"
              valueFormat="DD/MM/YYYY"
              maxDate={todayIso()}
              value={date}
              onChange={setDate}
              required
            />
            <NumberInput
              label="Km que marca ahora"
              description="El cuentakilómetros nuevo, ese día"
              thousandSeparator="."
              decimalSeparator=","
              allowNegative={false}
              allowDecimal={false}
              hideControls
              suffix=" km"
              value={km}
              onChange={setKm}
              required
              data-autofocus
            />
          </Group>
          {error && <Alert color="red">{error}</Alert>}
          <Group justify="flex-end">
            <Button variant="default" onClick={onClose} data-tour="formulario-cancelar">
              Cancelar
            </Button>
            <Button onClick={() => setStep(2)} disabled={!ready}>
              Continuar
            </Button>
          </Group>
        </Stack>
      ) : (
        <Stack>
          <Alert color="red" title="¿Seguro que quieres reiniciar el cuentakilómetros?">
            Desde el {fmtDate(date!)}, {plate} contará a partir de {fmtKm(Number(km))}. El salto no se sumará como
            kilómetros recorridos y las lecturas nuevas ya no se compararán con las anteriores.
          </Alert>
          <TextInput
            label={`Para confirmar, escribe la matrícula: ${plate}`}
            value={typed}
            onChange={(e) => setTyped(e.currentTarget.value)}
            data-autofocus
          />
          <Group justify="flex-end">
            <Button variant="default" onClick={() => setStep(1)}>
              Atrás
            </Button>
            <Button color="red" onClick={confirm} loading={saving} disabled={normalize(typed) !== normalize(plate)}>
              Sí, reiniciar
            </Button>
          </Group>
        </Stack>
      )}
    </Modal>
  );
}

import { useState } from "react";
import { Alert, Button, Group, Modal, Stack, Text } from "@mantine/core";
import { DateInput } from "@mantine/dates";

import { errorMessage } from "../api";
import { todayIso } from "../lib/format";

/**
 * Archivar un trabajador o retirar un vehículo pidiendo la fecha real: los análisis la usan
 * para dejar de contar su coste a partir de ese día, sin tocar los meses anteriores.
 */
export default function ArchiveModal({
  opened,
  title,
  explanation,
  dateLabel,
  confirmLabel,
  onConfirm,
  onClose,
}: {
  opened: boolean;
  title: string;
  explanation: string;
  dateLabel: string;
  confirmLabel: string;
  onConfirm: (date: string) => Promise<void>;
  onClose: () => void;
}) {
  const [date, setDate] = useState<string | null>(todayIso());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    if (!date) return;
    setSaving(true);
    setError(null);
    try {
      await onConfirm(date);
      onClose();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal opened={opened} onClose={onClose} title={<Text fw={600} size="lg">{title}</Text>} closeOnClickOutside={false}>
      <Stack>
        <Text size="sm">{explanation}</Text>
        <DateInput
          label={dateLabel}
          valueFormat="DD/MM/YYYY"
          value={date}
          onChange={setDate}
          required
          wrapperProps={{ "data-tour": "archivar-fecha" }}
        />
        {error && <Alert color="red">{error}</Alert>}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose} data-tour="formulario-cancelar">
            Cancelar
          </Button>
          <Button color="red" onClick={confirm} loading={saving} disabled={!date}>
            {confirmLabel}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}

import { Text } from "@mantine/core";
import { modals } from "@mantine/modals";

/** Pregunta de confirmación con botones claros (sustituye a window.confirm). */
export function confirmAction({
  title,
  message,
  confirmLabel,
  danger = false,
}: {
  title: string;
  message: string;
  confirmLabel: string;
  danger?: boolean;
}): Promise<boolean> {
  return new Promise((resolve) => {
    modals.openConfirmModal({
      title: <Text fw={600}>{title}</Text>,
      children: <Text size="sm">{message}</Text>,
      labels: { confirm: confirmLabel, cancel: "Cancelar" },
      confirmProps: danger ? { color: "red" } : undefined,
      onConfirm: () => resolve(true),
      onCancel: () => resolve(false),
      onClose: () => resolve(false),
    });
  });
}

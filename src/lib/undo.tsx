import { Button, Group, Text } from "@mantine/core";
import { notifications } from "@mantine/notifications";

import { api, errorMessage, type TrashId } from "../api";

/**
 * Aviso tras borrar algo, con botón «Deshacer» durante unos segundos.
 * Lo borrado queda además en la papelera (Copias de seguridad → Papelera) 90 días.
 */
export function notifyDeleted(trashId: TrashId, what: string, reload: () => void) {
  const id = `undo-${trashId}`;
  notifications.show({
    id,
    color: "gray",
    autoClose: 10_000,
    title: `${what} borrado`,
    message: (
      <Group justify="space-between" wrap="nowrap" gap="sm">
        <Text size="sm" c="dimmed">
          Está en la papelera.
        </Text>
        <Button
          size="compact-sm"
          variant="light"
          onClick={async () => {
            try {
              await api.restoreFromTrash(trashId);
              notifications.hide(id);
              notifications.show({ color: "teal", message: `${what} recuperado` });
              reload();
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
}

/** Borra con la función dada y ofrece deshacer. Devuelve false si falló. */
export async function deleteWithUndo(remove: () => Promise<TrashId>, what: string, reload: () => void) {
  try {
    const trashId = await remove();
    notifyDeleted(trashId, what, reload);
    reload();
    return true;
  } catch (e) {
    notifications.show({ color: "red", title: "No se pudo borrar", message: errorMessage(e) });
    return false;
  }
}

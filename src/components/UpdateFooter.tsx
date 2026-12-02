import { useCallback, useEffect, useRef, useState } from "react";
import { Loader, Text, Tooltip, UnstyledButton } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { IconDownload } from "@tabler/icons-react";
import { check, type Update } from "@tauri-apps/plugin-updater";

import { confirmAction } from "../lib/confirm";
import { confirmDiscard } from "../lib/dirty";

const FIRST_CHECK_MS = 5_000;
const EVERY_MS = 12 * 60 * 60 * 1000;

/**
 * Versión de la app y aviso de versiones nuevas. Mira en las Releases de GitHub al abrir la app y
 * cada 12 horas; sin internet no dice nada. Pulsando la versión se busca a mano.
 */
export default function UpdateFooter({ version }: { version: string | undefined }) {
  const [update, setUpdate] = useState<Update | null>(null);
  const [busy, setBusy] = useState<"checking" | "installing" | null>(null);
  const announced = useRef(false);

  const find = useCallback(async (manual: boolean) => {
    if (manual) setBusy("checking");
    try {
      const found = await check();
      setUpdate(found);
      if (found && !announced.current) {
        announced.current = true;
        notifications.show({
          color: "teal",
          title: "Hay una versión nueva de Furgonauta",
          message: "Pulsa «Instalar la versión nueva», abajo a la izquierda.",
          autoClose: 15_000,
        });
      } else if (!found && manual) {
        notifications.show({ color: "teal", message: `Ya tienes la última versión (${version ?? "—"})` });
      }
    } catch {
      if (manual)
        notifications.show({ color: "red", message: "No se ha podido comprobar. ¿Hay internet? Prueba más tarde." });
    } finally {
      if (manual) setBusy(null);
    }
  }, [version]);

  useEffect(() => {
    // En desarrollo no: ofrecería instalar la versión publicada encima.
    if (import.meta.env.DEV) return;
    const first = setTimeout(() => find(false), FIRST_CHECK_MS);
    const every = setInterval(() => find(false), EVERY_MS);
    return () => {
      clearTimeout(first);
      clearInterval(every);
    };
  }, [find]);

  async function install() {
    if (!update) return;
    if (!(await confirmDiscard())) return;
    const ok = await confirmAction({
      title: `Instalar la versión ${update.version}`,
      message:
        "Se descarga de internet y se instala. La app se cerrará sola para instalarse; si al terminar no se abre, " +
        "ábrela como siempre. Tus datos no se tocan: se quedan en su carpeta y, si la versión nueva necesita " +
        "cambiar algo, antes guarda una copia.",
      confirmLabel: "Instalar ahora",
    });
    if (!ok) return;
    setBusy("installing");
    const id = notifications.show({ loading: true, autoClose: false, withCloseButton: false, message: "Descargando la versión nueva…" });
    try {
      let total = 0;
      let done = 0;
      await update.downloadAndInstall((event) => {
        if (event.event === "Started") total = event.data.contentLength ?? 0;
        if (event.event === "Progress") {
          done += event.data.chunkLength;
          if (total > 0)
            notifications.update({ id, message: `Descargando la versión nueva… ${Math.round((done / total) * 100)} %` });
        }
        if (event.event === "Finished") notifications.update({ id, message: "Instalando… la app se cerrará sola" });
      });
    } catch (e) {
      notifications.update({
        id,
        loading: false,
        color: "red",
        autoClose: 10_000,
        withCloseButton: true,
        message: `No se ha podido instalar: ${String(e)}. Prueba más tarde.`,
      });
      setBusy(null);
    }
  }

  return (
    <>
      {update && (
        <UnstyledButton
          onClick={install}
          disabled={busy === "installing"}
          mx="xs"
          mb={6}
          px="sm"
          py={8}
          style={{ borderRadius: "var(--mantine-radius-md)", background: "var(--mantine-color-teal-light)" }}
        >
          <Text size="sm" fw={600} c="teal.8" style={{ display: "flex", alignItems: "center", gap: 6 }}>
            {busy === "installing" ? <Loader size={14} color="teal" /> : <IconDownload size={16} />}
            Instalar la versión nueva ({update.version})
          </Text>
        </UnstyledButton>
      )}
      <Tooltip label="Buscar versiones nuevas" position="right">
        <UnstyledButton onClick={() => find(true)} disabled={busy !== null} px="sm" pb="xs">
          <Text size="xs" c="dimmed" style={{ display: "flex", alignItems: "center", gap: 6 }}>
            Versión {version ?? "—"}
            {busy === "checking" && <Loader size={10} />}
          </Text>
        </UnstyledButton>
      </Tooltip>
    </>
  );
}

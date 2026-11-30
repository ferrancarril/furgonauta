import { useEffect } from "react";

import { confirmAction } from "./confirm";

// Pantallas con cambios sin guardar (p. ej. km apuntados sin pulsar «Guardar»).
const dirty = new Set<string>();

/** Marca la pantalla `id` como «con cambios sin guardar» mientras `isDirty` sea verdadero. */
export function useDirty(id: string, isDirty: boolean) {
  useEffect(() => {
    if (isDirty) dirty.add(id);
    else dirty.delete(id);
    return () => {
      dirty.delete(id);
    };
  }, [id, isDirty]);
}

/** Si hay cambios sin guardar, pregunta antes de perderlos. Devuelve true si se puede seguir. */
export async function confirmDiscard(what = "Hay datos apuntados que todavía no se han guardado."): Promise<boolean> {
  if (dirty.size === 0) return true;
  const ok = await confirmAction({
    title: "Cambios sin guardar",
    message: `${what} Si sigues, se perderán.`,
    confirmLabel: "Seguir sin guardar",
    danger: true,
  });
  if (ok) dirty.clear();
  return ok;
}

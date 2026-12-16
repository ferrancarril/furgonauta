import { useEffect, useState } from "react";
import { ActionIcon, Badge, Button, Divider, Group, SimpleGrid, Stack, Text, Tooltip } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { open } from "@tauri-apps/plugin-dialog";
import { openPath } from "@tauri-apps/plugin-opener";
import { IconExternalLink, IconPaperclip, IconX } from "@tabler/icons-react";

import { api, errorMessage, type Document, type Ownership } from "../api";

/** Archivos elegidos en el formulario, por tipo de documento; se guardan al guardar el vehículo. */
export type PendingDocs = Record<string, string[]>;

const fileName = (path: string) => path.split(/[\\/]/).pop() ?? path;

/**
 * Los papeles que se piden de un vehículo, según cómo es: el contrato depende de si es renting,
 * leasing o propio, y el del tacógrafo solo si lo lleva. Los nombres son los mismos que en
 * Documentos, así lo que se suba allí a este vehículo con ese tipo sale aquí también.
 */
export function documentSlots(ownership: Ownership, financed: boolean, hasTachograph: boolean): string[] {
  const contract =
    ownership === "renting"
      ? ["Contrato de renting"]
      : ownership === "leasing"
        ? ["Contrato de leasing"]
        : financed
          ? ["Factura de compra", "Contrato de financiación"]
          : ["Factura de compra"];
  return [
    "Permiso de circulación",
    "Ficha técnica",
    ...contract,
    "Póliza de seguro",
    "Informe de ITV",
    ...(hasTachograph ? ["Certificado del tacógrafo"] : []),
    "Tarjeta de transporte",
  ];
}

/** Guarda los archivos elegidos como documentos de ese vehículo. Devuelve los que fallaron. */
export async function savePendingDocs(vehicleId: number, pending: PendingDocs): Promise<string[]> {
  const failed: string[] = [];
  for (const [docType, paths] of Object.entries(pending)) {
    for (const path of paths) {
      try {
        await api.createDocument({ ownerType: "vehiculo", ownerId: vehicleId, docType, title: docType, expiresOn: null, notes: null }, path);
      } catch (e) {
        failed.push(`${docType} (${fileName(path)}): ${errorMessage(e)}`);
      }
    }
  }
  return failed;
}

async function openDoc(d: Document) {
  try {
    await openPath(await api.documentPath(d.id));
  } catch (e) {
    notifications.show({ color: "red", title: "No se pudo abrir", message: errorMessage(e) });
  }
}

/** La sección «Documentos» del formulario del vehículo. */
export default function VehicleDocuments({
  vehicleId,
  slots,
  pending,
  onChange,
}: {
  vehicleId: number | null;
  slots: string[];
  pending: PendingDocs;
  onChange: (pending: PendingDocs) => void;
}) {
  const [docs, setDocs] = useState<Document[]>([]);
  useEffect(() => {
    if (vehicleId != null) api.listDocuments("vehiculo", vehicleId).then(setDocs).catch(() => setDocs([]));
  }, [vehicleId]);

  const same = (a: string, b: string) => a.localeCompare(b, "es", { sensitivity: "base" }) === 0;
  const others = docs.filter((d) => !slots.some((s) => same(s, d.docType)));

  async function attach(docType: string) {
    const picked = await open({ title: `Elegir: ${docType}`, multiple: true, directory: false });
    if (!picked) return;
    const paths = Array.isArray(picked) ? picked : [picked];
    onChange({ ...pending, [docType]: [...(pending[docType] ?? []), ...paths] });
  }
  const unpick = (docType: string, path: string) =>
    onChange({ ...pending, [docType]: (pending[docType] ?? []).filter((p) => p !== path) });

  const saved = (d: Document) => (
    <Tooltip key={d.id} label={`Abrir ${d.originalName}`}>
      <Button size="compact-xs" variant="light" color="teal" leftSection={<IconExternalLink size={12} />} onClick={() => openDoc(d)} maw={220}>
        <Text size="xs" truncate>
          {d.title !== d.docType ? d.title : d.originalName}
        </Text>
      </Button>
    </Tooltip>
  );

  return (
    <Stack gap="xs" data-tour="vehiculos-form-documentos">
      <Divider label="Documentos (opcional)" labelPosition="left" mt="xs" />
      <Text size="xs" c="dimmed" mt={-6}>
        Adjunta los papeles del vehículo. Se guardan en <b>Documentos</b>, ya enlazados a este vehículo; lo que subas allí
        después con este vehículo y su tipo también sale aquí.
      </Text>
      <SimpleGrid cols={2} spacing="xs" verticalSpacing={6}>
        {slots.map((docType) => {
          const mine = docs.filter((d) => same(d.docType, docType));
          const picked = pending[docType] ?? [];
          return (
            <Group key={docType} gap={6} wrap="nowrap" justify="space-between" p={6} style={{ borderRadius: 6, background: "var(--mantine-color-gray-0)" }}>
              <Stack gap={4} style={{ minWidth: 0 }}>
                <Text size="sm" fw={500}>
                  {docType}
                </Text>
                {(mine.length > 0 || picked.length > 0) && (
                  <Group gap={4}>
                    {mine.map(saved)}
                    {picked.map((p) => (
                      <Badge
                        key={p}
                        variant="light"
                        color="blue"
                        maw={220}
                        rightSection={
                          <ActionIcon size="xs" variant="transparent" onClick={() => unpick(docType, p)} aria-label="Quitar este archivo">
                            <IconX size={12} />
                          </ActionIcon>
                        }
                      >
                        {fileName(p)}
                      </Badge>
                    ))}
                  </Group>
                )}
              </Stack>
              <Button size="compact-sm" variant="default" leftSection={<IconPaperclip size={14} />} onClick={() => attach(docType)}>
                {mine.length + picked.length > 0 ? "Añadir otro" : "Adjuntar"}
              </Button>
            </Group>
          );
        })}
      </SimpleGrid>
      {others.length > 0 && (
        <Group gap={6}>
          <Text size="sm" c="dimmed">
            Otros documentos de este vehículo:
          </Text>
          {others.map(saved)}
        </Group>
      )}
      {Object.values(pending).some((p) => p.length > 0) && (
        <Text size="xs" c="blue.7">
          Los archivos en azul se guardan al pulsar {vehicleId == null ? "«Dar de alta»" : "«Guardar cambios»"}.
        </Text>
      )}
    </Stack>
  );
}

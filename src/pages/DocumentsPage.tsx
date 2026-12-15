import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActionIcon,
  Alert,
  Autocomplete,
  Badge,
  Button,
  Card,
  Group,
  Loader,
  Menu,
  Modal,
  Overlay,
  Select,
  SimpleGrid,
  Stack,
  Table,
  Text,
  TextInput,
  Textarea,
  Title,
} from "@mantine/core";
import { DateInput } from "@mantine/dates";
import { notifications } from "@mantine/notifications";
import { open } from "@tauri-apps/plugin-dialog";
import { openPath, revealItemInDir } from "@tauri-apps/plugin-opener";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { IconDots, IconExternalLink, IconFileDescription, IconFolderOpen, IconPaperclip, IconPencil, IconPlus, IconTrash, IconUpload } from "@tabler/icons-react";
import dayjs from "dayjs";

import { api, errorMessage, type Document, type DocumentInput, type DocumentOwner } from "../api";
import type { NavIntent } from "../App";
import { fmtDate } from "../lib/format";
import { deleteWithUndo } from "../lib/undo";

const TYPES: Record<DocumentOwner, string[]> = {
  vehiculo: [
    "Permiso de circulación",
    "Ficha técnica",
    "Contrato de renting",
    "Contrato de leasing",
    "Póliza de seguro",
    "Tarjeta de transporte",
    "Informe de ITV",
    "Certificado del tacógrafo",
    "Factura de compra",
    "Contrato de financiación",
    "Parte de accidente",
    "Garantía",
    "Otro",
  ],
  trabajador: [
    "DNI / NIE",
    "Carnet de conducir",
    "CAP",
    "Tarjeta de tacógrafo",
    "Contrato de trabajo",
    "Nómina",
    "Reconocimiento médico",
    "Formación (PRL, cursos…)",
    "Entrega de EPIs y uniforme",
    "Baja / parte médico",
    "Finiquito",
    "Otro",
  ],
  empresa: [
    "Contrato con cliente",
    "Autorización de transporte",
    "Escrituras",
    "CIF / NIF",
    "Póliza de seguro",
    "Seguro de mercancías",
    "Prevención de riesgos laborales",
    "Certificado de Hacienda",
    "Certificado de la Seguridad Social",
    "Contrato de alquiler (nave, local)",
    "Licencias y permisos",
    "Otro",
  ],
};

type Option = { value: string; label: string; group: string };

/** "vehiculo:3" / "trabajador:7" / "empresa" */
const ownerKey = (t: DocumentOwner, id: number | null) => (t === "empresa" ? "empresa" : `${t}:${id}`);
const parseOwner = (key: string): { ownerType: DocumentOwner; ownerId: number | null } => {
  if (key === "empresa") return { ownerType: "empresa", ownerId: null };
  const [t, id] = key.split(":");
  return { ownerType: t as DocumentOwner, ownerId: Number(id) };
};

function DocumentForm({
  doc,
  initialOwner,
  initialFile,
  owners,
  onSaved,
  onCancel,
}: {
  doc: Document | null;
  initialOwner: string | null;
  initialFile: string | null;
  owners: Option[];
  onSaved: () => void;
  onCancel: () => void;
}) {
  const [owner, setOwner] = useState<string | null>(doc ? ownerKey(doc.ownerType, doc.ownerId) : initialOwner);
  const [docType, setDocType] = useState(doc?.docType ?? "");
  const [title, setTitle] = useState(doc && doc.title !== doc.docType ? doc.title : "");
  const [expires, setExpires] = useState<string | null>(doc?.expiresOn ?? null);
  const [notes, setNotes] = useState(doc?.notes ?? "");
  const [file, setFile] = useState<string | null>(initialFile);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ownerType = owner ? parseOwner(owner).ownerType : "empresa";

  async function pick() {
    const path = await open({ title: "Elegir el documento", multiple: false, directory: false });
    if (path) setFile(path);
  }

  async function save() {
    if (!owner) return setError("Elige de quién es el documento");
    if (!doc && !file) return setError("Elige el archivo");
    setSaving(true);
    setError(null);
    const input: DocumentInput = { ...parseOwner(owner), docType, title, expiresOn: expires, notes: notes || null };
    try {
      if (doc) await api.updateDocument(doc.id, input);
      else await api.createDocument(input, file!);
      onSaved();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Stack>
      {!doc && (
        <Group gap="sm" wrap="nowrap" data-tour="documentos-form-archivo">
          <Button variant="default" leftSection={<IconPaperclip size={16} />} onClick={pick}>
            {file ? "Cambiar archivo…" : "Elegir archivo…"}
          </Button>
          <Text size="sm" c={file ? undefined : "dimmed"} truncate>
            {file ? file.split(/[\\/]/).pop() : "PDF, foto, Word, Excel… cualquier archivo"}
          </Text>
        </Group>
      )}
      <Select
        label="¿De quién es?"
        data={groupOptions(owners)}
        value={owner}
        onChange={setOwner}
        searchable
        required
        wrapperProps={{ "data-tour": "documentos-form-de-quien" }}
      />
      <SimpleGrid cols={2} data-tour="documentos-form-tipo">
        <Autocomplete label="Tipo de documento" data={TYPES[ownerType]} value={docType} onChange={setDocType} required />
        <TextInput label="Título (opcional)" placeholder="Póliza Mapfre 2026" value={title} onChange={(e) => setTitle(e.currentTarget.value)} />
      </SimpleGrid>
      <DateInput
        label="Caduca el"
        description="Si tiene fecha de caducidad, se avisará en Inicio 30 días antes"
        valueFormat="DD/MM/YYYY"
        value={expires}
        onChange={setExpires}
        clearable
        wrapperProps={{ "data-tour": "documentos-form-caduca" }}
      />
      <Textarea label="Notas" autosize minRows={1} value={notes} onChange={(e) => setNotes(e.currentTarget.value)} />
      {error && <Alert color="red">{error}</Alert>}
      <Group justify="flex-end">
        <Button variant="default" onClick={onCancel} data-tour="formulario-cancelar">
          Cancelar
        </Button>
        <Button onClick={save} loading={saving}>
          Guardar
        </Button>
      </Group>
    </Stack>
  );
}

function groupOptions(owners: Option[]) {
  const groups = new Map<string, { value: string; label: string }[]>();
  owners.forEach((o) => groups.set(o.group, [...(groups.get(o.group) ?? []), { value: o.value, label: o.label }]));
  return [...groups.entries()].map(([group, items]) => ({ group, items }));
}

export default function DocumentsPage({ intent }: { intent?: NavIntent }) {
  const [docs, setDocs] = useState<Document[] | null>(null);
  const [owners, setOwners] = useState<Option[]>([]);
  const [filter, setFilter] = useState<string | null>(
    intent?.vehicleId != null ? `vehiculo:${intent.vehicleId}` : intent?.employeeId != null ? `trabajador:${intent.employeeId}` : null,
  );
  const [modal, setModal] = useState<{ doc: Document | null; file: string | null; key: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    api.listDocuments().then(setDocs).catch((e) => setError(errorMessage(e)));
  }, []);
  useEffect(load, [load]);

  useEffect(() => {
    Promise.all([api.listVehicles(true), api.listEmployees(true)])
      .then(([vs, es]) =>
        setOwners([
          { value: "empresa", label: "La empresa", group: "Empresa" },
          ...vs.map((v) => ({ value: `vehiculo:${v.id}`, label: v.active ? v.plate : `${v.plate} (retirado)`, group: "Vehículos" })),
          ...es.map((e) => ({ value: `trabajador:${e.id}`, label: e.active ? e.name : `${e.name} (archivado)`, group: "Trabajadores" })),
        ]),
      )
      .catch((e) => setError(errorMessage(e)));
  }, []);

  // Arrastrar un archivo a la ventana abre el formulario con ese archivo.
  useEffect(() => {
    const unlisten = getCurrentWebview().onDragDropEvent((event) => {
      const p = event.payload;
      if (p.type === "enter" || p.type === "over") setDragging(true);
      else if (p.type === "leave") setDragging(false);
      else if (p.type === "drop") {
        setDragging(false);
        if (p.paths.length > 0) setModal({ doc: null, file: p.paths[0], key: Date.now() });
      }
    });
    return () => {
      unlisten.then((f) => f());
    };
  }, []);

  const shown = useMemo(
    () => (docs ?? []).filter((d) => !filter || ownerKey(d.ownerType, d.ownerId) === filter),
    [docs, filter],
  );

  async function openDoc(d: Document) {
    try {
      await openPath(await api.documentPath(d.id));
    } catch (e) {
      notifications.show({ color: "red", title: "No se pudo abrir", message: errorMessage(e) });
    }
  }

  async function reveal(d: Document) {
    try {
      await revealItemInDir(await api.documentPath(d.id));
    } catch (e) {
      notifications.show({ color: "red", title: "No se pudo mostrar", message: errorMessage(e) });
    }
  }

  return (
    <Stack gap="lg" pos="relative">
      {dragging && (
        <Overlay color="#364fc7" backgroundOpacity={0.12} blur={1} radius="md" zIndex={150}>
          <Stack align="center" justify="center" h="100%">
            <IconUpload size={56} color="var(--mantine-color-indigo-7)" />
            <Text fw={700} size="xl" c="indigo.8">
              Suelta el archivo para añadirlo
            </Text>
          </Stack>
        </Overlay>
      )}
      <Group justify="space-between" align="flex-end" data-tour="documentos-cabecera">
        <div>
          <Title order={2}>Documentos</Title>
          <Text c="dimmed">Permisos, pólizas, contratos, DNI, carnets… guardados y a mano. También puedes arrastrar un archivo aquí.</Text>
        </div>
        <Button leftSection={<IconPlus size={18} />} onClick={() => setModal({ doc: null, file: null, key: Date.now() })} data-tour="documentos-nuevo">
          Añadir documento
        </Button>
      </Group>

      {error && <Alert color="red">{error}</Alert>}

      <Select
        placeholder="Todos los documentos"
        data={groupOptions(owners)}
        value={filter}
        onChange={setFilter}
        clearable
        searchable
        w={320}
        wrapperProps={{ "data-tour": "documentos-filtro" }}
      />

      <Card withBorder padding={0} data-tour="documentos-lista">
        {docs === null ? (
          <Group p="xl" justify="center">
            <Loader />
          </Group>
        ) : shown.length === 0 ? (
          <Stack align="center" p="xl" gap="xs">
            <IconFileDescription size={40} stroke={1.2} color="var(--mantine-color-dimmed)" />
            <Text c="dimmed">No hay documentos{filter ? " de este" : ""} todavía.</Text>
            <Button variant="light" onClick={() => setModal({ doc: null, file: null, key: Date.now() })}>
              Añadir el primero
            </Button>
          </Stack>
        ) : (
          <Table.ScrollContainer minWidth={800}>
            <Table verticalSpacing="sm" horizontalSpacing="md" highlightOnHover>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>De</Table.Th>
                  <Table.Th>Documento</Table.Th>
                  <Table.Th>Caduca</Table.Th>
                  <Table.Th>Añadido</Table.Th>
                  <Table.Th w={150} />
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {shown.map((d) => {
                  const days = d.expiresOn ? dayjs(d.expiresOn).diff(dayjs().startOf("day"), "day") : null;
                  return (
                    <Table.Tr key={d.id}>
                      <Table.Td>
                        <Text size="sm" fw={600} ff={d.ownerType === "vehiculo" ? "monospace" : undefined}>
                          {d.ownerName}
                        </Text>
                      </Table.Td>
                      <Table.Td>
                        <Text size="sm">{d.docType}</Text>
                        <Text size="xs" c="dimmed">
                          {d.title !== d.docType ? `${d.title} · ` : ""}
                          {d.originalName}
                        </Text>
                      </Table.Td>
                      <Table.Td>
                        {d.expiresOn ? (
                          <Badge variant="light" color={days! < 0 ? "red" : days! <= 30 ? "orange" : "gray"}>
                            {days! < 0 ? `Caducado ${fmtDate(d.expiresOn)}` : fmtDate(d.expiresOn)}
                          </Badge>
                        ) : (
                          <Text size="sm" c="dimmed">
                            —
                          </Text>
                        )}
                      </Table.Td>
                      <Table.Td>
                        <Text size="sm">{fmtDate(d.createdAt.slice(0, 10))}</Text>
                      </Table.Td>
                      <Table.Td>
                        <Group gap={4} justify="flex-end" wrap="nowrap">
                          <Button size="compact-sm" variant="light" leftSection={<IconExternalLink size={14} />} onClick={() => openDoc(d)}>
                            Abrir
                          </Button>
                          <Menu position="bottom-end" withinPortal>
                            <Menu.Target>
                              <ActionIcon variant="subtle" color="gray" aria-label="Acciones">
                                <IconDots size={18} />
                              </ActionIcon>
                            </Menu.Target>
                            <Menu.Dropdown>
                              <Menu.Item leftSection={<IconPencil size={16} />} onClick={() => setModal({ doc: d, file: null, key: Date.now() })}>
                                Editar datos
                              </Menu.Item>
                              <Menu.Item leftSection={<IconFolderOpen size={16} />} onClick={() => reveal(d)}>
                                Mostrar en la carpeta
                              </Menu.Item>
                              <Menu.Divider />
                              <Menu.Item
                                color="red"
                                leftSection={<IconTrash size={16} />}
                                onClick={() => deleteWithUndo(() => api.deleteDocument(d.id), "Documento", load)}
                              >
                                Borrar
                              </Menu.Item>
                            </Menu.Dropdown>
                          </Menu>
                        </Group>
                      </Table.Td>
                    </Table.Tr>
                  );
                })}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        )}
      </Card>

      <Modal
        opened={modal !== null}
        onClose={() => setModal(null)}
        closeOnClickOutside={false}
        title={<Text fw={600} size="lg">{modal?.doc ? "Editar documento" : "Añadir documento"}</Text>}
        size="lg"
      >
        {modal && (
          <DocumentForm
            key={modal.key}
            doc={modal.doc}
            initialOwner={filter}
            initialFile={modal.file}
            owners={owners}
            onCancel={() => setModal(null)}
            onSaved={() => {
              notifications.show({ color: "teal", message: "Documento guardado" });
              setModal(null);
              load();
            }}
          />
        )}
      </Modal>
    </Stack>
  );
}

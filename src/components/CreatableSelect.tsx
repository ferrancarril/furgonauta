import { useState, type ReactNode, type SyntheticEvent } from "react";
import {
  Group,
  Modal,
  MultiSelect,
  Select,
  Text,
  defaultOptionsFilter,
  type ComboboxData,
  type ComboboxItem,
  type ComboboxLikeRenderOptionInput,
  type MultiSelectProps,
  type OptionsFilter,
  type SelectProps,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { IconPlus } from "@tabler/icons-react";

import EmployeeForm from "./EmployeeForm";
import { ClientForm, IssuerForm } from "./InvoiceForms";
import VehicleForm from "./VehicleForm";

/** Lo que se puede dar de alta desde una lista, sin salir del formulario en el que se está. */
export type CreateKind = "vehiculo" | "trabajador" | "emisor" | "cliente";

const KINDS: Record<CreateKind, { add: string; title: string; size: string; done: string }> = {
  vehiculo: { add: "Añadir un vehículo nuevo…", title: "Nuevo vehículo", size: "xl", done: "Vehículo dado de alta" },
  trabajador: { add: "Añadir un trabajador nuevo…", title: "Nuevo trabajador", size: "xl", done: "Trabajador dado de alta" },
  emisor: { add: "Añadir quién factura…", title: "Quién factura", size: "xl", done: "Datos guardados" },
  cliente: { add: "Añadir un cliente nuevo…", title: "Nuevo cliente", size: "lg", done: "Cliente guardado" },
};

const ADD = "__añadir__:";
const isAdd = (value: string) => value.startsWith(ADD);

/** La opción de añadir sale siempre, también al escribir para buscar. */
const keepAdd: OptionsFilter = (input) => {
  const add = input.options.filter((o) => "value" in o && isAdd(o.value));
  const rest = input.options.filter((o) => !("value" in o && isAdd(o.value)));
  return [...defaultOptionsFilter({ ...input, options: rest }), ...add];
};

function values(data: ComboboxData | undefined): Set<string> {
  const out = new Set<string>();
  for (const o of data ?? []) {
    if (typeof o === "string") out.add(o);
    else if ("items" in o) o.items.forEach((i) => out.add(typeof i === "string" ? i : i.value));
    else out.add(o.value);
  }
  return out;
}

interface CreateProps {
  /** Qué se puede añadir desde esta lista (en Documentos, vehículos y trabajadores). */
  create: CreateKind | CreateKind[];
  /** Valor de la opción para lo recién creado; por defecto, su id. */
  toValue?: (kind: CreateKind, id: number) => string;
  /** Tras crearlo, para que la pantalla recargue sus listas. */
  onCreated?: (kind: CreateKind, id: number) => void;
}

/** Lo común a la lista simple y la múltiple: las opciones de añadir y la ventana con el formulario. */
function useCreate({ create, toValue = (_k, id) => String(id), onCreated }: CreateProps, data: ComboboxData | undefined) {
  const kinds = Array.isArray(create) ? create : [create];
  const [opened, setOpened] = useState<CreateKind | null>(null);
  // Lo creado aquí se muestra en la lista aunque la pantalla todavía no la haya recargado.
  const [created, setCreated] = useState<ComboboxItem[]>([]);
  const [pick, setPick] = useState<(value: string) => void>(() => () => {});

  const present = values(data);
  const options: ComboboxData = [
    ...(data ?? []),
    ...created.filter((c) => !present.has(c.value)),
    ...kinds.map((k) => ({ value: ADD + k, label: KINDS[k].add })),
  ];

  const renderOption = (fallback?: (input: ComboboxLikeRenderOptionInput<ComboboxItem>) => ReactNode) =>
    function render(input: ComboboxLikeRenderOptionInput<ComboboxItem>) {
      if (isAdd(input.option.value))
        return (
          <Group gap={6} wrap="nowrap">
            <IconPlus size={16} color="var(--mantine-color-blue-6)" />
            <Text size="sm" c="blue.7" fw={600}>
              {input.option.label}
            </Text>
          </Group>
        );
      return fallback ? fallback(input) : input.option.label;
    };

  /** Abre el formulario; al guardar, `then` recibe el valor de lo creado. */
  const start = (value: string, then: (value: string) => void) => {
    setPick(() => then);
    setOpened(value.slice(ADD.length) as CreateKind);
  };

  const saved = (kind: CreateKind, id: number, label: string) => {
    const value = toValue(kind, id);
    setCreated((c) => [...c, { value, label }]);
    setOpened(null);
    notifications.show({ color: "teal", message: KINDS[kind].done });
    onCreated?.(kind, id);
    pick(value);
  };

  // Los eventos de un portal suben por el árbol de React: sin esto, guardar aquí enviaría también
  // el formulario de debajo, y un clic podría abrir la fila sobre la que está.
  const stop = (e: SyntheticEvent) => e.stopPropagation();
  const close = () => setOpened(null);
  const modal = (
    <Modal
      opened={opened !== null}
      onClose={close}
      size={opened ? KINDS[opened].size : "md"}
      title={
        <Text fw={600} size="lg">
          {opened ? KINDS[opened].title : ""}
        </Text>
      }
    >
      <div onSubmit={stop} onClick={stop} onKeyDown={stop}>
        {opened === "vehiculo" && <VehicleForm vehicle={null} onCancel={close} onSaved={(v) => saved("vehiculo", v.id, v.plate)} />}
        {opened === "trabajador" && (
          <EmployeeForm employee={null} onCancel={close} onSaved={(e) => saved("trabajador", e.id, e.name)} />
        )}
        {opened === "emisor" && <IssuerForm issuer={null} onCancel={close} onSaved={(i) => saved("emisor", i.id, i.name)} />}
        {opened === "cliente" && <ClientForm client={null} onCancel={close} onSaved={(c) => saved("cliente", c.id, c.name)} />}
      </div>
    </Modal>
  );

  return { options, renderOption, start, modal };
}

/**
 * Lista para elegir un vehículo, un trabajador, quién factura o un cliente, con una opción al
 * final para darlo de alta allí mismo. Al guardarlo queda elegido y se sigue con el formulario.
 */
export function CreatableSelect({ create, toValue, onCreated, data, onChange, renderOption, ...props }: SelectProps & CreateProps) {
  const c = useCreate({ create, toValue, onCreated }, data);
  // Al elegir «Añadir…» la lista se vuelve a montar para que no se quede ese texto escrito.
  const [key, setKey] = useState(0);
  return (
    <>
      <Select
        key={key}
        {...props}
        data={c.options}
        filter={keepAdd}
        renderOption={c.renderOption(renderOption)}
        onChange={(value, option) => {
          if (value && isAdd(value)) {
            setKey((k) => k + 1);
            c.start(value, (v) => onChange?.(v, { value: v, label: "" }));
          } else onChange?.(value, option);
        }}
      />
      {c.modal}
    </>
  );
}

/** Igual que `CreatableSelect`, para elegir varios (por ejemplo, las personas de un trabajo). */
export function CreatableMultiSelect({
  create,
  toValue,
  onCreated,
  data,
  onChange,
  renderOption,
  value,
  ...props
}: MultiSelectProps & CreateProps) {
  const c = useCreate({ create, toValue, onCreated }, data);
  const current = value ?? [];
  return (
    <>
      <MultiSelect
        {...props}
        value={current}
        data={c.options}
        filter={keepAdd}
        renderOption={c.renderOption(renderOption)}
        onChange={(next) => {
          const add = next.find(isAdd);
          if (add) c.start(add, (v) => onChange?.([...current, v]));
          else onChange?.(next);
        }}
      />
      {c.modal}
    </>
  );
}

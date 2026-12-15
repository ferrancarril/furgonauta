import { IconFileEuro } from "@tabler/icons-react";

import type { TourChapter } from "../types";

export const chapter: TourChapter = {
  id: "facturas",
  title: "Facturas",
  summary: "Hacer las facturas a los clientes y guardarlas en PDF.",
  icon: IconFileEuro,
  page: "facturas",
  steps: [
    {
      id: "para-que",
      since: "0.3.0",
      target: "facturas-cabecera",
      title: "Tus facturas, en PDF",
      body:
        "Aquí haces las facturas a tus clientes. La aplicación pone el número, hace las cuentas del IVA y de la retención, y te da el PDF para enviarlo o imprimirlo.\n\nPrimero se apunta **quién factura** y **a quién**; después, cada mes, la factura sale casi sola.",
    },
    {
      id: "emisores",
      since: "0.3.0",
      target: "facturas-tab-emisores",
      advanceOn: "click",
      title: "Quién factura",
      body: "Puedes facturar como autónomo, con tu sociedad o con otra empresa. Cada uno se apunta aquí. Pulsa en la pestaña **Quién factura**.",
    },
    {
      id: "emisores-lista",
      since: "0.3.0",
      click: "facturas-tab-emisores",
      target: "facturas-emisores",
      title: "Cada uno con sus datos",
      body:
        "Cada tarjeta es uno que factura: su nombre, su NIF, su numeración y los impuestos que pone siempre. El color es el de la franja de sus facturas, para distinguirlas de un vistazo.\n\nPulsa una tarjeta para cambiar sus datos. Si uno deja de facturar, **Archivar** lo quita de las listas sin borrar sus facturas.",
    },
    {
      id: "emisor-nuevo",
      since: "0.3.0",
      click: "facturas-tab-emisores",
      target: "facturas-nuevo-emisor",
      advanceOn: "click",
      title: "Añadir quién factura",
      body: "Vamos a ver la ficha por dentro, sin guardar nada. Pulsa **Añadir**.",
    },
    {
      id: "emisor-numeracion",
      since: "0.3.0",
      modal: true,
      target: "emisor-numeracion",
      title: "La numeración",
      body:
        "Las facturas van numeradas seguidas, sin saltos. Si ya hacías facturas en Word, pon como **siguiente número** el que te tocaba: si la última fue la 8, pon 9.\n\nLas rectificativas (las que corrigen una factura) llevan su propia serie, por ejemplo R1, R2…",
    },
    {
      id: "emisor-impuestos",
      since: "0.3.0",
      modal: true,
      target: "factura-impuestos",
      title: "IVA y retención",
      body:
        "El IVA normal es el 21 %. La **retención de IRPF** depende de cómo tributa cada uno: una sociedad no retiene; un autónomo en módulos suele retener el 1 %.\n\n**Pregúntalo a tu gestoría** y ponlo aquí una vez: luego sale solo en cada factura (y se puede cambiar en una concreta).",
    },
    {
      id: "emisor-cancelar",
      since: "0.3.0",
      modal: true,
      target: "formulario-cancelar",
      advanceOn: "click",
      title: "Sin guardar",
      body: "Esto era solo para verlo. Pulsa **Cancelar** para cerrar sin guardar nada.",
    },
    {
      id: "clientes",
      since: "0.3.0",
      click: "facturas-tab-clientes",
      target: "facturas-clientes",
      title: "Los clientes",
      body:
        "A quién facturas. Para emitirle una factura hace falta su **NIF o CIF** y su **dirección**; si falta algo, sale en naranja.",
    },
    {
      id: "plantillas",
      since: "0.3.0",
      click: "facturas-tab-plantillas",
      target: "facturas-plantillas",
      title: "Plantillas: la factura de cada mes",
      body:
        "Si cada mes haces la misma factura al mismo cliente, guárdala como plantilla: quién factura, a quién, el concepto y el precio.\n\nSi en el concepto escribes **{mes}**, se cambia solo por el mes de la factura: «Transportes de {mes}» sale como «Transportes de diciembre de 2026».",
    },
    {
      id: "tarjetas",
      since: "0.3.0",
      target: "facturas-tarjetas",
      title: "La factura del mes, con un clic",
      body:
        "Cada plantilla sale arriba como una tarjeta. Al pulsar **Hacer la factura** se prepara un borrador con la fecha del último día del mes y el concepto ya puesto. Solo tienes que revisar el importe.",
    },
    {
      id: "nueva",
      since: "0.3.0",
      click: "facturas-tab-facturas",
      target: "facturas-nueva",
      advanceOn: "click",
      title: "Una factura nueva",
      body: "También puedes hacer una factura desde cero. Pulsa **Nueva factura** para ver cómo es, sin guardar nada.",
    },
    {
      id: "lineas",
      since: "0.3.0",
      modal: true,
      target: "factura-lineas",
      title: "Los conceptos",
      body:
        "Cada línea es un concepto: qué se hizo, cuántos y a qué precio. El importe se calcula solo. Con **Añadir línea** pones más conceptos en la misma factura.",
    },
    {
      id: "totales",
      since: "0.3.0",
      modal: true,
      target: "factura-totales",
      title: "Las cuentas, hechas",
      body:
        "Aquí ves la base, el IVA, la retención (que se resta) y el **total** que te tienen que pagar. Cambia según escribes.",
    },
    {
      id: "borrador-o-emitir",
      since: "0.3.0",
      modal: true,
      target: "factura-botones",
      title: "Borrador o emitida",
      body:
        "**Guardar borrador** la deja sin número: la puedes cambiar o borrar cuando quieras.\n\n**Guardar y emitir** le pone su número. Una factura emitida **ya no se puede cambiar ni borrar** (así lo pide Hacienda): si tiene un error, se hace una rectificativa.",
    },
    {
      id: "factura-cancelar",
      since: "0.3.0",
      modal: true,
      target: "formulario-cancelar",
      advanceOn: "click",
      title: "Sin guardar",
      body: "Pulsa **Cancelar** para cerrar sin guardar.",
    },
    {
      id: "lista",
      since: "0.3.0",
      click: "facturas-tab-facturas",
      target: "facturas-lista",
      title: "Todas tus facturas",
      body:
        "Los borradores salen arriba. En cada factura, el **ojo** enseña el PDF y el **disquete** lo guarda donde quieras (por ejemplo, para mandarlo por correo).\n\nEn los **tres puntos** puedes marcarla como **cobrada** o hacer una **rectificativa** si había un error.",
    },
    {
      id: "resumen",
      since: "0.3.0",
      target: "facturas-resumen",
      title: "Lo facturado y lo que falta por cobrar",
      body:
        "Lo facturado en el año, sin IVA, y lo que **falta por cobrar**. Cuando te paguen una factura, márcala como cobrada y deja de contar aquí. Con el año de arriba ves los años anteriores.",
    },
  ],
};

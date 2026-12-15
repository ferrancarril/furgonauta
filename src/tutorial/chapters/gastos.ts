import { IconReceipt2 } from "@tabler/icons-react";

import type { TourChapter } from "../types";

export const chapter: TourChapter = {
  id: "gastos",
  title: "Gastos",
  summary: "Talleres, peajes, multas y todo lo que no es combustible ni nómina.",
  icon: IconReceipt2,
  page: "gastos",
  steps: [
    {
      id: "para-que",
      since: "0.2.0",
      target: "gastos-cabecera",
      title: "Todos los demás gastos",
      body:
        "Aquí apuntas lo que pagas y no es gasoil ni nómina: el taller, las ruedas, la ITV, los peajes, las multas, la gestoría, el teléfono, el alquiler de la nave…\n\nSe ve por meses: con las **flechas** de arriba cambias de mes.",
    },
    {
      id: "resumen",
      since: "0.2.0",
      target: "gastos-resumen",
      title: "El mes de un vistazo",
      body:
        "El total del mes y cuántos apuntes hay; la **mayor partida**, es decir, la categoría en la que más has gastado; los **gastos generales**, los que no son de ningún vehículo; y cuántos gastos están **sin factura**.\n\nPide siempre la factura: sin ella no se puede descontar el IVA.",
    },
    {
      id: "filtros",
      since: "0.2.0",
      target: "gastos-filtros",
      title: "Ver solo una parte",
      body:
        "Con estas dos listas ves solo una categoría (por ejemplo, solo **Multas**) o solo un vehículo. **Solo gastos generales** enseña los que no son de ningún vehículo.\n\nLas cifras de arriba cambian con lo que elijas aquí. Para volver a verlo todo, pulsa la **cruz** de la lista.",
    },
    {
      id: "nuevo",
      since: "0.2.0",
      target: "gastos-nuevo",
      advanceOn: "click",
      title: "Apuntar un gasto",
      body:
        "Vamos a ver la ficha de un gasto, sin guardar nada. Pulsa **Nuevo gasto**.\n\nDesde **Inicio**, el botón **Apuntar un gasto** abre esta misma ficha.",
    },
    {
      id: "gasto-basico",
      since: "0.2.0",
      modal: true,
      target: "gasto-basico",
      title: "Fecha, categoría e importe",
      body:
        "La fecha de la factura, de qué tipo es el gasto (**Reparación**, **Peajes**, **Multas**, **Gestoría**…) y el **importe total** con IVA. Puedes escribir parte del nombre de la categoría para encontrarla.\n\nEl seguro de cada vehículo ya se cuenta desde su ficha en **Vehículos**: no lo apuntes aquí, o se contaría dos veces.",
    },
    {
      id: "gasto-concepto",
      since: "0.2.0",
      modal: true,
      target: "gasto-concepto",
      title: "Qué fue",
      body: "Una frase corta para saber luego qué era: «cambio de aceite y filtros», «peaje de la autopista»…",
    },
    {
      id: "gasto-vehiculo",
      since: "0.2.0",
      modal: true,
      target: "gasto-vehiculo-trabajador",
      title: "De qué vehículo y quién",
      body:
        "Si el gasto es de un vehículo, elígelo: así sabes cuánto te cuesta cada uno en **Análisis**. Si es de la empresa en general (la gestoría, la luz…), déjalo vacío.\n\nEn una **multa**, la aplicación mira qué equipo llevaba ese vehículo ese día y te propone al conductor con un enlace **Poner a…**.",
    },
    {
      id: "gasto-proveedor",
      since: "0.2.0",
      modal: true,
      target: "gasto-proveedor",
      title: "Proveedor y factura",
      body:
        "A quién se lo pagaste (el taller, la gestoría…) y el **número de factura**. El proveedor te lo sugiere al escribir, con los que ya has apuntado este mes. Si pones el número, el gasto cuenta como «con factura».",
    },
    {
      id: "gasto-casillas",
      since: "0.2.0",
      modal: true,
      target: "gasto-casillas",
      title: "Tres casillas",
      body:
        "**Tiene factura**: márcala si te dieron factura y no solo un ticket.\n\n**Lo pagó un trabajador con el efectivo entregado**: se le descuenta de lo que tiene pendiente, igual que un ticket de gasoil. Va bien para peajes, parking o comidas.\n\n**Es una devolución o abono (resta)**: cuando te devuelven dinero; se resta del total y sale en verde.",
    },
    {
      id: "gasto-foto",
      since: "0.2.0",
      modal: true,
      target: "gasto-foto",
      title: "La factura, guardada",
      body:
        "Adjunta una **foto o PDF de la factura** y la tendrás siempre a mano en el ordenador. En la lista, el **clip** la abre.",
    },
    {
      id: "gasto-botones",
      since: "0.2.0",
      modal: true,
      target: "gasto-botones",
      title: "Guardar",
      body:
        "**Guardar** apunta el gasto y cierra. **Guardar y añadir otro** lo apunta y te deja otro en blanco con la misma fecha y categoría: va bien cuando tienes varias facturas seguidas.",
    },
    {
      id: "gasto-cancelar",
      since: "0.2.0",
      modal: true,
      target: "formulario-cancelar",
      advanceOn: "click",
      title: "Sin guardar",
      body: "Esto era solo para verlo. Pulsa **Cancelar** para cerrar sin guardar nada.",
    },
    {
      id: "lista",
      since: "0.2.0",
      target: "gastos-lista",
      title: "Los gastos del mes",
      body:
        "Aquí salen los gastos del mes. Los que no son de ningún vehículo pone **General**; los pagados por un trabajador, «Con el efectivo entregado»; y las devoluciones salen en verde.\n\nEn **Factura** ves el número, o **Sin factura** en gris. Pulsa una fila para corregirla; los **tres puntos** tienen la opción de borrar.",
    },
  ],
};

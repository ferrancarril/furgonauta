import { IconFileSpreadsheet } from "@tabler/icons-react";

import type { TourChapter } from "../types";

export const chapter: TourChapter = {
  id: "importar",
  title: "Importar y exportar",
  summary: "Sacar los datos a Excel, preparar lo de la gestoría y meter datos antiguos desde Excel.",
  icon: IconFileSpreadsheet,
  page: "importar",
  steps: [
    {
      id: "para-que",
      since: "0.2.0",
      target: "importar-cabecera",
      title: "Tus datos en Excel",
      body:
        "Esta pantalla sirve para tres cosas: **sacar** tus datos a un Excel, preparar el **paquete del mes** para la gestoría y **meter** en la aplicación datos que ya tenías en Excel.",
    },
    {
      id: "exportar",
      since: "0.2.0",
      target: "importar-exportar",
      title: "Sacar los datos a Excel",
      body:
        "En **¿Qué quieres sacar?** eliges el qué: gastos, tickets de combustible, kilometraje, nóminas, el análisis de costes o las fichas de vehículos y trabajadores. **Todo** lo pone en un solo Excel, con una hoja para cada cosa.\n\nSirve para mandárselo a alguien, para imprimirlo o para hacer tus propias cuentas.",
    },
    {
      id: "exportar-facturas",
      since: "0.3.0",
      target: "importar-exportar-que",
      title: "El libro de facturas para la gestoría",
      body:
        "En la lista tienes también **Facturas emitidas (libro para la gestoría)**: todas las facturas que has hecho en ese periodo, con su número, el cliente y su NIF, la base, el IVA, la retención, el total y si está cobrada. Los borradores no salen.\n\nEs lo que suele pedir la gestoría para el IVA de cada trimestre: elige **Elegir…** y pon las fechas del trimestre. También va dentro de **Todo**.",
    },
    {
      id: "exportar-periodo",
      since: "0.2.0",
      target: "importar-exportar-periodo",
      advanceOn: "click",
      title: "De qué fechas",
      body:
        "Elige las fechas: este mes, el pasado, este año, el año pasado o **Elegir…** para poner tú el principio y el final. Pruébalo: pulsa **Mes pasado**.\n\nLas fichas de vehículos y trabajadores no tienen fechas: si las eliges, esto desaparece.",
    },
    {
      id: "exportar-boton",
      since: "0.2.0",
      target: "importar-exportar-boton",
      title: "Guardar el Excel",
      body:
        "Al pulsar **Exportar a Excel…** te pregunta dónde guardarlo (el Escritorio, un pendrive…) y lo crea. Se abre con Excel o con cualquier programa de hojas de cálculo.",
    },
    {
      id: "gestoria",
      since: "0.2.0",
      target: "importar-gestoria",
      title: "El paquete para la gestoría",
      body:
        "Cada mes, en un solo archivo: un Excel con los gastos y los tickets del mes y las fotos de **todas las facturas**, con un nombre que dice la fecha, el proveedor y el importe. Lo mandas por correo a la gestoría y listo.\n\nSale el mes pasado; con las flechas eliges otro. Si algún gasto o ticket no tiene factura, te avisa y lo pone en una hoja aparte, **Sin factura**, para que la busques.",
    },
    {
      id: "importar",
      since: "0.2.0",
      target: "importar-importar",
      title: "Meter datos que ya tienes",
      body:
        "Si ya llevabas la flota, la plantilla o los gastos en Excel, no hace falta escribirlo todo otra vez: lo puedes meter de golpe.\n\nEmpieza por los **vehículos** y los **trabajadores**. Los kilómetros, los tickets y los gastos van después, porque tienen que encontrar su vehículo y su trabajador.",
    },
    {
      id: "importar-pasos",
      since: "0.2.0",
      target: "importar-pasos",
      title: "Paso a paso",
      body:
        "**1.** Elige qué vas a meter. **2.** Descarga la plantilla: un Excel con los títulos de cada columna, una fila de ejemplo y una hoja de instrucciones. Copia ahí tus datos. **3.** Elige ese Excel ya relleno.\n\nAntes de guardar nada, verás fila por fila cuáles entran y cuáles tienen algún problema, en rojo. Solo se guarda al pulsar **Importar**, y las filas con errores se saltan: puedes corregirlas en el Excel y volver a elegirlo.",
    },
  ],
};

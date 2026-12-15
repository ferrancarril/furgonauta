import { IconChartBar } from "@tabler/icons-react";

import type { TourChapter } from "../types";

export const chapter: TourChapter = {
  id: "analisis",
  title: "Análisis",
  summary: "Cuánto cuesta cada mes, cada vehículo y cada kilómetro.",
  icon: IconChartBar,
  page: "analisis",
  steps: [
    {
      id: "para-que",
      since: "0.2.0",
      target: "analisis-cabecera",
      title: "Lo que te cuesta la empresa",
      body:
        "Aquí ves cuánto te cuesta la empresa cada mes, cada vehículo y cada kilómetro. No tienes que apuntar nada en esta pantalla: las cuentas salen solas de lo que apuntas en **Kilometraje diario**, **Combustible**, **Gastos** y las **Nóminas** de los trabajadores.\n\nPor ahora solo cuenta lo que gastas, no lo que cobras.",
    },
    {
      id: "periodo",
      since: "0.2.0",
      target: "analisis-periodo",
      advanceOn: "click",
      title: "Elige el periodo",
      body:
        "Puedes ver los últimos 3, 6 o 12 meses, o lo que llevas de año. Pruébalo: pulsa **12 meses**.\n\nEl mes en el que estamos sale marcado como «en curso»: todavía faltan tickets y gastos por apuntar, así que no lo compares con los demás.",
    },
    {
      id: "totales",
      since: "0.2.0",
      target: "analisis-totales",
      title: "Las cuatro cifras",
      body:
        "Arriba salen el **coste total** del periodo, el **coste medio al mes** (sin contar el mes en curso, que está a medias), los **km recorridos** y el **coste por km**, con los litros y el dinero del combustible.\n\nSi todavía no has apuntado nada en ese periodo, en su lugar sale un aviso gris. Los gráficos aparecen en cuanto haya kilómetros, tickets o gastos.",
    },
    {
      id: "destacado",
      since: "0.2.0",
      target: "analisis-destacado",
      title: "Lo más destacado",
      body:
        "La aplicación te escribe aquí, con palabras, lo que más llama la atención: cuál es el gasto más grande, si un mes subió o bajó mucho, qué vehículo sale más caro por km o gasta más gasóleo que los demás, cómo ha ido el precio del gasóleo y quién acumula multas.\n\nSi un vehículo gasta mucho más que la media, puede merecer una revisión en el taller.",
    },
    {
      id: "mensual",
      since: "0.2.0",
      target: "analisis-mensual",
      title: "El coste de cada mes",
      body:
        "Cada barra es un mes, partida a partida: **personal**, **cuotas y seguros** de los vehículos, **combustible** y **otros gastos**. Pasa el ratón por encima para ver las cifras, o pulsa **Ver datos en tabla**.\n\nSi un mes no tiene la nómina apuntada, el personal se calcula con el coste habitual de la ficha de cada trabajador y lleva un asterisco (*). Si subes una cuota, solo cuenta desde ese día: los meses de antes no cambian.",
    },
    {
      id: "km",
      since: "0.2.0",
      target: "analisis-km",
      title: "Kilómetros y coste por km",
      body:
        "A la izquierda, los km que ha hecho toda la flota cada mes, sacados de las lecturas diarias del cuentakilómetros. A la derecha, el coste del mes dividido entre esos km.\n\nSi un mes no tiene lecturas, no hay coste por km ese mes: por eso conviene apuntar los km todos los días.",
    },
    {
      id: "vehiculos",
      since: "0.2.0",
      target: "analisis-vehiculos",
      title: "Cada vehículo",
      body:
        "Lo que ha costado cada vehículo en el periodo: cuotas y seguro, combustible y los gastos que le has asignado (reparaciones, neumáticos, ITV…).\n\nEn **Ver datos en tabla** tienes sus km, lo que cuesta cada km y lo que gasta a los 100 km. Así ves qué furgoneta te sale más cara.",
    },
    {
      id: "categorias",
      since: "0.2.0",
      target: "analisis-categorias",
      title: "Gastos por tipo",
      body:
        "En qué se va el resto del dinero: reparaciones, neumáticos, peajes, parking, multas, gestoría… Aquí no entran el combustible, las cuotas ni las nóminas, que ya tienen su sitio.",
    },
    {
      id: "gasoleo",
      since: "0.2.0",
      target: "analisis-gasoleo",
      title: "El precio del gasóleo",
      body: "Lo que has pagado de media por cada litro, mes a mes. Sale de los tickets en los que apuntaste los litros.",
    },
    {
      id: "personal",
      since: "0.2.0",
      target: "analisis-personal",
      title: "Cada trabajador",
      body:
        "Para cada trabajador: lo que ha costado en el periodo, los días de vacaciones y de baja, y sus multas.\n\nEl asterisco (*) quiere decir que algún mes se ha calculado con el coste habitual de su ficha porque faltaba la nómina.",
    },
  ],
};

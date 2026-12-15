import { IconLayoutDashboard } from "@tabler/icons-react";

import type { TourChapter } from "../types";

export const chapter: TourChapter = {
  id: "inicio",
  title: "Inicio",
  summary: "Los avisos del día, las cifras del mes y lo que falta por apuntar.",
  icon: IconLayoutDashboard,
  page: "inicio",
  steps: [
    {
      id: "para-que",
      since: "0.2.0",
      target: "inicio-cabecera",
      title: "Tu pantalla de cada mañana",
      body:
        "Esta es la primera pantalla que ves al abrir la aplicación. De un vistazo te dice qué hay que hacer hoy, qué está a punto de caducar y cómo va el mes.\n\nArriba tienes la fecha de hoy. Las cifras se calculan solas con lo que vas apuntando en las demás pantallas.",
    },
    {
      id: "bienvenida",
      since: "0.2.0",
      target: "inicio-bienvenida",
      title: "Los primeros pasos",
      body:
        "Cuando la aplicación está vacía, sale aquí un recuadro con tres pasos: dar de alta los **vehículos**, dar de alta a los **trabajadores** y apuntar los **km de hoy**. Cada paso se pone en verde cuando está hecho.\n\nEn cuanto hay vehículos y trabajadores, el recuadro se quita y en su sitio salen las cifras del mes.",
    },
    {
      id: "cifras",
      since: "0.2.0",
      target: "inicio-cifras",
      title: "Las cifras del mes",
      body:
        "Cada tarjeta es una cifra del mes en curso: cuántos vehículos tienen ya los **km de hoy** (y cuántos faltan), los km de toda la flota, lo gastado en **combustible** y en **otros gastos**.\n\nEl **coste fijo de vehículos** suma lo que pagas cada mes por las cuotas y los seguros de todos los vehículos, aunque no se muevan.",
    },
    {
      id: "efectivo",
      since: "0.2.0",
      target: "inicio-efectivo",
      title: "El dinero que tienen los trabajadores",
      body:
        "Es el dinero que has dado a los trabajadores para gasoil o gastos y que todavía no han justificado con tickets ni te han devuelto. Debajo pone cuántos lo tienen.\n\nEl detalle, persona a persona, está en **Combustible**, en la pestaña **Efectivo por trabajador**.",
    },
    {
      id: "plantilla",
      since: "0.2.0",
      target: "inicio-plantilla",
      title: "Quién falta hoy",
      body:
        "Cuántos trabajadores tienes hoy de todos los que hay en plantilla. Si alguien está de vacaciones, de baja o de permiso, debajo sale su nombre.",
    },
    {
      id: "atajos",
      since: "0.2.0",
      target: "inicio-atajos",
      title: "Atajos",
      body:
        "**Apuntar un gasto** te lleva a **Gastos** con la ficha de un gasto nuevo ya abierta, para apuntarlo en el momento.\n\n**Ver análisis** te enseña cuánto cuesta la empresa cada mes, cada vehículo y cada kilómetro.",
    },
    {
      id: "avisos",
      since: "0.2.0",
      target: "inicio-avisos",
      title: "Los avisos",
      body:
        "Aquí la aplicación te avisa con **30 días** de margen de lo que caduca: la ITV, el seguro, la revisión del tacógrafo, el fin del renting o de la financiación, y el carnet, el CAP, la tarjeta del tacógrafo o el contrato de cada trabajador. También los documentos guardados con fecha de caducidad.\n\nY también si falta alguien en un equipo en los próximos 7 días, si un vehículo va a hacer más km al año de los contratados, si faltan las nóminas del mes pasado o si toca hacer una copia en un USB.",
    },
    {
      id: "avisos-colores",
      since: "0.2.0",
      target: "inicio-avisos",
      title: "Rojo, amarillo y un clic",
      body:
        "En **rojo** y con la palabra **Urgente**: ya está caducado o caduca hoy. En **amarillo**: caduca pronto (**Próximo**) o ya ha empezado (**En curso**). Los rojos salen siempre arriba.\n\nPulsa un aviso y te lleva directamente a la ficha del vehículo o del trabajador para arreglarlo. Cuando lo arreglas, el aviso desaparece solo.",
    },
    {
      id: "km-vehiculo",
      since: "0.2.0",
      target: "inicio-km-vehiculo",
      title: "Km de cada vehículo",
      body:
        "Una barra por vehículo con los km que lleva este mes. Así ves enseguida cuál trabaja más y cuál está parado.\n\nSi un vehículo no tiene barra, puede que falten sus km por apuntar.",
    },
    {
      id: "apuntar-km",
      since: "0.2.0",
      target: "inicio-apuntar-km",
      advanceOn: "click",
      title: "Lo primero de cada día",
      body:
        "Lo más importante del día a día es apuntar los km de cada vehículo: con ellos se calcula el consumo y lo que cuesta cada km.\n\nPulsa **Apuntar km de hoy** (o **Apuntar km**, si aún estás empezando) para ir a esa pantalla.",
    },
  ],
};

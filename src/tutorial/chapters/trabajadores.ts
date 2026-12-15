import { IconUsers } from "@tabler/icons-react";

import type { TourChapter } from "../types";

export const chapter: TourChapter = {
  id: "trabajadores",
  title: "Trabajadores",
  summary: "La ficha de cada trabajador, sus carnets y las nóminas de cada mes.",
  icon: IconUsers,
  page: "trabajadores",
  steps: [
    {
      id: "para-que",
      since: "0.2.0",
      target: "trabajadores-cabecera",
      title: "Tu plantilla",
      body:
        "Aquí está la ficha de cada trabajador: su contrato, lo que cuesta al mes, sus vacaciones y sus carnets.\n\nCon estos datos la aplicación te avisa antes de que caduque un carnet o un contrato, y sabe lo que te cuesta la plantilla cada mes.",
    },
    {
      id: "pestanas",
      since: "0.2.0",
      target: "trabajadores-pestanas",
      title: "Dos pestañas",
      body:
        "En **Plantilla** tienes la lista de trabajadores y sus fichas. En **Nóminas** apuntas cada mes lo que te ha costado de verdad cada nómina.",
    },
    {
      id: "resumen",
      since: "0.2.0",
      click: "trabajadores-tab-plantilla",
      target: "trabajadores-resumen",
      title: "Cuántos son y lo que cuestan",
      body:
        "Aquí ves cuántos trabajadores tienes en activo y su **coste habitual** al mes: la suma de lo que pone en cada ficha.\n\nEs lo que cuesta un mes normal. Lo de verdad, con pagas extra y horas, lo apuntas en **Nóminas**.",
    },
    {
      id: "lista",
      since: "0.2.0",
      click: "trabajadores-tab-plantilla",
      target: "trabajadores-lista",
      title: "La lista de trabajadores",
      body:
        "Cada fila es un trabajador: su nombre, su puesto, sus permisos de conducir, su contrato y lo que cuesta al mes.\n\nEn **Hoy** ves dónde está hoy: la matrícula del vehículo en el que va, una marca si está de vacaciones o de baja, o **Sin equipo**. Pulsa una fila para abrir su ficha.",
    },
    {
      id: "lista-avisos",
      since: "0.2.0",
      click: "trabajadores-tab-plantilla",
      target: "trabajadores-lista",
      title: "Vacaciones, documentos y efectivo",
      body:
        "**Vacaciones** dice los días que le quedan este año. Sale en rojo si ya ha cogido de más.\n\n**Próximo documento** es lo que le caduca antes: el carnet, el CAP o la tarjeta del tacógrafo. En naranja si faltan 30 días o menos; en rojo si ya ha caducado.\n\n**Efectivo** es el dinero de la empresa que lleva encima: lo que le diste, menos lo que ha gastado o devuelto. Si pone **Se le deben**, ha puesto dinero de su bolsillo.",
    },
    {
      id: "archivar",
      since: "0.2.0",
      click: "trabajadores-tab-plantilla",
      target: "trabajadores-archivados",
      title: "Cuando alguien se va",
      body:
        "Si un trabajador deja la empresa, en los tres puntos de su fila pulsa **Ya no trabaja aquí (archivar)**. Te pide su último día.\n\nDesde ese día deja de salir en el día a día, su coste deja de contar y su equipo se cierra. No se borra nada: sus nóminas, ausencias y movimientos de dinero se guardan.\n\nPara verlo otra vez, enciende **Mostrar archivados**. Si vuelve, tienes **Volver a la plantilla**.",
    },
    {
      id: "nuevo",
      since: "0.2.0",
      click: "trabajadores-tab-plantilla",
      target: "trabajadores-nuevo",
      advanceOn: "click",
      title: "Dar de alta a alguien",
      body: "Vamos a ver la ficha por dentro, sin guardar nada. Pulsa **Añadir trabajador**.",
    },
    {
      id: "form-contrato",
      since: "0.2.0",
      modal: true,
      target: "trabajadores-form-contrato",
      title: "El contrato",
      body:
        "Elige su **Puesto** y el **Tipo de contrato**. Si es temporal, pon el **Fin de contrato**: te avisará en **Inicio** 30 días antes.\n\nSi te apuntas tú porque a veces conduces, elige el puesto **Otro** y deja el coste vacío.",
    },
    {
      id: "form-coste",
      since: "0.2.0",
      modal: true,
      target: "trabajadores-form-coste",
      title: "Lo que cuesta al mes",
      body:
        "Es el **coste empresa**: el sueldo bruto más la Seguridad Social. Te lo da la gestoría.\n\nSi un día le subes el sueldo, cámbialo aquí. Te preguntará desde qué día vale. Los meses de antes se quedan con el coste antiguo, así las cuentas pasadas no cambian.",
    },
    {
      id: "form-vacaciones",
      since: "0.2.0",
      modal: true,
      target: "trabajadores-form-vacaciones",
      title: "Vacaciones y asuntos propios",
      body:
        "Pon los días de vacaciones al año que diga su contrato o el convenio. Al lado eliges cómo se cuentan: **Días naturales** (todos los días) o **Días laborables** (sin sus días libres ni festivos). Si no lo tocas, se cuentan como en el resto de la empresa.\n\nEn **Asuntos propios al año** van los días de libre disposición, si el convenio los da.",
    },
    {
      id: "form-dias",
      since: "0.2.0",
      modal: true,
      target: "trabajadores-form-dias",
      title: "Los días que trabaja",
      body:
        "Marca los días que trabaja. Los demás son sus días libres.\n\nSi sus vacaciones se cuentan en laborables, un día libre no le gasta vacaciones.",
    },
    {
      id: "form-carnets",
      since: "0.2.0",
      modal: true,
      target: "trabajadores-form-carnets",
      title: "Carnets y tarjetas",
      body:
        "Apunta qué permisos tiene (B, C, C+E…) y cuándo le caduca el carnet.\n\nSi conduce camiones grandes, enciende debajo **Conduce camiones de más de 3.500 kg**. Entonces se piden también el **CAP** y la **tarjeta de tacógrafo**. Te avisa en **Inicio** 30 días antes de que caduque cualquiera de ellos.",
    },
    {
      id: "form-cancelar",
      since: "0.2.0",
      modal: true,
      target: "formulario-cancelar",
      advanceOn: "click",
      title: "Sin guardar",
      body: "Esto era solo para verlo. Pulsa **Cancelar** para cerrar sin guardar nada.",
    },
    {
      id: "nominas",
      since: "0.2.0",
      target: "trabajadores-tab-nominas",
      advanceOn: "click",
      title: "Las nóminas de cada mes",
      body: "Ahora vamos a la otra pestaña. Pulsa **Nóminas**.",
    },
    {
      id: "nominas-mes",
      since: "0.2.0",
      click: "trabajadores-tab-nominas",
      target: "trabajadores-nominas-cabecera",
      title: "Copia el resumen de la gestoría",
      body:
        "Cada mes la gestoría te manda el resumen de las nóminas. Copia aquí lo que le ha costado a la empresa cada trabajador, con pagas extra y horas.\n\nSe abre en el mes pasado; con las flechas cambias de mes. Si un mes no lo rellenas, las cuentas usan el coste habitual de la ficha. En **Inicio** te recuerda si falta el mes pasado.",
    },
    {
      id: "nominas-hoja",
      since: "0.2.0",
      click: "trabajadores-tab-nominas",
      target: "trabajadores-nominas-hoja",
      title: "La hoja del mes",
      body:
        "Sale cada trabajador en activo con su **Coste habitual**. En **Coste del mes** escribes lo que dice su nómina; si pone **Sin apuntar**, todavía no la tiene.\n\nAbajo tienes el **Total del mes**, que cambia según escribes.",
    },
    {
      id: "nominas-guardar",
      since: "0.2.0",
      click: "trabajadores-tab-nominas",
      target: "trabajadores-nominas-botones",
      title: "Rellenar y guardar",
      body:
        "**Rellenar huecos con el coste habitual** pone el coste de la ficha en las casillas vacías. Va bien si algunos cobran siempre lo mismo.\n\nAl terminar, pulsa **Guardar**: entre paréntesis ves cuántas has cambiado. Si cambias de mes sin guardar, te avisa antes.",
    },
  ],
};

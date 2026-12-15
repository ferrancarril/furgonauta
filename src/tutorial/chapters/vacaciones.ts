import { IconBeach } from "@tabler/icons-react";

import type { TourChapter } from "../types";

export const chapter: TourChapter = {
  id: "vacaciones",
  title: "Vacaciones y bajas",
  summary: "Vacaciones, permisos y bajas, los días que le quedan a cada uno y los festivos.",
  icon: IconBeach,
  page: "vacaciones",
  steps: [
    {
      id: "para-que",
      since: "0.2.0",
      target: "vacaciones-cabecera",
      title: "Quién falta y cuándo",
      body:
        "Aquí apuntas las vacaciones, los permisos y las bajas de tu gente. Así sabes quién falta cada día y cuántos días de vacaciones le quedan a cada uno.\n\nLo que apuntes aquí se ve también en **Equipos**, que marca quién falta hoy, y en **Inicio**, que te avisa si una ausencia deja un equipo incompleto.",
    },
    {
      id: "leyenda",
      since: "0.2.0",
      target: "vacaciones-leyenda",
      title: "Cada ausencia, con su letra",
      body:
        "Cada tipo de ausencia tiene su color y su letra: **V** vacaciones, **A** asuntos propios, **P** permiso retribuido, **B** baja médica, **N** nacimiento, **S** permiso sin sueldo y **O** otro.\n\nSi un día sale con el borde de rayas, ese día **no gasta** vacaciones: es festivo o es un día libre de esa persona.",
    },
    {
      id: "cuadrante",
      since: "0.2.0",
      target: "vacaciones-cuadrante",
      title: "El cuadrante del mes",
      body:
        "Una fila por trabajador y una columna por día. En gris, los días que esa persona no trabaja (según su ficha) y los festivos; los festivos llevan además el número en rojo, y si pasas el ratón ves su nombre. El día de hoy tiene la cabecera en azul claro.\n\nPulsa un día vacío para apuntar una ausencia a esa persona ese día. Pulsa una ausencia ya apuntada para cambiarla o borrarla.",
    },
    {
      id: "meses",
      since: "0.4.0",
      target: "vacaciones-mes",
      title: "Otros meses, también los que vienen",
      body:
        "Con las **flechas** vas al mes anterior o al siguiente, y pulsando en el mes eliges cualquiera, de este año o de los que vienen. Así ves con tiempo las vacaciones que ya están planificadas.\n\nCuando no estás en el mes de hoy sale el botón **Este mes**, que te devuelve de un toque.",
    },
    {
      id: "nueva",
      since: "0.2.0",
      target: "vacaciones-nueva",
      advanceOn: "click",
      title: "Apuntar una ausencia",
      body: "Vamos a ver el formulario por dentro, sin guardar nada. Pulsa **Nueva ausencia**.",
    },
    {
      id: "form-tipo",
      since: "0.2.0",
      modal: true,
      target: "vacaciones-form-tipo",
      title: "Quién y qué",
      body:
        "Elige el **trabajador** y el **tipo** de ausencia.\n\nSi no son vacaciones, sale un **Motivo** con los permisos que da la ley (boda, fallecimiento u hospitalización de un familiar, mudanza…). Debajo, en el recuadro gris, tienes lo que dice la ley; el convenio puede dar más. Si el permiso tiene días fijos, un botón como **Poner 2 días** te pone solo el último día.",
    },
    {
      id: "form-dias",
      since: "0.2.0",
      modal: true,
      target: "vacaciones-form-dias",
      title: "Los días",
      body:
        "Pulsa el primer día y luego el último. Debajo te dice cuántos días naturales y cuántos laborables son y, si son vacaciones, **cuántos días le gasta**. Si hay festivos por medio, también te los nombra.\n\nLas **bajas** se cuentan siempre en días naturales, fines de semana incluidos, que es como las cuenta la Seguridad Social.",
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
      id: "proximas",
      since: "0.4.0",
      target: "vacaciones-proximas",
      title: "Las próximas ausencias",
      body:
        "Debajo del cuadrante tienes, en una lista, las ausencias de ahora y todas las que vienen, sean del mes que sean, por orden de fecha. A la izquierda pone cuánto falta para cada una.\n\nPulsa una fila para cambiarla o borrarla. Con la **lupa** de la derecha, el cuadrante salta a ese mes para verla junto a las demás.",
    },
    {
      id: "saldo",
      since: "0.2.0",
      target: "vacaciones-saldo",
      title: "Los días que le quedan a cada uno",
      body:
        "Una tarjeta por trabajador con sus vacaciones del año. La barra azul oscura son los días ya disfrutados y la azul clara los que tiene apuntados para más adelante. A la derecha, los días que le **quedan**; si se ha pasado, sale en rojo.\n\nLos días al año de cada uno, y sus asuntos propios, se ponen en su ficha, en **Trabajadores**.",
    },
    {
      id: "calendario",
      since: "0.2.0",
      target: "vacaciones-boton-calendario",
      advanceOn: "click",
      title: "El calendario laboral",
      body: "Aquí se decide cómo se cuentan las vacaciones y qué días son festivos. Pulsa **Calendario laboral** para verlo.",
    },
    {
      id: "como-se-cuentan",
      since: "0.2.0",
      click: "vacaciones-boton-calendario",
      target: "vacaciones-cuenta",
      title: "Días naturales o laborables",
      body:
        "**Días naturales**: cuentan todos los días, también sábados, domingos y festivos (la ley da 30 al año). **Días laborables**: solo cuentan los días que esa persona trabaja; sus días libres y los festivos no gastan vacaciones. Mira cuál dice tu convenio.\n\nSi cambias la opción, aparece **Guardar el cambio**. Vale para todos, salvo quien tenga otra forma puesta en su ficha. Los días que trabaja cada uno se marcan en su ficha, en **Días que trabaja**.",
    },
    {
      id: "festivos",
      since: "0.2.0",
      click: "vacaciones-boton-calendario",
      target: "vacaciones-festivos",
      title: "Los festivos",
      body:
        "La lista de festivos del año; con las flechas cambias de año. El color dice de qué tipo es: **Nacional** en rojo, **Autonómico** en naranja, **Local** en morado y **De empresa** en gris.\n\nLos festivos salen marcados en el cuadrante y no gastan vacaciones a quien las cuenta en días laborables. La papelera roja de cada uno lo quita de la lista.",
    },
    {
      id: "proponer",
      since: "0.2.0",
      click: "vacaciones-boton-calendario",
      target: "vacaciones-proponer",
      advanceOn: "click",
      title: "Los festivos de cada año",
      body:
        "No hace falta escribirlos uno a uno: la aplicación te propone los que suelen tocar cada año en Sevilla y en Andalucía. Pulsa **Proponer los festivos de…** (lleva el año al final) para verlos, sin guardar nada.",
    },
    {
      id: "propuesta-lugar",
      since: "0.2.0",
      modal: true,
      target: "vacaciones-propuesta-lugar",
      title: "Dónde está la empresa",
      body:
        "Elige **Sevilla (capital)** u **Otro pueblo de Andalucía**. En Sevilla capital ya van los dos festivos locales (el miércoles de Feria y el Corpus). En otro pueblo, los dos locales los tienes que añadir tú.",
    },
    {
      id: "propuesta-aviso",
      since: "0.2.0",
      modal: true,
      target: "vacaciones-propuesta-aviso",
      title: "Compruébalos antes de guardar",
      body:
        "Son los festivos que **suelen** tocar, no los oficiales. Antes de guardar, compáralos con el calendario laboral que publica la Junta en el **BOJA**, con el **BOE** o con tu ayuntamiento. Si el aviso sale en verde, ya se han comparado con los publicados ese año.\n\nEn la lista, quita la marca a los que no toquen. Los que llevan una marca verde ya están en tu lista.",
    },
    {
      id: "propuesta-cancelar",
      since: "0.2.0",
      modal: true,
      target: "formulario-cancelar",
      advanceOn: "click",
      title: "Sin guardar",
      body: "Cuando los hayas revisado, el botón de al lado los añade. Ahora pulsa **Cancelar** para cerrar sin guardar nada.",
    },
    {
      id: "festivo-a-mano",
      since: "0.2.0",
      click: "vacaciones-boton-calendario",
      target: "vacaciones-festivo-nuevo",
      title: "Añadir un festivo a mano",
      body:
        "Para los que falten: la fiesta de tu pueblo o un día que cierras la empresa. Pon el **día**, el **nombre** y el **tipo**, y pulsa **Añadir**.",
    },
    {
      id: "cerrar-calendario",
      since: "0.2.0",
      click: "vacaciones-boton-calendario",
      target: "vacaciones-calendario-cerrar",
      advanceOn: "click",
      title: "Cerrar el calendario",
      body: "Pulsa la **X** para cerrar el calendario laboral y volver al cuadrante.",
    },
  ],
};

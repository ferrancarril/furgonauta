import { IconUsersGroup } from "@tabler/icons-react";

import type { TourChapter } from "../types";

export const chapter: TourChapter = {
  id: "equipos",
  title: "Equipos",
  summary: "Quién va en cada vehículo, las sustituciones de unos días y los trabajos especiales.",
  icon: IconUsersGroup,
  page: "equipos",
  steps: [
    {
      id: "para-que",
      since: "0.2.0",
      target: "equipos-cabecera",
      title: "Quién va en cada vehículo",
      body:
        "Aquí apuntas qué conductor y qué ayudante van en cada vehículo. Así sabes quién lo llevaba cualquier día, por ejemplo si llega una multa. Y **Inicio** te avisa si una ausencia deja un vehículo sin su gente.\n\nHay equipos de siempre, cambios de unos días y trabajos especiales. Te los enseño uno a uno.",
    },
    {
      id: "sin-equipo",
      since: "0.2.0",
      target: "equipos-sin-equipo",
      title: "Lo que hoy no tiene equipo",
      body:
        "Si hoy hay vehículos, conductores o ayudantes sin equipo, salen arriba en dos recuadros. Si no sale nada, es que todos tienen equipo.\n\nPulsa la matrícula de un vehículo sin equipo y se abre su equipo nuevo, con el vehículo ya puesto.",
    },
    {
      id: "faltas",
      since: "0.4.0",
      target: "equipos-faltas",
      title: "Ausencias sin cubrir",
      body:
        "Aquí salen las personas que estarán de vacaciones, de baja o de permiso y siguen puestas en un equipo sin nadie que las sustituya. Solo cuentan los días que les toca trabajar. Si falta el conductor, sale en rojo: ese vehículo no puede salir.\n\nArriba eliges hasta cuándo mirar: **2 semanas**, **2 meses**, **6 meses** o **1 año**. Debajo de cada una pone quién está libre esos días.\n\nCon **Poner sustitución** se abre la sustitución ya rellena: el vehículo, los días y el compañero que se queda. Solo tienes que elegir quién lo sustituye.\n\nSi el conductor y el ayudante faltan a la vez, por ejemplo porque se van juntos de vacaciones, no es una falta: el vehículo sale debajo como **parado**, y esos días no hace falta apuntar sus km. Si quieres que salga igualmente, pulsa **Que salga igualmente**.",
    },
    {
      id: "plan",
      since: "0.4.0",
      target: "equipos-plan",
      title: "Cómo sale cada vehículo",
      body:
        "Este cuadro es el resumen de todo: cada vehículo, cada día, y cómo sale después de las ausencias y las sustituciones.\n\n**Completo** en verde; **Sin ayudante** en amarillo; **Sin conductor** en rojo; **Parado** si no va nadie. Los días en que no sale ningún vehículo, como los domingos o los festivos, salen en gris; si no quieres verlos, apaga **Ver días sin salidas**. Debajo pone el motivo, por ejemplo «Pablo en 2215KZP»: si mueves a alguien para cubrir otro vehículo, aquí ves cómo se queda el suyo. La flecha quiere decir que ese día va con una sustitución.\n\nPasa el ratón por una casilla para ver quién va. Si pulsas una amarilla, roja o gris, se abre una sustitución para ese día. En la última fila salen los que están libres.",
    },
    {
      id: "lista",
      since: "0.2.0",
      target: "equipos-lista",
      title: "Los equipos de siempre",
      body:
        "Cada fila es un vehículo con su conductor, su ayudante y desde cuándo van juntos. La marca **Próximo** es un equipo que empieza más adelante.\n\nSi hoy alguien está de vacaciones o de baja, sale una marca naranja a su lado, y otra roja, **sin sustituto**, si nadie lo cubre. Si hoy está en un trabajo especial, sale el nombre de ese trabajo.\n\nPulsa una fila para cambiarla. En los tres puntos tienes **Terminar equipo** (te pide el último día que trabajaron juntos) y **Borrar (apuntado por error)**.",
    },
    {
      id: "anteriores",
      since: "0.2.0",
      target: "equipos-anteriores",
      title: "Los equipos de antes",
      body:
        "Normalmente solo ves lo que está en marcha o lo que viene. Enciende **Ver equipos anteriores** para ver también los equipos y los trabajos especiales que ya terminaron: salen en gris.\n\nNada se pierde al cambiar un equipo. Así sabes quién iba en cada vehículo hace meses.",
    },
    {
      id: "nuevo",
      since: "0.2.0",
      target: "equipos-nuevo",
      advanceOn: "click",
      title: "Un equipo nuevo",
      body: "Vamos a ver cómo se apunta un equipo, sin guardar nada. Pulsa **Nuevo equipo**.",
    },
    {
      id: "form-personas",
      since: "0.2.0",
      modal: true,
      target: "equipos-form-personas",
      title: "Conductor y ayudante",
      body:
        "Arriba eliges el vehículo y aquí quién va: el **Conductor** y, si lo lleva, el **Ayudante**.\n\nEn la lista, al lado de cada nombre, pone dónde está ese día, por ejemplo «ahora en» y una matrícula. Así ves a quién vas a mover.",
    },
    {
      id: "form-cierra",
      since: "0.2.0",
      modal: true,
      target: "equipos-form-aviso",
      title: "El equipo anterior se cierra solo",
      body:
        "Pon **Desde** qué día van juntos y deja **Hasta** vacío: el equipo sigue hasta que lo cambies.\n\nSi el vehículo o alguna de esas personas estaba en otro equipo, ese equipo se termina el día anterior. No tienes que cerrarlo tú, y el equipo de antes queda guardado.",
    },
    {
      id: "form-cancelar",
      since: "0.2.0",
      modal: true,
      target: "formulario-cancelar",
      advanceOn: "click",
      title: "Sin guardar",
      body: "Pulsa **Cancelar** para cerrar sin guardar nada.",
    },
    {
      id: "sustitucion",
      since: "0.3.0",
      target: "equipos-nueva-sustitucion",
      advanceOn: "click",
      title: "Un cambio de unos días",
      body:
        "Cuando alguien se va de vacaciones o está de baja, o pones un refuerzo unos días, no hace falta cambiar el equipo. Para eso está la sustitución. Pulsa **Nueva sustitución** para verla.",
    },
    {
      id: "sustitucion-explicacion",
      since: "0.3.0",
      modal: true,
      target: "equipos-sustitucion-explicacion",
      title: "Los equipos de siempre no cambian",
      body:
        "Una sustitución dice quién va en un vehículo solo unos días. Esos días, el vehículo y las personas que elijas salen de su equipo de siempre.\n\nAl terminar, todo vuelve a estar como antes, sin que hagas nada.",
    },
    {
      id: "sustitucion-fechas",
      since: "0.3.0",
      modal: true,
      target: "equipos-form-fechas",
      title: "Primer y último día",
      body:
        "Aquí los dos días son obligatorios: el **Primer día** y el **Último día** de la sustitución.\n\nNo deja poner a alguien que esos días está de vacaciones o de baja. En **Notas** puedes poner el motivo, por ejemplo «vacaciones de» y el nombre.",
    },
    {
      id: "sustitucion-cancelar",
      since: "0.3.0",
      modal: true,
      target: "formulario-cancelar",
      advanceOn: "click",
      title: "Sin guardar",
      body: "Pulsa **Cancelar** para cerrar sin guardar nada.",
    },
    {
      id: "sustituciones",
      since: "0.3.0",
      target: "equipos-sustituciones",
      title: "La lista de sustituciones",
      body:
        "Cuando hay sustituciones, salen en su propia lista, debajo de los equipos. Cada una lleva una marca: **Hoy** si está en marcha, **Próxima** si aún no ha empezado y **Terminada** si ya pasó.\n\nSi borras o cambias una, los equipos de siempre siguen igual.",
    },
    {
      id: "marcas-hoy",
      since: "0.3.0",
      target: "equipos-lista",
      title: "Lo que se ve en los equipos",
      body:
        "Si hoy una sustitución se lleva un vehículo, en la lista de equipos sale **Hoy sustituido** al lado de su matrícula. Cuando la sustitución termina, vuelve su equipo de siempre.\n\nSi hoy una persona va en otro vehículo, su nombre sale tachado con **Hoy en** y la matrícula de ese vehículo.",
    },
    {
      id: "trabajos",
      since: "0.2.0",
      target: "equipos-trabajos",
      title: "Trabajos especiales",
      body:
        "Para una entrega especial, una mudanza o una semana concreta: juntas a las personas y los vehículos que quieras, durante unos días. Los equipos habituales no se tocan.\n\nEn la lista, **En curso** es un trabajo que se está haciendo y **Próximo**, uno que viene. Pulsa uno para cambiarlo; en sus tres puntos también lo puedes borrar.",
    },
    {
      id: "trabajo-nuevo",
      since: "0.2.0",
      target: "equipos-nuevo-trabajo",
      advanceOn: "click",
      title: "Un trabajo especial nuevo",
      body: "Vamos a verlo por dentro, sin guardar nada. Pulsa **Nuevo trabajo especial**.",
    },
    {
      id: "trabajo-personas",
      since: "0.2.0",
      modal: true,
      target: "equipos-trabajo-personas",
      title: "Quién va",
      body:
        "Ponle un nombre y las fechas. Aquí eliges a todas las personas que van, conductores incluidos. Esos días no cuentan en su equipo de siempre.\n\nSi ya tienes equipos, encima sale **Añadir un equipo completo**: mete de una vez el vehículo con su conductor y su ayudante.",
    },
    {
      id: "trabajo-vehiculos",
      since: "0.2.0",
      modal: true,
      target: "equipos-trabajo-vehiculos",
      title: "Los vehículos",
      body:
        "Con **Añadir vehículo** pones los vehículos que van. No es obligatorio.\n\nVa bien decir quién conduce cada uno: así sabes quién lo llevaba si llega una multa.",
    },
    {
      id: "trabajo-cancelar",
      since: "0.2.0",
      modal: true,
      target: "formulario-cancelar",
      advanceOn: "click",
      title: "Sin guardar",
      body: "Esto era solo para verlo. Pulsa **Cancelar** para cerrar sin guardar nada.",
    },
  ],
};

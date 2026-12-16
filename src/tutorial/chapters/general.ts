import { IconTruck } from "@tabler/icons-react";

import type { TourChapter } from "../types";

export const chapter: TourChapter = {
  id: "general",
  title: "La aplicación",
  summary: "Cómo moverse, cómo deshacer un error y dónde está la ayuda.",
  icon: IconTruck,
  page: "inicio",
  steps: [
    {
      id: "bienvenida",
      since: "0.2.0",
      title: "Bienvenido a Furgonauta",
      body:
        "Te voy a enseñar la aplicación pantalla a pantalla. En cada paso ilumino una parte y te cuento para qué sirve.\n\nPulsa **Siguiente** para seguir y **Atrás** para volver. Puedes **Salir** cuando quieras: no se pierde nada.",
    },
    {
      id: "menu",
      since: "0.2.0",
      target: "app-menu",
      title: "El menú",
      body:
        "A la izquierda están todas las pantallas. Arriba, lo del día a día: los km, el combustible, los gastos y las facturas. Debajo, la flota y el personal, y al final los datos: Excel y copias de seguridad.\n\nPulsa un nombre para ir a esa pantalla.",
    },
    {
      id: "filas",
      since: "0.2.0",
      title: "Para ver o cambiar algo, púlsalo",
      body:
        "En todas las listas, al pulsar una fila se abre su ficha para verla o cambiarla. Los **tres puntos** del final de la fila tienen más opciones, como borrar.\n\nLas ventanas no se cierran al pulsar fuera, para que no pierdas lo escrito: ciérralas con **Cancelar** o con la cruz.",
    },
    {
      id: "anadir-en-listas",
      since: "0.4.0",
      title: "Dar de alta sin salir de la ficha",
      body:
        "Si en una ficha tienes que elegir un vehículo, un trabajador o un cliente y todavía no está dado de alta, no hace falta salir.\n\nAbre la lista: la última opción es **Añadir…** (en azul). Se abre su ficha encima; al guardarla, queda elegido y sigues con lo que estabas haciendo.",
    },
    {
      id: "deshacer",
      since: "0.2.0",
      title: "Si te equivocas, se puede deshacer",
      body:
        "Al borrar algo sale un aviso abajo con el botón **Deshacer**: púlsalo y vuelve como estaba.\n\nSi ya se fue el aviso, no pasa nada: lo borrado se guarda **90 días** en la papelera, en **Copias de seguridad**.",
    },
    {
      id: "atajo",
      since: "0.2.0",
      title: "Un atajo para ir rápido",
      body:
        "Cuando estés rellenando una ficha, **Ctrl + Intro** la guarda sin tener que buscar el botón.",
    },
    {
      id: "copia",
      since: "0.2.0",
      target: "app-copia",
      title: "La copia de seguridad",
      body:
        "Aquí ves cuándo hiciste la última copia en un USB. La aplicación ya hace una copia sola cada día en el ordenador, pero si el ordenador se rompe solo te salva la del USB.\n\nSi sale en naranja, toca hacer una. Púlsalo para ir a las copias.",
    },
    {
      id: "version",
      since: "0.2.0",
      target: "app-version",
      title: "Versiones nuevas",
      body:
        "Aquí está la versión de la aplicación. Cuando haya una nueva sale un botón verde para instalarla; tus datos no se tocan.\n\nDespués de actualizar te enseñaré solo lo nuevo, sin repetir todo esto.",
    },
    {
      id: "ayuda",
      since: "0.3.0",
      target: "app-ayuda",
      title: "Ayuda: repetir cuando quieras",
      body:
        "En **Ayuda** puedes repetir este recorrido entero o solo la parte de una pantalla, y ver las novedades de cada versión.",
    },
    {
      id: "como-funciona",
      since: "0.3.0",
      target: "app-como-funciona",
      title: "Ayuda de esta pantalla",
      body:
        "Y este botón, **Ayuda de esta pantalla**, te explica la pantalla en la que estás, en cualquier momento. Si te pierdes, púlsalo.",
    },
  ],
};

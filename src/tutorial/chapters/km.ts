import { IconGauge } from "@tabler/icons-react";

import type { TourChapter } from "../types";

export const chapter: TourChapter = {
  id: "km",
  title: "Kilometraje diario",
  summary: "Apuntar cada día lo que marca el cuentakilómetros de cada vehículo.",
  icon: IconGauge,
  page: "km",
  steps: [
    {
      id: "para-que",
      since: "0.2.0",
      target: "km-cabecera",
      title: "Los km de cada día",
      body:
        "Aquí apuntas lo que marca el cuentakilómetros de cada vehículo. Basta con una vez al día, por ejemplo por la mañana antes de salir.\n\nCon estos km la aplicación calcula cuántos hace cada vehículo, cuánto gasta de gasoil, cuánto cuesta cada km y si un renting va a pasarse de los km contratados.",
    },
    {
      id: "dia",
      since: "0.2.0",
      target: "km-dia",
      title: "El día que apuntas",
      body:
        "Siempre empieza en hoy. Si un día se te olvidó, cambia aquí la fecha y apúntalo después; no deja elegir días que todavía no han llegado.\n\nCon las flechas vas al día anterior o al siguiente. Para ver todas las lecturas de un vehículo, en **Vehículos** pulsa sus **tres puntos** y elige **Historial de km**.",
    },
    {
      id: "dia-anterior",
      since: "0.2.0",
      target: "km-dia-anterior",
      advanceOn: "click",
      title: "Prueba a ir a ayer",
      body: "Pulsa la **flecha de la izquierda** para ver el día anterior. No se cambia nada.",
    },
    {
      id: "volver-hoy",
      since: "0.2.0",
      target: "km-hoy",
      advanceOn: "click",
      title: "Volver a hoy",
      body: "Cuando no estás en el día de hoy sale el botón **Hoy**, que te devuelve a hoy de un toque. Púlsalo para volver.",
    },
    {
      id: "tabla",
      since: "0.2.0",
      target: "km-tabla",
      title: "Una fila por vehículo",
      body:
        "Cada fila es un vehículo en activo. En **Lectura anterior** ves los últimos km apuntados y de qué día son. Escribe en la casilla los km que marca hoy y en **Recorridos** sale solo cuántos ha hecho desde entonces.\n\nSi todavía no ves ninguna fila, es que faltan vehículos: se dan de alta en **Vehículos**.",
    },
    {
      id: "avisos",
      since: "0.2.0",
      target: "km-tabla",
      title: "Si algo no cuadra, te avisa",
      body:
        "Si escribes menos km que la lectura anterior, sale en **rojo** «Menor que la anterior» y no se guarda: casi siempre es un número mal tecleado.\n\nSi salen muchos km para un día (más de 800), aparece un **triángulo naranja**: no impide guardar, solo te pide que lo revises.",
    },
    {
      id: "reinicio",
      since: "0.2.0",
      target: "km-tabla",
      title: "Si se cambia el cuentakilómetros",
      body:
        "Si en el taller cambian el cuadro o el cuentakilómetros se pone a cero, ve a **Vehículos**, pulsa los **tres puntos** de ese vehículo y elige **Reiniciar cuentakilómetros**. Te pide el día y los km nuevos, y para confirmar hay que escribir la matrícula.\n\nLos km de antes no se pierden, y el salto no cuenta como km hechos. En esta pantalla ese vehículo saldrá con la etiqueta **Cuentakilómetros nuevo**.",
    },
    {
      id: "guardar",
      since: "0.2.0",
      target: "km-guardar",
      title: "Rápido con el teclado y guardar",
      body:
        "Al pulsar **Intro** pasas al vehículo siguiente; en el último, Intro guarda. Si dejas una casilla vacía, se borra la lectura de ese día.\n\nNada se guarda hasta que pulsas **Guardar lecturas**; el número entre paréntesis dice cuántos vehículos has cambiado. Si cambias de día o de pantalla sin guardar, la aplicación te pregunta antes.",
    },
  ],
};

// Cómo se describe el recorrido guiado. Cada apartado es una pantalla (o una parte de la app) con sus
// pasos; cada paso señala un elemento marcado en la pantalla con `data-tour="…"`.
import type { Icon } from "@tabler/icons-react";

import type { NavIntent, Page } from "../App";

export interface TourStep {
  /** Único dentro de su apartado y estable: no se cambia una vez publicado. */
  id: string;
  title: string;
  /** Texto del paso. Párrafos separados por una línea en blanco; **así** va en negrita. */
  body: string;
  /** Elemento a iluminar: el valor de su `data-tour`. Sin él, la tarjeta sale en el centro. */
  target?: string;
  /** Pantalla en la que se muestra, si no es la del apartado. */
  page?: Page;
  intent?: NavIntent;
  /** Antes de mostrar el paso se pulsa este elemento (`data-tour`), p. ej. una pestaña. */
  click?: string;
  /** El usuario tiene que pulsar el elemento iluminado para seguir (abrir un formulario, una pestaña…). */
  advanceOn?: "click";
  /** El elemento está dentro de una ventana que abrió el recorrido: al salir de estos pasos se cierra. */
  modal?: boolean;
  /**
   * Versión en la que se añadió lo que explica este paso (la que se va a publicar). A quien ya usaba
   * una versión anterior se le ofrecen solo los pasos más nuevos que la suya.
   */
  since: string;
}

export interface TourChapter {
  id: string;
  title: string;
  /** Una línea: para qué sirve la pantalla. */
  summary: string;
  icon: Icon;
  page: Page;
  steps: TourStep[];
}

/** Un paso listo para mostrar, con su apartado. */
export interface RunStep extends TourStep {
  chapter: TourChapter;
  /** Último paso de un apartado que va entero en esta tanda: al pasarlo, el apartado cuenta como visto. */
  lastOfChapter: boolean;
  /** No es novedad: abre o cierra el formulario de un paso nuevo que va dentro de él. */
  support?: boolean;
}

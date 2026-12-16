// Qué pasos son nuevos para quien ya usaba la aplicación.
import type { TutorialState } from "../api";
import type { RunStep, TourChapter, TourStep } from "./types";

/** Última versión publicada sin recorrido: quien ya tenía datos conoce lo que había hasta ella. */
export const BASELINE_VERSION = "0.2.0";

/** Compara «0.10.1» con «0.9.3» por números. */
export function compareVersions(a: string, b: string) {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

export const maxVersion = (...vs: string[]) => vs.reduce((m, v) => (compareVersions(v, m) > 0 ? v : m));

/** Los pasos de unos apartados en orden, marcando el último de cada uno. */
export function runOf(
  chapters: TourChapter[],
  keep: (s: TourStep, chapter: TourChapter) => boolean = () => true,
): RunStep[] {
  return chapters.flatMap((chapter) => {
    const steps = chapter.steps.filter((s) => keep(s, chapter));
    // Solo cuenta como visto si en esta tanda van todos sus pasos (las novedades no bastan).
    const whole = steps.length === chapter.steps.length;
    return steps.map((s, i) => ({ ...s, chapter, lastOfChapter: whole && i === steps.length - 1 }));
  });
}

/** Versión desde la que contar las novedades, o null si el recorrido es nuevo para él entero. */
export function knownVersion(state: TutorialState): string | null {
  return state.seenVersion ?? (state.hasData ? BASELINE_VERSION : null);
}

/**
 * Pasos añadidos después de `version`. Si uno nuevo va dentro de un formulario (`modal`), se añaden
 * también el paso que lo abre y el que lo cierra sin guardar, aunque sean de antes: sin ellos, el
 * paso nuevo no tendría dónde enseñarse.
 */
export function newsSince(chapters: TourChapter[], version: string): RunStep[] {
  const isNew = (s: TourStep) => compareVersions(s.since, version) > 0;
  const key = (chapterId: string, s: TourStep) => `${chapterId}/${s.id}`;
  const support = new Set<string>();
  for (const { id, steps } of chapters) {
    steps.forEach((s, i) => {
      if (!s.modal || !isNew(s)) return;
      let open = i;
      while (open > 0 && steps[open].modal) open--;
      let close = i;
      while (close + 1 < steps.length && steps[close + 1].modal) close++;
      for (const x of [steps[open], steps[close]]) if (!isNew(x)) support.add(key(id, x));
    });
  }
  return runOf(chapters, (s, c) => isNew(s) || support.has(key(c.id, s))).map((s) => (support.has(key(s.chapter.id, s)) ? { ...s, support: true } : s));
}

/** Versiones con novedades, de la más reciente a la más antigua. */
export function newsVersions(chapters: TourChapter[]) {
  const all = new Set(chapters.flatMap((c) => c.steps.map((s) => s.since)));
  return [...all].filter((v) => compareVersions(v, BASELINE_VERSION) > 0).sort((a, b) => compareVersions(b, a));
}

/** La versión más alta que aparece en el recorrido. */
export const latestStepVersion = (chapters: TourChapter[]) =>
  maxVersion(BASELINE_VERSION, ...chapters.flatMap((c) => c.steps.map((s) => s.since)));

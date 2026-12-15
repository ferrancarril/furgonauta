// Qué pasos son nuevos para quien ya usaba la aplicación.
import type { TutorialState } from "../api";
import type { RunStep, TourChapter } from "./types";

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
export function runOf(chapters: TourChapter[], keep: (s: TourChapter["steps"][number]) => boolean = () => true): RunStep[] {
  return chapters.flatMap((chapter) => {
    const steps = chapter.steps.filter(keep);
    // Solo cuenta como visto si en esta tanda van todos sus pasos (las novedades no bastan).
    const whole = steps.length === chapter.steps.length;
    return steps.map((s, i) => ({ ...s, chapter, lastOfChapter: whole && i === steps.length - 1 }));
  });
}

/** Versión desde la que contar las novedades, o null si el recorrido es nuevo para él entero. */
export function knownVersion(state: TutorialState): string | null {
  return state.seenVersion ?? (state.hasData ? BASELINE_VERSION : null);
}

/** Pasos añadidos después de `version`. */
export const newsSince = (chapters: TourChapter[], version: string) =>
  runOf(chapters, (s) => compareVersions(s.since, version) > 0);

/** Versiones con novedades, de la más reciente a la más antigua. */
export function newsVersions(chapters: TourChapter[]) {
  const all = new Set(chapters.flatMap((c) => c.steps.map((s) => s.since)));
  return [...all].filter((v) => compareVersions(v, BASELINE_VERSION) > 0).sort((a, b) => compareVersions(b, a));
}

/** La versión más alta que aparece en el recorrido. */
export const latestStepVersion = (chapters: TourChapter[]) =>
  maxVersion(BASELINE_VERSION, ...chapters.flatMap((c) => c.steps.map((s) => s.since)));

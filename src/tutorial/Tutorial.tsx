// El recorrido guiado: oscurece la pantalla, ilumina un elemento y explica qué es en una tarjeta.
// También ofrece el recorrido la primera vez y las novedades después de actualizar.
import { createContext, Fragment, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Badge, Button, Group, List, Modal, Paper, Stack, Text, ThemeIcon, Title } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { IconChevronLeft, IconChevronRight, IconHandClick, IconSparkles } from "@tabler/icons-react";

import type { NavIntent, Page } from "../App";
import { api, type TutorialState } from "../api";
import { CHAPTERS } from "./chapters";
import type { RunStep } from "./types";
import { knownVersion, latestStepVersion, maxVersion, newsSince, runOf } from "./versions";

// ---------------------------------------------------------------------------
// Estado compartido
// ---------------------------------------------------------------------------

interface TutorialApi {
  state: TutorialState | null;
  /** Todo el recorrido, desde el principio. */
  startAll: () => void;
  /** Un apartado. */
  startChapter: (id: string) => void;
  /** Los pasos añadidos después de una versión. */
  startNews: (since: string) => void;
  /** Los apartados que todavía no ha terminado, en orden. */
  startPending: () => void;
}

const Ctx = createContext<TutorialApi | null>(null);

export function useTutorial() {
  const api = useContext(Ctx);
  if (!api) throw new Error("useTutorial fuera de TutorialProvider");
  return api;
}

export const chapterForPage = (page: Page) => CHAPTERS.find((c) => c.page === page && c.id !== "general");

// ---------------------------------------------------------------------------
// Utilidades de pantalla
// ---------------------------------------------------------------------------

const find = (id: string): HTMLElement | null => {
  for (const el of document.querySelectorAll<HTMLElement>(`[data-tour="${id}"]`)) {
    const r = el.getBoundingClientRect();
    // Que se vea de verdad: una ventana cerrada puede dejar sus campos en la página, transparentes.
    const visible = el.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) ?? true;
    if (r.width > 0 && r.height > 0 && visible) return el;
  }
  return null;
};

/** Espera a que aparezca el elemento (la pantalla puede estar cargando), hasta `ms`. */
async function waitFor(id: string, ms = 4000): Promise<HTMLElement | null> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const el = find(id);
    if (el) return el;
    await new Promise((r) => setTimeout(r, 100));
  }
  return null;
}

/** Cierra las ventanas abiertas por el recorrido (sin guardar nada). */
function closeModals() {
  document.querySelectorAll<HTMLElement>(".mantine-Modal-close, .mantine-Drawer-close").forEach((b) => b.click());
}

/** Texto con párrafos (línea en blanco) y **negritas**. */
function Rich({ text }: { text: string }) {
  return (
    <Stack gap={8}>
      {text.split(/\n\s*\n/).map((p, i) => (
        <Text key={i} size="md" lh={1.5}>
          {p.split(/\*\*(.+?)\*\*/g).map((part, j) => (j % 2 ? <b key={j}>{part}</b> : <Fragment key={j}>{part}</Fragment>))}
        </Text>
      ))}
    </Stack>
  );
}

// ---------------------------------------------------------------------------
// La capa del recorrido
// ---------------------------------------------------------------------------

type Rect = { top: number; left: number; width: number; height: number };
const PAD = 6;
const CARD_W = 420;
const Z = 3000;

function sameRect(a: Rect | null, b: Rect | null) {
  if (!a || !b) return a === b;
  return Math.abs(a.top - b.top) < 0.5 && Math.abs(a.left - b.left) < 0.5 && Math.abs(a.width - b.width) < 0.5 && Math.abs(a.height - b.height) < 0.5;
}

function placeCard(r: Rect | null, h: number): { top: number; left: number } {
  const W = window.innerWidth;
  const H = window.innerHeight;
  const m = 16;
  const clampX = (x: number) => Math.min(Math.max(x, 12), W - CARD_W - 12);
  const clampY = (y: number) => Math.min(Math.max(y, 12), H - h - 12);
  if (!r) return { top: clampY((H - h) / 2), left: clampX((W - CARD_W) / 2) };
  if (r.top + r.height + m + h < H) return { top: r.top + r.height + m, left: clampX(r.left) };
  if (r.top - m - h > 0) return { top: r.top - m - h, left: clampX(r.left) };
  if (r.left + r.width + m + CARD_W < W) return { top: clampY(r.top), left: r.left + r.width + m };
  if (r.left - m - CARD_W > 0) return { top: clampY(r.top), left: r.left - m - CARD_W };
  return { top: H - h - 16, left: W - CARD_W - 16 };
}

function TourLayer({
  steps,
  index,
  target,
  ready,
  onNext,
  onBack,
  onExit,
}: {
  steps: RunStep[];
  index: number;
  target: HTMLElement | null;
  ready: boolean;
  /** `byClick`: el usuario pulsó lo iluminado (y no «Saltar»). */
  onNext: (byClick?: boolean) => void;
  onBack: () => void;
  onExit: () => void;
}) {
  const step = steps[index];
  const [rect, setRect] = useState<Rect | null>(null);
  const [cardH, setCardH] = useState(220);
  const cardRef = useRef<HTMLDivElement>(null);

  // Sigue al elemento aunque la pantalla se mueva o cambie de tamaño. Se mide antes de pintar, para que la
  // tarjeta no salga un instante en el centro.
  useLayoutEffect(() => {
    let frame = 0;
    let last: Rect | null = null;
    let first = true;
    const tick = () => {
      let next: Rect | null = null;
      if (target && target.isConnected) {
        const r = target.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) {
          // Solo la parte visible, por si el elemento es más grande que la ventana.
          const top = Math.max(r.top, 0) - PAD;
          const left = Math.max(r.left, 0) - PAD;
          const bottom = Math.min(r.bottom, window.innerHeight) + PAD;
          const right = Math.min(r.right, window.innerWidth) + PAD;
          next = { top, left, width: right - left, height: bottom - top };
        }
      }
      if (first || !sameRect(next, last)) {
        first = false;
        last = next;
        setRect(next);
      }
      const h = cardRef.current?.offsetHeight;
      if (h) setCardH((old) => (Math.abs(old - h) > 1 ? h : old));
      frame = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(frame);
  }, [target]);

  // Pasos que piden pulsar: se sigue cuando el usuario pulsa lo iluminado.
  // Un botón gris (p. ej. «Nueva factura» sin nadie que facture) no se puede pulsar: se sigue con «Siguiente».
  const disabled = target?.matches(":disabled, [data-disabled=\"true\"], [aria-disabled=\"true\"]") ?? false;
  const waitsClick = step.advanceOn === "click" && target != null && ready && !disabled;
  useEffect(() => {
    if (!waitsClick || !target) return;
    const onClick = (e: MouseEvent) => {
      if (e.target instanceof Node && target.contains(e.target)) setTimeout(() => onNext(true), 400);
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [waitsClick, target, onNext]);

  // Teclado: flechas para moverse y Esc para salir. Esc no llega a las ventanas de debajo.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && e.target.closest("input, textarea, [contenteditable=true]");
      if (e.key === "Escape") {
        e.stopPropagation();
        e.preventDefault();
        onExit();
      } else if (!typing && e.key === "ArrowRight" && !waitsClick) onNext();
      else if (!typing && e.key === "ArrowLeft" && index > 0) onBack();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onNext, onBack, onExit, index, waitsClick]);

  const inChapter = steps.filter((s) => s.chapter.id === step.chapter.id);
  const posInChapter = inChapter.indexOf(step) + 1;
  const chapters = [...new Set(steps.map((s) => s.chapter.id))];
  const chapterNo = chapters.indexOf(step.chapter.id) + 1;
  const last = index === steps.length - 1;
  const pos = placeCard(rect, cardH);
  const Icon = step.chapter.icon;

  // Bloquea el resto de la pantalla: cuatro franjas alrededor del hueco (o todo, sin elemento).
  const block = { position: "fixed", zIndex: Z, background: "transparent" } as const;
  const holes = rect
    ? [
        { top: 0, left: 0, width: "100vw", height: Math.max(rect.top, 0) },
        { top: rect.top + rect.height, left: 0, width: "100vw", height: `calc(100vh - ${rect.top + rect.height}px)` },
        { top: rect.top, left: 0, width: Math.max(rect.left, 0), height: rect.height },
        { top: rect.top, left: rect.left + rect.width, width: `calc(100vw - ${rect.left + rect.width}px)`, height: rect.height },
      ]
    : [{ top: 0, left: 0, width: "100vw", height: "100vh" }];

  return createPortal(
    <>
      {holes.map((h, i) => (
        <div key={i} style={{ ...block, ...h }} />
      ))}
      {rect ? (
        // Con «key» distintas: si React reutilizara el mismo div, la sombra se animaría desde cero y se vería un recuadro suelto.
        <div
          key="hueco"
          style={{
            position: "fixed",
            zIndex: Z,
            ...rect,
            borderRadius: 10,
            boxShadow: "0 0 0 9999px rgba(15, 23, 42, 0.58), 0 0 0 3px var(--mantine-color-yellow-4)",
            transition: "top 220ms ease, left 220ms ease, width 220ms ease, height 220ms ease",
            // El hueco solo deja pulsar cuando el paso lo pide.
            pointerEvents: waitsClick ? "none" : "auto",
          }}
        />
      ) : (
        <div key="todo" style={{ position: "fixed", inset: 0, zIndex: Z, background: "rgba(15, 23, 42, 0.58)" }} />
      )}
      <Paper
        ref={cardRef}
        shadow="xl"
        radius="lg"
        p="lg"
        withBorder
        role="dialog"
        aria-label={step.title}
        style={{ position: "fixed", zIndex: Z + 1, width: CARD_W, top: pos.top, left: pos.left, transition: "top 220ms ease, left 220ms ease" }}
      >
        <Stack gap="sm">
          <Group gap={8} wrap="nowrap">
            <ThemeIcon variant="light" radius="xl" size="md">
              <Icon size={16} />
            </ThemeIcon>
            <Text size="sm" c="dimmed" style={{ flex: 1 }}>
              {step.chapter.title}
              {chapters.length > 1 && ` · apartado ${chapterNo} de ${chapters.length}`}
            </Text>
            <Text size="sm" c="dimmed">
              {posInChapter}/{inChapter.length}
            </Text>
          </Group>
          <Title order={4}>{step.title}</Title>
          {!ready ? <Text c="dimmed">Un momento…</Text> : <Rich text={step.body} />}
          {waitsClick && ready && (
            <Group gap={8} wrap="nowrap" p="xs" bg="yellow.0" style={{ borderRadius: 8 }}>
              <IconHandClick size={22} color="var(--mantine-color-yellow-8)" />
              <Text size="sm" fw={600}>
                Pruébalo tú: pulsa en la parte iluminada.
              </Text>
            </Group>
          )}
          {step.advanceOn === "click" && disabled && ready && (
            <Text size="sm" c="dimmed" p="xs" bg="gray.0" style={{ borderRadius: 8 }}>
              Ahora este botón está en gris: se podrá pulsar cuando apuntes antes lo que pide esta pantalla. Pulsa
              <b> Siguiente</b>.
            </Text>
          )}
          <Group justify="space-between" mt={4}>
            <Button variant="subtle" color="gray" onClick={onExit}>
              Salir
            </Button>
            <Group gap="xs">
              <Button variant="default" leftSection={<IconChevronLeft size={16} />} disabled={index === 0} onClick={onBack}>
                Atrás
              </Button>
              {waitsClick ? (
                <Button variant="subtle" onClick={() => onNext()}>
                  Saltar
                </Button>
              ) : (
                <Button rightSection={last ? undefined : <IconChevronRight size={16} />} onClick={() => onNext()} disabled={!ready} data-autofocus>
                  {last ? "Terminar" : "Siguiente"}
                </Button>
              )}
            </Group>
          </Group>
        </Stack>
      </Paper>
    </>,
    document.body,
  );
}

// ---------------------------------------------------------------------------
// Proveedor: arranca recorridos, guarda lo visto y ofrece novedades
// ---------------------------------------------------------------------------

type Offer = { kind: "full" | "news"; news: RunStep[]; alsoFull: boolean };

export function TutorialProvider({
  page,
  go,
  version,
  children,
}: {
  page: Page;
  go: (p: Page, i?: NavIntent) => Promise<void>;
  /** Versión de la aplicación; sin ella todavía no se ofrece nada. */
  version: string | undefined;
  children: ReactNode;
}) {
  const [state, setState] = useState<TutorialState | null>(null);
  const [run, setRun] = useState<{ steps: RunStep[]; index: number } | null>(null);
  const [target, setTarget] = useState<HTMLElement | null>(null);
  const [ready, setReady] = useState(false);
  const [offer, setOffer] = useState<Offer | null>(null);
  const pageRef = useRef(page);
  pageRef.current = page;
  const prevStep = useRef<RunStep | null>(null);

  const reload = useCallback(() => api.tutorialState().then(setState).catch(() => undefined), []);

  // Al abrir la aplicación: ¿ofrecer el recorrido o las novedades?
  useEffect(() => {
    if (!version) return;
    api
      .tutorialState()
      .then((s) => {
        setState(s);
        const known = knownVersion(s);
        if (known == null) {
          setOffer({ kind: "full", news: [], alsoFull: false });
          return;
        }
        const news = newsSince(CHAPTERS, known);
        if (news.length > 0) setOffer({ kind: "news", news, alsoFull: s.seenVersion == null });
      })
      .catch(() => undefined);
  }, [version]);

  /** Lo que hay hasta ahora ya no se vuelve a ofrecer al abrir. */
  const markSeen = useCallback(() => {
    const v = maxVersion(version ?? "0.0.0", latestStepVersion(CHAPTERS));
    api.setTutorialSeen(v).then(reload).catch(() => undefined);
  }, [version, reload]);

  const start = useCallback((steps: RunStep[]) => {
    if (steps.length === 0) return;
    prevStep.current = null;
    setRun({ steps, index: 0 });
  }, []);

  const startAll = useCallback(() => start(runOf(CHAPTERS)), [start]);
  const startChapter = useCallback((id: string) => start(runOf(CHAPTERS.filter((c) => c.id === id))), [start]);
  const startNews = useCallback((since: string) => start(newsSince(CHAPTERS, since)), [start]);
  const startPending = useCallback(() => {
    const done = new Set(state?.done ?? []);
    start(runOf(CHAPTERS.filter((c) => !done.has(c.id))));
  }, [start, state]);

  // Prepara cada paso: cierra ventanas que sobren, cambia de pantalla, pulsa una pestaña y busca el elemento.
  const step = run ? run.steps[run.index] : null;
  useLayoutEffect(() => {
    if (!step) return;
    let cancelled = false;
    // El elemento anterior sigue iluminado hasta encontrar el nuevo: así la luz se desliza de uno a otro.
    setReady(false);
    (async () => {
      const prev = prevStep.current;
      prevStep.current = step;
      if (prev?.modal && !step.modal) {
        closeModals();
        await new Promise((r) => setTimeout(r, 250));
      }
      const wanted = step.page ?? step.chapter.page;
      if (wanted !== pageRef.current || step.intent) await go(wanted, step.intent);
      if (step.click) {
        const el = await waitFor(step.click);
        if (cancelled) return;
        el?.click();
        await new Promise((r) => setTimeout(r, 300));
      }
      const el = step.target ? await waitFor(step.target) : null;
      if (cancelled) return;
      if (el) {
        const r = el.getBoundingClientRect();
        if (r.top < 60 || r.bottom > window.innerHeight - 60) el.scrollIntoView({ block: "center", behavior: "smooth" });
        await new Promise((res) => setTimeout(res, r.top < 60 || r.bottom > window.innerHeight - 60 ? 350 : 0));
      }
      if (cancelled) return;
      setTarget(el);
      setReady(true);
    })();
    return () => {
      cancelled = true;
    };
    // Se prepara una vez por paso.
  }, [step]);

  const finishChapterIfLast = useCallback(
    (s: RunStep) => {
      if (s.lastOfChapter) api.markTutorialDone(s.chapter.id).then(reload).catch(() => undefined);
    },
    [reload],
  );

  const exit = useCallback(
    (finished: boolean) => {
      if (prevStep.current?.modal) closeModals();
      prevStep.current = null;
      setRun(null);
      notifications.show({
        color: finished ? "teal" : "blue",
        title: finished ? "¡Recorrido terminado!" : "Recorrido parado",
        message: finished
          ? "Puedes repetir cualquier parte cuando quieras desde «Ayuda», en el menú de la izquierda."
          : "Puedes seguir con lo que falta cuando quieras desde «Ayuda», en el menú de la izquierda.",
        autoClose: 7000,
      });
    },
    [],
  );

  const runRef = useRef(run);
  runRef.current = run;
  const next = useCallback((byClick = false) => {
    const r = runRef.current;
    if (!r) return;
    const s = r.steps[r.index];
    let to = r.index + 1;
    // Si se salta el paso que abría una ventana, sus pasos de dentro no tienen nada que enseñar.
    if (s.advanceOn === "click" && !byClick && !s.modal) {
      while (to < r.steps.length && r.steps[to].modal && r.steps[to].chapter.id === s.chapter.id) {
        finishChapterIfLast(r.steps[to]);
        to++;
      }
    }
    finishChapterIfLast(s);
    if (to >= r.steps.length) exit(true);
    else setRun({ ...r, index: to });
  }, [finishChapterIfLast, exit]);

  const back = useCallback(() => {
    const r = runRef.current;
    if (!r || r.index === 0) return;
    let to = r.index - 1;
    // Desde fuera de una ventana ya cerrada se vuelve al paso que la abre, no a sus pasos de dentro.
    if (!r.steps[r.index].modal) while (to > 0 && r.steps[to].modal) to--;
    setRun({ ...r, index: to });
  }, []);

  const answerOffer = (what: "full" | "news" | "later") => {
    const o = offer;
    setOffer(null);
    markSeen();
    if (what === "full") startAll();
    if (what === "news" && o) start(o.news);
    if (what === "later")
      notifications.show({
        color: "blue",
        message: "Cuando quieras, lo tienes en «Ayuda», en el menú de la izquierda.",
        autoClose: 6000,
      });
  };

  const newsChapters = offer ? [...new Map(offer.news.map((s) => [s.chapter.id, s.chapter])).values()] : [];

  return (
    <Ctx.Provider value={{ state, startAll, startChapter, startNews, startPending }}>
      {children}
      {run && step && (
        <TourLayer
          steps={run.steps}
          index={run.index}
          target={target}
          ready={ready}
          onNext={next}
          onBack={back}
          onExit={() => exit(false)}
        />
      )}
      <Modal
        opened={offer !== null && run === null}
        onClose={() => answerOffer("later")}
        size="lg"
        centered
        title={
          <Group gap="sm">
            <ThemeIcon variant="light" radius="xl" size="lg">
              <IconSparkles size={20} />
            </ThemeIcon>
            <Text fw={700} size="lg">
              {offer?.kind === "news" ? "Novedades de esta versión" : "¿Te enseño cómo funciona?"}
            </Text>
          </Group>
        }
      >
        {offer?.kind === "full" ? (
          <Stack>
            <Text>
              Un recorrido por todas las pantallas, paso a paso: te señalo cada botón y te digo para qué sirve. Algunas cosas
              las pruebas tú mismo, sin miedo: no se guarda nada.
            </Text>
            <Text c="dimmed" size="sm">
              Lo puedes parar cuando quieras y repetir cualquier parte desde «Ayuda», en el menú de la izquierda.
            </Text>
            <Group justify="flex-end">
              <Button variant="default" onClick={() => answerOffer("later")}>
                Ahora no
              </Button>
              <Button onClick={() => answerOffer("full")}>Empezar el recorrido</Button>
            </Group>
          </Stack>
        ) : (
          <Stack>
            <Text>La aplicación se ha actualizado. Esto es lo nuevo:</Text>
            <List spacing="xs">
              {newsChapters.map((c) => (
                <List.Item key={c.id}>
                  <Text fw={600} span>
                    {c.title}
                  </Text>
                  {c.steps.every((s) => offer?.news.some((n) => n.chapter.id === c.id && n.id === s.id)) ? (
                    <Badge ml="xs" size="sm" variant="light" color="teal">
                      Pantalla nueva
                    </Badge>
                  ) : (
                    <Text span c="dimmed" size="sm">
                      {" — "}
                      {offer?.news
                        .filter((n) => n.chapter.id === c.id && !n.support)
                        .map((n) => n.title)
                        .join(", ")}
                    </Text>
                  )}
                </List.Item>
              ))}
            </List>
            <Text c="dimmed" size="sm">
              Te lo enseño en unos pasos, solo lo nuevo. Lo tienes también en «Ayuda».
            </Text>
            <Group justify="flex-end">
              <Button variant="default" onClick={() => answerOffer("later")}>
                Ahora no
              </Button>
              {offer?.alsoFull && (
                <Button variant="light" onClick={() => answerOffer("full")}>
                  Ver el recorrido completo
                </Button>
              )}
              <Button onClick={() => answerOffer("news")}>Enséñame lo nuevo</Button>
            </Group>
          </Stack>
        )}
      </Modal>
    </Ctx.Provider>
  );
}

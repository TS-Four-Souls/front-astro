/**
 * The boxes of one card image (CUSTOM_CARDS_PLAN.md §5, step 5): the author draws, on the image of one language, one box
 * per text region and one number box per number in the abilities. The game highlights box i for region i, and writes a
 * changed number over its number box.
 *
 * Interface fixed for the card maker: the implementation may change, these exports may not.
 */
import { CUSTOM_CARD_LIMITS } from "@/shared/customCards";
import { cn } from "@/utils/cn";
import {
  Fragment,
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import { useLanguageContext } from "../contexts/language-context";
import {
  BIG_STEP,
  CORNERS,
  HANDLES,
  STEP,
  contains,
  defaultRect,
  hitTest,
  moveRect,
  nextUnplaced,
  nudgeRect,
  percent,
  pointFromClient,
  rectFromPoints,
  resizeRect,
  stackOrder,
  toBounds,
  toRect,
  type Handle,
  type Point,
  type Rect,
} from "./box-geometry";

/** A box on a card's image, as in the manifest: each side's distance from the same edge of the image, in fractions (0 to 1). */
export interface Bounds {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

/** What a box is for. */
export interface BoxSlot {
  /** Stable within a card and language: "region-0", "number-2". */
  key: string;
  kind: "region" | "number";
  /** Shown in the list: the region's text (an ability, a roll's result, an option), or the number in its sentence. */
  label: string;
  /** A number box's value, drawn in it as the game would show it. */
  value?: number;
}

export interface BoxEditorProps {
  /** The image of this language (an object URL). */
  imageUrl: string;
  orientation: "portrait" | "landscape";
  /** What must be placed, in order: the regions, then the numbers. */
  slots: readonly BoxSlot[];
  /** One per slot, in the same order; undefined: not placed yet. */
  boxes: readonly (Bounds | undefined)[];
  onChange: (boxes: (Bounds | undefined)[]) => void;
  /** The same card's boxes in another language, offered as a start ("Copy the boxes of English"), when given; `label` is the language's name. */
  copyFrom?: { label: string; boxes: readonly (Bounds | undefined)[] };
}

type Boxes = (Bounds | undefined)[];

/** Region colours, by region number. No amber: it marks the selected box. */
const REGION_COLORS = ["#f87171", "#4ade80", "#38bdf8", "#c084fc", "#f472b6", "#2dd4bf", "#818cf8", "#a3e635"];
const regionColor = (n: number) => REGION_COLORS[(n - 1) % REGION_COLORS.length]!;

/** 1: the whole card fits the width (and 80% of the screen's height). */
const ZOOMS = [1, 1.5, 2, 3] as const;
/** Pointer travel, in pixels, under which a press is a click. */
const DRAG_THRESHOLD = 4;
/** Under this size on screen (px), a side has no handle in its middle: the corners are enough. */
const EDGE_HANDLE_MIN = 40;
/** Undo steps kept. */
const HISTORY = 100;
/** Arrow presses on the same box within this time (ms) are undone at once. */
const NUDGE_MERGE_MS = 1000;

const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

const HANDLE_PLACE: Record<Handle, CSSProperties> = {
  nw: { left: "0%", top: "0%" },
  n: { left: "50%", top: "0%" },
  ne: { left: "100%", top: "0%" },
  e: { left: "100%", top: "50%" },
  se: { left: "100%", top: "100%" },
  s: { left: "50%", top: "100%" },
  sw: { left: "0%", top: "100%" },
  w: { left: "0%", top: "50%" },
};
const HANDLE_CURSOR: Record<Handle, string> = {
  nw: "cursor-nwse-resize",
  se: "cursor-nwse-resize",
  ne: "cursor-nesw-resize",
  sw: "cursor-nesw-resize",
  n: "cursor-ns-resize",
  s: "cursor-ns-resize",
  e: "cursor-ew-resize",
  w: "cursor-ew-resize",
};

interface GestureBase {
  pointerId: number;
  /** The slot it acts on: the one selected when it began. */
  index: number;
  start: Point;
  client: { x: number; y: number };
}
/** A press becomes a click, a draw (outside the selected box) or a move (on it); a press on a handle is a resize. */
type Gesture =
  | (GestureBase & { kind: "press"; onSelected: boolean; hit: number | undefined })
  | (GestureBase & { kind: "draw"; wasPlaced: boolean; rect: Rect })
  | (GestureBase & { kind: "move"; from: Rect; rect: Rect })
  | (GestureBase & { kind: "resize"; from: Rect; handle: Handle; rect: Rect });

/** Placed at a rectangle of the image. */
const placeAt = (r: Rect): CSSProperties => ({
  left: `${r.x0 * 100}%`,
  top: `${r.y0 * 100}%`,
  width: `${(r.x1 - r.x0) * 100}%`,
  height: `${(r.y1 - r.y0) * 100}%`,
});

const short = (text: string) => (text.length > 80 ? `${text.slice(0, 79)}…` : text);
/** Ends with a period, unless it already ends a sentence. */
const sentence = (text: string) => (/[.!?…]$/.test(text) ? text : `${text}.`);

/** A translated text with elements in it: each `{{name}}` of the text is `elements[name]`. */
function withElements<K extends string>(
  translate: (marks: Record<K, string>) => string,
  elements: Record<K, ReactNode>,
): ReactNode[] {
  const marks = Object.fromEntries(Object.keys(elements).map((name) => [name, `\u0001${name}\u0001`])) as Record<K, string>;
  return translate(marks)
    .split("\u0001")
    .map((part, i) => <Fragment key={i}>{i % 2 === 1 ? (elements[part as K] ?? part) : part}</Fragment>);
}

export function BoxEditor({ imageUrl, orientation, slots, boxes, onChange, copyFrom }: BoxEditorProps) {
  const { t } = useLanguageContext();
  const ids = useId();
  const helpId = `${ids}-help`;
  const stage = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const overlay = useRef<HTMLDivElement>(null);
  const image = useRef<HTMLImageElement>(null);
  const gesture = useRef<Gesture | null>(null);
  /** The box being drawn, moved or resized, shown before it is committed on release. */
  const [draft, setDraft] = useState<{ index: number; rect: Rect } | null>(null);
  const [zoom, setZoom] = useState<number>(1);
  const [showNumbers, setShowNumbers] = useState(true);
  const [said, setSaid] = useState("");
  /** The image's own width / height once loaded (0: unknown), or that it can't be shown. */
  const [loaded, setLoaded] = useState<{ url: string; ratio: number; broken?: boolean } | null>(null);
  const [stageSize, setStageSize] = useState({ width: 0, height: 0 });

  // The selection and the undo history belong to one image and one list of slots: they start again with others.
  const scope = `${imageUrl}\n${slots.map((s) => s.key).join(",")}`;
  const [selection, setSelection] = useState<{ url: string; key: string } | null>(null);
  const [history, setHistory] = useState<{ scope: string; past: Boxes[]; future: Boxes[] }>({
    scope,
    past: [],
    future: [],
  });
  const past = history.scope === scope ? history.past : [];
  const future = history.scope === scope ? history.future : [];
  /** The last arrow press, to undo a run of them at once. */
  const lastNudge = useRef<{ key: string; at: number } | null>(null);

  const current: Boxes = slots.map((_, i) => boxes[i]);
  const rects = current.map((b) => (b ? toRect(b) : undefined));
  const shown = rects.map((r, i) => (draft?.index === i ? draft.rect : r));
  const order = stackOrder(
    slots.map((s) => s.kind),
    shown,
  );
  const placedCount = current.filter((b) => b !== undefined).length;

  /** A slot's number among those of its kind, from 1. */
  const ordinals = slots.map((s, i) => slots.slice(0, i).filter((other) => other.kind === s.kind).length + 1);
  const name = (i: number) =>
    slots[i]!.kind === "region"
      ? t("cardMaker.boxEditor.region", { number: ordinals[i]! })
      : t("cardMaker.boxEditor.number", { number: ordinals[i]! });
  /** A box's place in words, for screen readers. */
  const where = (r: Rect) =>
    t("cardMaker.boxEditor.where", {
      left: percent(r.x0),
      top: percent(r.y0),
      width: percent(r.x1 - r.x0),
      height: percent(r.y1 - r.y0),
    });
  /** "All 3 boxes are placed." */
  const allPlaced = () =>
    slots.length === 1
      ? t("cardMaker.boxEditor.allPlacedOne")
      : t("cardMaker.boxEditor.allPlacedOther", { count: slots.length });

  const firstUnplaced = current.findIndex((b) => b === undefined);
  const chosen = selection?.url === imageUrl ? slots.findIndex((s) => s.key === selection.key) : -1;
  // By default, the next box to place.
  const selected = chosen >= 0 ? chosen : slots.length === 0 ? -1 : Math.max(0, firstUnplaced);
  const selectedRect = selected >= 0 ? shown[selected] : undefined;

  const ratio =
    loaded?.url === imageUrl && loaded.ratio > 0
      ? loaded.ratio
      : orientation === "portrait"
        ? CUSTOM_CARD_LIMITS.image.portraitRatio
        : 1 / CUSTOM_CARD_LIMITS.image.portraitRatio;
  const broken = loaded?.url === imageUrl && loaded.broken === true;

  const announce = (message: string) =>
    // The same words twice are still read out.
    setSaid((s) => (s === message ? `${message}\u00a0` : message));

  const selectionMessage = (i: number, after: Boxes) =>
    `${
      slots[i]!.label
        ? t("cardMaker.boxEditor.selectedText", { box: name(i), text: sentence(short(slots[i]!.label)) })
        : t("cardMaker.boxEditor.selected", { box: name(i) })
    } ${after[i] ? t("cardMaker.boxEditor.placedSentence") : t("cardMaker.boxEditor.notPlacedHelp")}`;

  /** quiet: from the list, whose button already says it. */
  const select = (i: number, { after = current, before = "", quiet = false } = {}) => {
    if (i < 0 || i >= slots.length) return;
    setSelection({ url: imageUrl, key: slots[i]!.key });
    if (!quiet) announce(`${before}${selectionMessage(i, after)}`);
  };

  const commit = (next: Boxes, nudgeOf?: number) => {
    const now = Date.now();
    const key = nudgeOf === undefined ? undefined : `${scope}\n${nudgeOf}`;
    const merged = key !== undefined && lastNudge.current?.key === key && now - lastNudge.current.at < NUDGE_MERGE_MS;
    lastNudge.current = key === undefined ? null : { key, at: now };
    if (!merged) setHistory({ scope, past: [...past, current].slice(-HISTORY), future: [] });
    onChange(next);
  };

  const withBox = (i: number, box: Bounds | undefined): Boxes => current.map((b, j) => (j === i ? box : b));

  const undo = () => {
    const previous = past.at(-1);
    if (!previous) return;
    lastNudge.current = null;
    setHistory({ scope, past: past.slice(0, -1), future: [...future, current] });
    onChange([...previous]);
    announce(t("cardMaker.boxEditor.undone"));
  };
  const redo = () => {
    const next = future.at(-1);
    if (!next) return;
    lastNudge.current = null;
    setHistory({ scope, past: [...past, current], future: future.slice(0, -1) });
    onChange([...next]);
    announce(t("cardMaker.boxEditor.redone"));
  };

  /** A box for a slot from the keyboard: under the previous region for a region, else in the text area. */
  const place = (i: number) => {
    if (current[i]) return;
    const kind = slots[i]!.kind;
    let previous: Rect | undefined;
    for (let j = i - 1; j >= 0 && !previous; j--) if (slots[j]!.kind === kind) previous = rects[j];
    const box = toBounds(defaultRect(kind, previous));
    commit(withBox(i, box));
    announce(t("cardMaker.boxEditor.placedWithKeys", { box: name(i), where: where(toRect(box)) }));
  };

  const remove = (i: number) => {
    if (!current[i]) {
      announce(t("cardMaker.boxEditor.notPlacedYet", { box: name(i) }));
      return;
    }
    commit(withBox(i, undefined));
    announce(t("cardMaker.boxEditor.removed", { box: name(i) }));
  };

  const clearAll = () => {
    if (placedCount === 0) return;
    const next = current.map(() => undefined);
    commit(next);
    select(0, { after: next, before: `${t("cardMaker.boxEditor.allRemoved")} ` });
  };

  const copyable = copyFrom ? slots.filter((_, i) => copyFrom.boxes[i] !== undefined).length : 0;
  const copy = () => {
    if (!copyFrom || copyable === 0) return;
    const next = current.map((b, i) => {
      const from = copyFrom.boxes[i];
      return from ? toBounds(toRect(from)) : b;
    });
    commit(next);
    const copied =
      copyable === 1
        ? t("cardMaker.boxEditor.copiedOne", { count: copyable, language: copyFrom.label })
        : t("cardMaker.boxEditor.copiedOther", { count: copyable, language: copyFrom.label });
    const before = `${copied} `;
    const open = next.findIndex((b) => b === undefined);
    if (open >= 0) select(open, { after: next, before });
    else announce(`${before}${allPlaced()}`);
  };

  const nudge = (i: number, dx: number, dy: number, resize: boolean) => {
    const r = rects[i];
    if (!r) {
      place(i);
      return;
    }
    const box = toBounds(nudgeRect(r, dx, dy, resize));
    const old = current[i]!;
    if (box.top === old.top && box.bottom === old.bottom && box.left === old.left && box.right === old.right) {
      announce(resize ? t("cardMaker.boxEditor.cantResize") : t("cardMaker.boxEditor.atEdge"));
      return;
    }
    commit(withBox(i, box), i);
    announce(t("cardMaker.boxEditor.boxAt", { box: name(i), where: where(toRect(box)) }));
  };

  const cancelGesture = () => {
    const g = gesture.current;
    if (!g) return;
    gesture.current = null;
    setDraft(null);
    try {
      stage.current?.releasePointerCapture(g.pointerId);
    } catch {
      // Already released.
    }
    if (g.kind !== "press") announce(t("cardMaker.boxEditor.cancelled"));
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    // The image and the slots of the list take these keys; the other buttons keep theirs.
    if (!(e.target instanceof Element) || !e.target.closest("[data-box-keys]")) return;
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    const command = e.ctrlKey || e.metaKey;
    if (command && !e.altKey && (key === "z" || key === "y")) {
      e.preventDefault();
      if (key === "y" || e.shiftKey) redo();
      else undo();
      return;
    }
    if (key === "Escape" && gesture.current) {
      e.preventDefault();
      cancelGesture();
      return;
    }
    if (selected < 0 || gesture.current) return;
    if ((key === "Delete" || key === "Backspace") && !command && !e.altKey) {
      e.preventDefault();
      remove(selected);
      return;
    }
    const arrow = ARROWS[key];
    // ⌘+arrows are the browser's and the system's.
    if (!arrow || e.metaKey) return;
    e.preventDefault();
    const step = e.shiftKey ? BIG_STEP : STEP;
    nudge(selected, arrow[0] * step, arrow[1] * step, e.altKey || e.ctrlKey);
  };

  const pointOf = (e: PointerEvent) =>
    pointFromClient(e.clientX, e.clientY, stage.current!.getBoundingClientRect());

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (gesture.current || selected < 0) return;
    // The main button, a pen's tip or a finger.
    if (e.button !== 0) return;
    const el = e.currentTarget;
    e.preventDefault();
    el.focus({ preventScroll: true });
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      // Not an active pointer: it still works while over the image.
    }
    const start = pointOf(e);
    const base: GestureBase = { pointerId: e.pointerId, index: selected, start, client: { x: e.clientX, y: e.clientY } };
    const handle =
      e.target instanceof Element ? (e.target.closest("[data-handle]")?.getAttribute("data-handle") as Handle | null) : null;
    const box = rects[selected];
    if (handle && box) {
      gesture.current = { ...base, kind: "resize", from: box, handle, rect: box };
      setDraft({ index: selected, rect: box });
      return;
    }
    gesture.current = {
      ...base,
      kind: "press",
      onSelected: box !== undefined && contains(box, start),
      hit: hitTest(order, rects, start),
    };
  };

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    let g = gesture.current;
    if (!g || g.pointerId !== e.pointerId) return;
    const p = pointOf(e);
    if (g.kind === "press") {
      if (Math.hypot(e.clientX - g.client.x, e.clientY - g.client.y) < DRAG_THRESHOLD) return;
      const { pointerId, index, start, client } = g;
      const box = rects[index];
      g =
        g.onSelected && box
          ? { pointerId, index, start, client, kind: "move", from: box, rect: box }
          : { pointerId, index, start, client, kind: "draw", wasPlaced: box !== undefined, rect: rectFromPoints(start, p) };
    }
    const dx = p.x - g.start.x;
    const dy = p.y - g.start.y;
    if (g.kind === "draw") g = { ...g, rect: rectFromPoints(g.start, p) };
    else if (g.kind === "move") g = { ...g, rect: moveRect(g.from, dx, dy) };
    else g = { ...g, rect: resizeRect(g.from, g.handle, dx, dy) };
    gesture.current = g;
    setDraft({ index: g.index, rect: g.rect });
  };

  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    if (!g || g.pointerId !== e.pointerId) return;
    gesture.current = null;
    setDraft(null);
    if (g.kind === "press") {
      // A click: selects the box under it.
      if (g.hit !== undefined && g.hit !== g.index) select(g.hit);
      return;
    }
    const box = toBounds(g.rect);
    const next = withBox(g.index, box);
    commit(next);
    const said = { box: name(g.index), where: where(toRect(box)) };
    const message =
      g.kind === "draw"
        ? g.wasPlaced
          ? t("cardMaker.boxEditor.drawnAgain", said)
          : t("cardMaker.boxEditor.drawn", said)
        : g.kind === "move"
          ? t("cardMaker.boxEditor.moved", said)
          : t("cardMaker.boxEditor.resized", said);
    if (g.kind === "draw" && !g.wasPlaced) {
      // On to the next one, so that they can be drawn in a row.
      const after = nextUnplaced(next, slots.length, g.index);
      if (after >= 0) select(after, { after: next, before: `${message} ` });
      else announce(`${message} ${allPlaced()}`);
      return;
    }
    announce(message);
  };

  const onPointerCancel = (e: PointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    if (!g || g.pointerId !== e.pointerId) return;
    gesture.current = null;
    setDraft(null);
  };

  // The size of the image on screen: the handles in the middle of the sides need room.
  useEffect(() => {
    const el = stage.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setStageSize({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // An image loaded before the page ran its scripts has no load event left.
  useEffect(() => {
    const img = image.current;
    if (img?.complete && img.naturalWidth > 0 && img.naturalHeight > 0)
      setLoaded({ url: imageUrl, ratio: img.naturalWidth / img.naturalHeight });
  }, [imageUrl]);

  // Zoomed in, the selected box is kept in view (not while it follows the pointer).
  const selectedPlace = selectedRect
    ? `${selectedRect.x0},${selectedRect.y0},${selectedRect.x1},${selectedRect.y1}`
    : "";
  useEffect(() => {
    if (draft) return;
    const box = scroller.current;
    const el = overlay.current;
    if (!box || !el) return;
    const view = box.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    const margin = 24;
    const shift = (lo: number, hi: number, min: number, max: number) =>
      lo < min + margin ? lo - min - margin : hi > max - margin ? Math.min(hi - max + margin, lo - min - margin) : 0;
    box.scrollTop += shift(r.top, r.bottom, view.top, view.bottom);
    box.scrollLeft += shift(r.left, r.right, view.left, view.right);
  }, [selected, zoom, selectedPlace, draft === null]);

  const handles = (() => {
    if (!selectedRect) return [];
    const wide = (selectedRect.x1 - selectedRect.x0) * stageSize.width >= EDGE_HANDLE_MIN;
    const tall = (selectedRect.y1 - selectedRect.y0) * stageSize.height >= EDGE_HANDLE_MIN;
    return HANDLES.filter(
      (h) => CORNERS.includes(h) || ((h === "n" || h === "s") && wide) || ((h === "e" || h === "w") && tall),
    );
  })();

  const hasNumbers = slots.some((s) => s.kind === "number");
  const selectedPlaced = selected >= 0 && current[selected] !== undefined;
  const status =
    slots.length === 1
      ? t("cardMaker.boxEditor.statusOne", { placed: placedCount, count: slots.length })
      : t("cardMaker.boxEditor.statusOther", { placed: placedCount, count: slots.length });

  return (
    <div className="@container flex flex-col gap-3 text-white" onKeyDown={onKeyDown}>
      <div className="grid gap-4 @2xl:grid-cols-[minmax(0,1fr)_17rem]">
        <div className="flex min-w-0 flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <div role="group" aria-label={t("cardMaker.boxEditor.zoom")} className="flex overflow-hidden rounded-md">
              {ZOOMS.map((z) => (
                <button
                  key={z}
                  type="button"
                  aria-pressed={zoom === z}
                  title={z === 1 ? t("cardMaker.boxEditor.zoomFitTitle") : t("cardMaker.boxEditor.zoomTitle", { zoom: z })}
                  onClick={() => setZoom(z)}
                  className={cn(
                    "cursor-pointer px-2.5 py-1 text-xs transition-colors",
                    zoom === z ? "bg-taupe-200 text-taupe-900" : "bg-taupe-700 hover:bg-taupe-600",
                  )}>
                  {z === 1 ? t("cardMaker.boxEditor.zoomFit") : `${z}×`}
                </button>
              ))}
            </div>
            {hasNumbers && (
              <button
                type="button"
                role="switch"
                aria-checked={showNumbers}
                title={t("cardMaker.boxEditor.numbersPreviewTitle")}
                onClick={() => setShowNumbers((v) => !v)}
                className={cn(
                  "flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-0.5 text-xs transition-colors hover:border-taupe-400",
                  showNumbers ? "border-amber-300/70 bg-amber-300/15 text-amber-100" : "border-taupe-600 text-taupe-200",
                )}>
                <span className={cn("size-2 rounded-full", showNumbers ? "bg-amber-300" : "bg-taupe-500")} />
                {t("cardMaker.boxEditor.numbersPreview")}
              </button>
            )}
            <div className="ml-auto flex gap-1">
              <Action small off={past.length === 0} onClick={undo} title={t("cardMaker.boxEditor.undoTitle")}>
                {t("cardMaker.boxEditor.undo")}
              </Action>
              <Action small off={future.length === 0} onClick={redo} title={t("cardMaker.boxEditor.redoTitle")}>
                {t("cardMaker.boxEditor.redo")}
              </Action>
            </div>
          </div>

          {selected >= 0 && (
            <p className="flex min-w-0 items-center gap-2 text-sm">
              <Badge slot={slots[selected]!} ordinal={ordinals[selected]!} />
              <span className="shrink-0 text-amber-100">{name(selected)}</span>
              <span className="min-w-0 flex-1 truncate text-taupe-300" title={slots[selected]!.label}>
                {slots[selected]!.label}
              </span>
              <span className={cn("shrink-0 text-xs", selectedPlaced ? "text-green-300" : "text-taupe-400")}>
                {selectedPlaced ? t("cardMaker.boxEditor.placedShort") : t("cardMaker.boxEditor.dragToDraw")}
              </span>
            </p>
          )}

          <div ref={scroller} className="max-h-[85vh] overflow-auto rounded-lg bg-taupe-900 p-3">
            <div
              ref={stage}
              data-box-keys
              tabIndex={0}
              role="application"
              aria-label={`${t("cardMaker.boxEditor.stage", { status })}${
                selected >= 0
                  ? ` ${
                      selectedPlaced
                        ? t("cardMaker.boxEditor.stageSelectedPlaced", { box: name(selected) })
                        : t("cardMaker.boxEditor.stageSelectedNotPlaced", { box: name(selected) })
                    }`
                  : ""
              }`}
              aria-describedby={helpId}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerCancel}
              onLostPointerCapture={onPointerCancel}
              className={cn(
                "relative mx-auto touch-none select-none outline-none focus-visible:ring-2 focus-visible:ring-amber-300 focus-visible:ring-offset-4 focus-visible:ring-offset-taupe-900",
                selected >= 0 && "cursor-crosshair",
              )}
              style={{
                width: `calc(${zoom} * min(100%, ${(80 * ratio).toFixed(2)}vh))`,
                aspectRatio: ratio,
                // For the numbers' size, a fraction of the image's height (cqh), as on the board.
                containerType: "size",
              }}>
              {imageUrl && !broken ? (
                <img
                  ref={image}
                  src={imageUrl}
                  alt=""
                  draggable={false}
                  onLoad={(e) => {
                    const { naturalWidth: w, naturalHeight: h } = e.currentTarget;
                    setLoaded({ url: imageUrl, ratio: w > 0 && h > 0 ? w / h : 0 });
                  }}
                  onError={() => setLoaded({ url: imageUrl, ratio: 0, broken: true })}
                  className="pointer-events-none absolute inset-0 size-full"
                />
              ) : (
                <div className="absolute inset-0 flex items-center justify-center bg-taupe-700 p-4 text-center text-sm text-taupe-200">
                  {imageUrl ? t("cardMaker.boxEditor.brokenImage") : t("cardMaker.boxEditor.noImage")}
                </div>
              )}

              {order.map((i) => {
                const slot = slots[i]!;
                const r = shown[i]!;
                if (slot.kind === "region") {
                  const color = regionColor(ordinals[i]!);
                  return (
                    <div
                      key={slot.key}
                      className="pointer-events-none absolute"
                      style={{ ...placeAt(r), border: `2px solid ${color}`, background: `${color}33` }}>
                      <span
                        className="absolute top-1.5 left-1.5 flex size-5 items-center justify-center rounded-full text-[11px] font-bold text-taupe-950 shadow-sm shadow-black/50"
                        style={{ background: color }}>
                        {ordinals[i]}
                      </span>
                    </div>
                  );
                }
                return (
                  <NumberBox
                    key={slot.key}
                    rect={r}
                    ordinal={ordinals[i]!}
                    value={slot.value}
                    preview={showNumbers}
                    // While it follows the pointer, the printed number shows through, to line it up.
                    faded={draft?.index === i}
                  />
                );
              })}

              {selectedRect && (
                <div ref={overlay} className="absolute cursor-move" style={placeAt(selectedRect)}>
                  <div className="pointer-events-none absolute -inset-[3px] rounded-[2px] border-[3px] border-amber-300 shadow-[0_0_0_1px_rgba(0,0,0,0.7)]" />
                  {handles.map((h) => (
                    <div
                      key={h}
                      data-handle={h}
                      className={cn(
                        "absolute flex size-[18px] -translate-x-1/2 -translate-y-1/2 items-center justify-center pointer-coarse:size-8",
                        HANDLE_CURSOR[h],
                      )}
                      style={HANDLE_PLACE[h]}>
                      <span className="pointer-events-none size-2.5 rounded-[2px] border-2 border-amber-300 bg-white shadow-sm shadow-black/60" />
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <p id={helpId} className="text-xs leading-5 text-taupe-300">
            {withElements((marks) => t("cardMaker.boxEditor.help", marks), {
              arrows: (
                <>
                  <Key>←</Key> <Key>↑</Key> <Key>→</Key> <Key>↓</Key>
                </>
              ),
              shift: <Key>{t("cardMaker.boxEditor.keys.shift")}</Key>,
              alt: <Key>{t("cardMaker.boxEditor.keys.alt")}</Key>,
              delete: <Key>{t("cardMaker.boxEditor.keys.delete")}</Key>,
              undo: (
                <>
                  <Key>{t("cardMaker.boxEditor.keys.ctrl")}</Key>+<Key>Z</Key>
                </>
              ),
              tab: <Key>{t("cardMaker.boxEditor.keys.tab")}</Key>,
            })}
          </p>
        </div>

        <div className="flex flex-col gap-3">
          <p className={cn("text-sm", placedCount === slots.length ? "text-green-300" : "text-taupe-200")}>
            {status}
          </p>
          <div className="flex flex-wrap gap-2">
            {selected >= 0 && !selectedPlaced && (
              <Action
                onClick={() => {
                  place(selected);
                  // This button goes away: the focus goes to the image, where the arrow keys move the new box.
                  stage.current?.focus({ preventScroll: true });
                }}
                title={t("cardMaker.boxEditor.placeBoxTitle")}>
                {t("cardMaker.boxEditor.placeBox")}
              </Action>
            )}
            <Action off={!selectedPlaced} onClick={() => remove(selected)}>
              {t("cardMaker.boxEditor.removeBox")}
            </Action>
            <Action off={placedCount === 0} onClick={clearAll}>
              {t("cardMaker.boxEditor.clearAll")}
            </Action>
            {copyFrom && (
              <Action
                off={copyable === 0}
                onClick={copy}
                title={
                  copyable === 0
                    ? t("cardMaker.boxEditor.copyNone", { language: copyFrom.label })
                    : copyable === 1
                      ? t("cardMaker.boxEditor.copyTitleOne", { count: copyable, language: copyFrom.label })
                      : t("cardMaker.boxEditor.copyTitleOther", { count: copyable, language: copyFrom.label })
                }>
                {t("cardMaker.boxEditor.copy", { language: copyFrom.label })}
              </Action>
            )}
          </div>

          {slots.length === 0 ? (
            <p className="text-sm text-taupe-400">{t("cardMaker.boxEditor.noSlots")}</p>
          ) : (
            (["region", "number"] as const).map((kind) => {
              const members = slots.map((s, i) => ({ s, i })).filter((e) => e.s.kind === kind);
              if (members.length === 0) return null;
              return (
                <section key={kind} className="flex flex-col gap-1">
                  <h3 className="text-xs text-taupe-300 uppercase">
                    {kind === "region" ? t("cardMaker.boxEditor.regions") : t("cardMaker.boxEditor.numbers")}
                  </h3>
                  <ol className="flex flex-col gap-1">
                    {members.map(({ s, i }) => {
                      const placed = current[i] !== undefined;
                      const on = i === selected;
                      return (
                        <li key={s.key}>
                          <button
                            type="button"
                            data-box-keys
                            aria-current={on || undefined}
                            aria-label={`${
                              s.value !== undefined
                                ? t("cardMaker.boxEditor.slotValue", {
                                    box: name(i),
                                    value: s.value,
                                    text: sentence(s.label || t("cardMaker.boxEditor.noText")),
                                  })
                                : t("cardMaker.boxEditor.slot", {
                                    box: name(i),
                                    text: sentence(s.label || t("cardMaker.boxEditor.noText")),
                                  })
                            } ${placed ? t("cardMaker.boxEditor.placedSentence") : t("cardMaker.boxEditor.notPlacedSentence")}`}
                            onFocus={() => select(i, { quiet: true })}
                            onClick={() => select(i, { quiet: true })}
                            className={cn(
                              "flex w-full cursor-pointer items-start gap-2 rounded-md border px-2 py-1.5 text-left text-sm transition-colors outline-none focus-visible:ring-2 focus-visible:ring-amber-300",
                              on ? "border-amber-300/70 bg-amber-300/15 text-amber-50" : "border-transparent hover:bg-taupe-700",
                            )}>
                            <Badge slot={s} ordinal={ordinals[i]!} />
                            <span className="line-clamp-2 min-w-0 flex-1 break-words" title={s.label}>
                              {s.label || <span className="text-taupe-400 italic">{t("cardMaker.boxEditor.noText")}</span>}
                            </span>
                            {s.value !== undefined && (
                              <span className="shrink-0 rounded-xs bg-[#ede7e2] px-1 font-alt-stats font-bold text-black">
                                {s.value}
                              </span>
                            )}
                            <span className={cn("shrink-0 text-xs leading-5", placed ? "text-green-300" : "text-taupe-400")}>
                              {placed ? "✓" : t("cardMaker.boxEditor.notPlacedShort")}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ol>
                </section>
              );
            })
          )}
        </div>
      </div>
      <p role="status" aria-atomic="true" className="sr-only">
        {said}
      </p>
    </div>
  );
}

/**
 * A number box: drawn as the board draws a changed number (EffectTextNumberComponent in board/card.tsx: a light marker
 * 0.3% larger than the box, the number as high as the box), with a dashed outline to show the box itself.
 */
const NumberBox = ({
  rect,
  ordinal,
  value,
  preview,
  faded,
}: {
  rect: Rect;
  ordinal: number;
  value?: number;
  preview: boolean;
  faded: boolean;
}) => {
  const pad = 0.3;
  return (
    <>
      {preview && (
        <div
          className={cn("pointer-events-none absolute", faded && "opacity-40")}
          style={{
            top: `${rect.y0 * 100 - pad}%`,
            right: `${(1 - rect.x1) * 100 - pad}%`,
            bottom: `${(1 - rect.y1) * 100 - pad}%`,
            left: `${rect.x0 * 100 - pad}%`,
          }}>
          <div className="absolute inset-0 rounded-xs bg-[#ede7e2]" />
          <div
            className="absolute inset-0 flex items-center justify-center font-alt-stats font-bold text-black"
            style={{ fontSize: `${(rect.y1 - rect.y0) * 100}cqh` }}>
            {value}
          </div>
        </div>
      )}
      <div
        className={cn(
          "pointer-events-none absolute border border-black/60 outline-2 outline-white outline-dashed",
          !preview && "bg-white/25",
        )}
        style={placeAt(rect)}>
        <span className="absolute bottom-full left-1/2 mb-1.5 -translate-x-1/2 rounded-sm bg-taupe-900 px-1 text-[10px] leading-4 font-bold whitespace-nowrap text-white outline outline-white/80">
          #{ordinal}
        </span>
      </div>
    </>
  );
};

/** A slot's mark, the same in the list and on the image: a coloured disc for a region, "#n" for a number. */
const Badge = ({ slot, ordinal }: { slot: BoxSlot; ordinal: number }) =>
  slot.kind === "region" ? (
    <span
      aria-hidden="true"
      className="flex size-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-taupe-950"
      style={{ background: regionColor(ordinal) }}>
      {ordinal}
    </span>
  ) : (
    <span
      aria-hidden="true"
      className="flex h-5 shrink-0 items-center rounded-sm border border-dashed border-white px-1 text-[11px] font-bold text-white">
      #{ordinal}
    </span>
  );

/**
 * A button that stays focusable when it has nothing to do (aria-disabled), so that the focus isn't lost when it is the
 * one that emptied it (Remove, Clear all, Undo).
 */
const Action = ({
  off = false,
  small = false,
  onClick,
  title,
  children,
}: {
  off?: boolean;
  small?: boolean;
  onClick: () => void;
  title?: string;
  children: ReactNode;
}) => (
  <button
    type="button"
    aria-disabled={off || undefined}
    title={title}
    onClick={() => {
      if (!off) onClick();
    }}
    className={cn(
      "rounded-md bg-taupe-700 transition-colors",
      small ? "px-2.5 py-1 text-xs" : "px-3 py-1.5 text-sm",
      off ? "cursor-not-allowed opacity-40" : "cursor-pointer hover:bg-taupe-600",
    )}>
    {children}
  </button>
);

const Key = ({ children }: { children: ReactNode }) => (
  <kbd className="rounded border border-taupe-500 bg-taupe-700 px-1 font-mono text-xs">{children}</kbd>
);

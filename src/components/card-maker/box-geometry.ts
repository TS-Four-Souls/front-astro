/**
 * The maths of the box editor, kept pure: pointer positions, drawing, moving, resizing and keyboard steps, all in
 * fractions of the image (0 to 1).
 *
 * The editor works on rectangles by their edges (x0 < x1, y0 < y1, from the top left corner); the manifest's bounds
 * give each side's distance from its own edge. `toBounds` turns one into the other, rounded to 4 decimals and valid
 * against `normalizedBoundsSchema` (customCards.ts): each side from 0 to 1, width and height above zero.
 */
import type { Bounds } from "./box-editor";

export interface Point {
  x: number;
  y: number;
}

/** A box by its edges, in fractions of the image: x0 < x1, y0 < y1. */
export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** A resize handle: the edge or corner it moves. */
export type Handle = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";

export const HANDLES: readonly Handle[] = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];
export const CORNERS: readonly Handle[] = ["nw", "ne", "se", "sw"];

/** The smallest width and height of a box (half a percent of the image). */
export const MIN_SIZE = 0.005;
/** An arrow key's step, and with Shift. */
export const STEP = 0.002;
export const BIG_STEP = 0.02;

const PRECISION = 10000;
export const round4 = (v: number) => Math.round(v * PRECISION) / PRECISION;
export const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** A pointer's position on the image, from its client coordinates and the image's rectangle on screen. */
export function pointFromClient(
  clientX: number,
  clientY: number,
  image: { left: number; top: number; width: number; height: number },
): Point {
  return {
    x: image.width > 0 ? clamp((clientX - image.left) / image.width, 0, 1) : 0,
    y: image.height > 0 ? clamp((clientY - image.top) / image.height, 0, 1) : 0,
  };
}

/** Puts a span [a, b] inside [0, 1] and at least MIN_SIZE long, keeping it where it is as far as it can. */
function fitSpan(a: number, b: number): [number, number] {
  let lo = clamp(Math.min(a, b), 0, 1);
  let hi = clamp(Math.max(a, b), 0, 1);
  if (hi - lo < MIN_SIZE) {
    hi = Math.min(1, lo + MIN_SIZE);
    lo = hi - MIN_SIZE;
  }
  return [lo, hi];
}

/** Any rectangle made valid: edges in order, inside the image, not smaller than MIN_SIZE. */
export function fitRect(r: Rect): Rect {
  const [x0, x1] = fitSpan(r.x0, r.x1);
  const [y0, y1] = fitSpan(r.y0, r.y1);
  return { x0, y0, x1, y1 };
}

/** A manifest box as a rectangle (made valid if it was not). */
export function toRect(b: Bounds): Rect {
  return fitRect({ x0: b.left, y0: b.top, x1: 1 - b.right, y1: 1 - b.bottom });
}

/** A rectangle as a manifest box: rounded to 4 decimals, valid against normalizedBoundsSchema. */
export function toBounds(r: Rect): Bounds {
  const [x0, x1] = fitSpan(round4(r.x0), round4(r.x1)).map(round4) as [number, number];
  const [y0, y1] = fitSpan(round4(r.y0), round4(r.y1)).map(round4) as [number, number];
  return { top: y0, bottom: round4(1 - y1), left: x0, right: round4(1 - x1) };
}

/** The same test as normalizedBoundsSchema. */
export function isValidBounds(b: Bounds): boolean {
  const sides = [b.top, b.bottom, b.left, b.right];
  return (
    sides.every((v) => Number.isFinite(v) && v >= 0 && v <= 1) &&
    b.top + b.bottom < 1 &&
    b.left + b.right < 1
  );
}

/** The box drawn by a drag from `from` to `to`. Too small, it grows in the direction of the drag. */
export function rectFromPoints(from: Point, to: Point): Rect {
  const span = (a: number, b: number): [number, number] => {
    a = clamp(a, 0, 1);
    b = clamp(b, 0, 1);
    if (Math.abs(b - a) >= MIN_SIZE) return [Math.min(a, b), Math.max(a, b)];
    // Grows towards the drag, and back inside the image if it reaches an edge.
    const lo = b >= a ? clamp(a, 0, 1 - MIN_SIZE) : clamp(a - MIN_SIZE, 0, 1 - MIN_SIZE);
    return [lo, lo + MIN_SIZE];
  };
  const [x0, x1] = span(from.x, to.x);
  const [y0, y1] = span(from.y, to.y);
  return { x0, y0, x1, y1 };
}

/** Moved by (dx, dy), same size, stopped at the edges of the image. */
export function moveRect(r: Rect, dx: number, dy: number): Rect {
  const x = clamp(round4(dx), -r.x0, 1 - r.x1);
  const y = clamp(round4(dy), -r.y0, 1 - r.y1);
  return { x0: r.x0 + x, y0: r.y0 + y, x1: r.x1 + x, y1: r.y1 + y };
}

/**
 * Resized by dragging a handle by (dx, dy): the edges of that handle move, the others stay. An edge stops at the edge
 * of the image and MIN_SIZE before the opposite one (the box doesn't flip).
 */
export function resizeRect(r: Rect, handle: Handle, dx: number, dy: number): Rect {
  let { x0, y0, x1, y1 } = r;
  if (handle.includes("w")) x0 = clamp(r.x0 + dx, 0, r.x1 - MIN_SIZE);
  if (handle.includes("e")) x1 = clamp(r.x1 + dx, r.x0 + MIN_SIZE, 1);
  if (handle.includes("n")) y0 = clamp(r.y0 + dy, 0, r.y1 - MIN_SIZE);
  if (handle.includes("s")) y1 = clamp(r.y1 + dy, r.y0 + MIN_SIZE, 1);
  return { x0, y0, x1, y1 };
}

/**
 * An arrow key: moves the box by (dx, dy), or, to resize, moves its right edge by dx and its bottom edge by dy (wider
 * with →, narrower with ←, taller with ↓, shorter with ↑).
 */
export function nudgeRect(r: Rect, dx: number, dy: number, resize: boolean): Rect {
  return resize ? resizeRect(r, "se", dx, dy) : moveRect(r, dx, dy);
}

export const contains = (r: Rect, p: Point) => p.x >= r.x0 && p.x <= r.x1 && p.y >= r.y0 && p.y <= r.y1;

const area = (r: Rect) => (r.x1 - r.x0) * (r.y1 - r.y0);

/**
 * The order the boxes are drawn in, bottom first: the regions, then the numbers (which sit in a region's text), each
 * larger first, so that a small box is never hidden under a larger one.
 */
export function stackOrder(kinds: readonly ("region" | "number")[], rects: readonly (Rect | undefined)[]): number[] {
  return rects
    .map((r, i) => ({ r, i }))
    .filter((e): e is { r: Rect; i: number } => e.r !== undefined)
    .sort((a, b) => {
      const kind = (kinds[a.i] === "number" ? 1 : 0) - (kinds[b.i] === "number" ? 1 : 0);
      return kind !== 0 ? kind : area(b.r) - area(a.r) || a.i - b.i;
    })
    .map((e) => e.i);
}

/** The topmost box under a point, in the order given by stackOrder; undefined: none. */
export function hitTest(order: readonly number[], rects: readonly (Rect | undefined)[], p: Point): number | undefined {
  for (let k = order.length - 1; k >= 0; k--) {
    const i = order[k]!;
    const r = rects[i];
    if (r && contains(r, p)) return i;
  }
  return undefined;
}

/** The next slot without a box after `from`, going round; -1: all are placed. */
export function nextUnplaced(boxes: readonly unknown[], count: number, from: number): number {
  for (let k = 1; k <= count; k++) {
    const i = (from + k) % count;
    if (boxes[i] === undefined) return i;
  }
  return -1;
}

/**
 * Where a box placed from the keyboard starts: a region right under the previous region (same size), as the text of a
 * card goes down; otherwise in the text area of the card.
 */
export function defaultRect(kind: "region" | "number", previous?: Rect): Rect {
  if (kind === "region" && previous) {
    const h = previous.y1 - previous.y0;
    const y0 = Math.min(previous.y1 + 0.005, 1 - h);
    return toRectRounded({ x0: previous.x0, x1: previous.x1, y0, y1: y0 + h });
  }
  return kind === "region"
    ? { x0: 0.1, y0: 0.62, x1: 0.9, y1: 0.7 }
    : { x0: 0.475, y0: 0.63, x1: 0.525, y1: 0.665 };
}

const toRectRounded = (r: Rect) => toRect(toBounds(r));

/** "12.5%" */
export const percent = (v: number) => `${Math.round(v * 1000) / 10}%`;

/** A box's place in words, for screen readers. */
export function describeRect(r: Rect): string {
  return `${percent(r.x0)} from the left, ${percent(r.y0)} from the top, ${percent(r.x1 - r.x0)} wide, ${percent(r.y1 - r.y0)} high`;
}

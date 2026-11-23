/**
 * Sakura's panel lies over the canvas's left side instead of pushing it aside, so opening it moves
 * nothing on the canvas. The editor page sets `--canvas-inset` (the panel's width, 0 when closed) on
 * the canvas's column, and what floats on the canvas anchors to the room beside the panel with these.
 */

/** In place of `left-3`: 12 px in from the canvas's visible left edge. */
export const AT_LEFT = "left-[calc(var(--canvas-inset,0px)_+_0.75rem)]"

/** In place of `left-1/2`, with `-translate-x-1/2`: the middle of the visible canvas. */
export const AT_MIDDLE = "left-[calc(50%_+_var(--canvas-inset,0px)_/_2)]"

/** In place of `inset-0`: the visible canvas. */
export const OVER_VISIBLE = "inset-y-0 right-0 left-[var(--canvas-inset,0px)]"

/** How far in from the canvas's left edge a viewport frames what it fits or centres on. */
export function canvasInset(el: Element): number {
  const v = parseFloat(getComputedStyle(el).getPropertyValue("--canvas-inset"))
  return Number.isFinite(v) && v > 0 ? v : 0
}

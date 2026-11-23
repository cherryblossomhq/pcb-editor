import { useRef, type KeyboardEvent, type PointerEvent, type RefObject } from "react"

/**
 * The gutter between a side panel and the canvas (`edge`: the panel's right, for Sakura at the
 * canvas's left, or its left, for the tool panels at its right), drawn as the dock's gutters are:
 * drag it to make the panel wider or narrower, double-click it for the panel's first width, or
 * focus it and use the arrow keys. `onResize` follows the pointer; `onDone` is called once, with
 * the width it was let go at, so the width is saved once a drag.
 */
export function PanelResizer({
  label,
  panel,
  width,
  min,
  max,
  initial,
  onResize,
  onDone,
  edge = "right",
}: {
  label: string
  /** The panel this resizes, measured for the width it is drawn at. */
  panel: RefObject<HTMLElement | null>
  width: number
  min: number
  /** The widest it may go now, from the width it is drawn at (the canvas keeps its room). */
  max: (drawn: number) => number
  initial: number
  onResize: (width: number) => void
  onDone: (width: number) => void
  edge?: "left" | "right"
}) {
  // Dragging a left edge leftwards widens the panel.
  const dir = edge === "right" ? 1 : -1
  const drag = useRef<{ x: number; from: number; max: number; last: number } | null>(null)
  const clamp = (w: number, hi: number) => Math.round(Math.min(Math.max(min, hi), Math.max(min, w)))
  // The panel as drawn, which a narrow window can hold under `width`.
  const drawn = () => panel.current?.offsetWidth ?? width

  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    const from = drawn()
    drag.current = { x: e.clientX, from, max: max(from), last: from }
  }
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d) return
    const w = clamp(d.from + dir * (e.clientX - d.x), d.max)
    if (w === d.last) return
    d.last = w
    onResize(w)
  }
  const up = () => {
    const d = drag.current
    if (!d) return
    drag.current = null
    onDone(d.last)
  }
  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 64 : 16
    const from = drawn()
    const hi = max(from)
    const to = e.key === "ArrowLeft" ? from - dir * step : e.key === "ArrowRight" ? from + dir * step : e.key === "Home" ? min : e.key === "End" ? hi : null
    if (to === null) return
    e.preventDefault()
    onDone(clamp(to, hi))
  }

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={width}
      aria-valuemin={min}
      tabIndex={0}
      title="Drag to resize, double-click to reset"
      className="group relative w-1.5 shrink-0 cursor-col-resize touch-none outline-none"
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onLostPointerCapture={up}
      onDoubleClick={() => onDone(clamp(initial, max(drawn())))}
      onKeyDown={key}
    >
      <div className="absolute inset-y-2 left-1/2 w-[2px] -translate-x-1/2 rounded-full bg-select opacity-0 transition-opacity delay-75 group-hover:opacity-100 group-focus-visible:opacity-100 group-active:opacity-100" />
    </div>
  )
}

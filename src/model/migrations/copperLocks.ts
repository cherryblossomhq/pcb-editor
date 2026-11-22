// The step from version 7 to 8 (see `projectFile.ts`): copper locks are Sakura's. Until November 2026 the editor locked every trace,
// arc and via drawn by hand (`draw_trace`'s too), and a board from KiCad brought the locks KiCad had on its tracks and vias. A lock
// keeps copper out of automatic layout (Re-pack, `relayout_all`, routing from scratch, `clear_routing`), so those held copper nobody
// had asked to hold, which no one could see or take off once the editor stopped showing locks. Since then only Sakura sets one, and
// this step takes every lock off a trace and a via, once.
//
// The templates' stay: the ESP32 robot locks the fan-out it routes first on purpose, and a project made from an example keeps that
// copper under the ids the template build numbered (`withStableIds`: `t_8a`, `v_8g`). No other id has a `_` after its letter.

type Json = Record<string, unknown>

const TEMPLATE_ID = /^[tv]_[0-9a-z]+$/

const unlock = (items: unknown[]): unknown[] =>
  items.map((item) => {
    if (typeof item !== "object" || item === null || !("locked" in item)) return item
    const { locked: _locked, ...rest } = item as Json
    return typeof rest.id === "string" && TEMPLATE_ID.test(rest.id) ? item : rest
  })

export function copperLocks(project: Json): Json {
  const out = { ...project }
  if (Array.isArray(out.traces)) out.traces = unlock(out.traces)
  if (Array.isArray(out.vias)) out.vias = unlock(out.vias)
  return out
}

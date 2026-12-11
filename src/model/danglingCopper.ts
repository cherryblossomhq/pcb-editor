import { removeCopper, withoutStaleTeardrops } from "./boardCopper"
import { copperMeets, copperTouches, endMeets, type CopperItem, type PcbAnalysis } from "./pcb"
import type { Project, Trace } from "./types"

// Copper that leads nowhere, taken up: what `clear_routing` leaves behind it when it takes part of a net's copper, and the fan-out stubs an
// example's router did not start from. KiCad's DRC reports such copper (`track_dangling`, `via_dangling`); users brought boards Sakura had
// cleared and rerouted back with dozens of them.

export interface Pruned {
  project: Project
  /** The traces and vias taken up whole, by id. */
  traces: string[]
  vias: string[]
  /** The traces cut back to where they still touch copper of their net. */
  shortened: string[]
}

/** A trace's or via's owner key (`t:<id>`, `v:<id>`), what `may` and `from` name. */
const ownerOf = (it: CopperItem): string | null => (it.kind === "segment" ? `t:${it.traceId}` : it.kind === "via" ? `v:${it.viaId}` : null)

/**
 * Take up the copper that leads nowhere, of `project` (`analysis` is its analysis). A trace whose end touches nothing of its net is cut back from
 * that end a segment at a time, while what the segment touches still touches the segment before it, and goes whole when it is all that joins
 * what it touches (a stub from one pad); a via that copper of its net reaches on fewer than two layers goes when what reaches it is one piece
 * without it. Each piece taken up has what it touched looked at again, until nothing more goes. Copper `may` refuses (by its owner key) stays,
 * and only copper reached from `from` is looked at, all of it without.
 */
export function pruneDangling(project: Project, analysis: PcbAnalysis, may: (owner: string) => boolean, from?: Iterable<string>): Pruned {
  const items = analysis.items
  const { traces, vias } = copperTouches(analysis)
  const kept = new Map<string, [number, number]>()
  for (const [id, t] of traces) kept.set(id, [0, t.segs.length])
  const goneVias = new Set<string>()
  const alive = (i: number) => {
    const it = items[i]
    if (it.kind === "segment") {
      const r = kept.get(it.traceId)
      return !!r && it.index >= r[0] && it.index < r[1]
    }
    return it.kind !== "via" || !goneVias.has(it.viaId)
  }
  /** Whether these items are one piece of copper by themselves: the items of one trace or via are, and so are two that touch on a layer. */
  const onePiece = (list: number[]) => {
    const groups = new Map<string, number[]>()
    for (const i of list) {
      const key = ownerOf(items[i]) ?? `i:${i}`
      groups.set(key, [...(groups.get(key) ?? []), i])
    }
    const parts = [...groups.values()]
    if (parts.length <= 1) return true
    const joined = new Set([0])
    for (let grew = true; grew && joined.size < parts.length; ) {
      grew = false
      for (let g = 0; g < parts.length; g++) {
        if (joined.has(g)) continue
        const meets = [...joined].some((h) => parts[g].some((a) => parts[h].some((b) => items[a].layers.some((l) => items[b].layers.includes(l)) && copperMeets(items[a], items[b]))))
        if (meets) {
          joined.add(g)
          grew = true
        }
      }
    }
    return joined.size === parts.length
  }

  const queue = [...(from ?? [...[...traces.keys()].map((id) => `t:${id}`), ...[...vias.keys()].map((id) => `v:${id}`)])]
  const free = (list: number[]) => {
    for (const i of list) {
      const o = ownerOf(items[i])
      if (o) queue.push(o)
    }
  }
  const trim = (id: string) => {
    const t = traces.get(id)
    const r = kept.get(id)
    if (!t || !r || r[0] >= r[1]) return
    for (let changed = true; changed && r[0] < r[1]; ) {
      changed = false
      for (const side of [1, 0] as const) {
        if (r[0] >= r[1]) break
        const k = side === 1 ? r[1] - 1 : r[0]
        const s = items[t.segs[k].item] as Extract<CopperItem, { kind: "segment" }>
        const end = side === 1 ? s.b : s.a
        const touch = t.segs[k].touch.filter(alive)
        if (touch.some((i) => endMeets(end, s.width / 2, items[i]))) continue
        const next = side === 1 ? k - 1 : k + 1
        const stays = next >= r[0] && next < r[1]
        if (stays ? !touch.every((i) => t.segs[next].touch.includes(i)) : !onePiece(touch)) continue
        if (side === 1) r[1]--
        else r[0]++
        free(touch)
        changed = true
      }
    }
  }
  const drop = (id: string) => {
    const v = vias.get(id)
    if (!v || goneVias.has(id)) return
    const touch = [...v.touch.keys()].filter(alive)
    const layers = new Set(touch.flatMap((i) => (items[i].kind === "via" ? [] : v.touch.get(i)!)))
    if (layers.size >= 2 || !onePiece(touch)) return
    goneVias.add(id)
    free(touch)
  }
  for (let n = 0; n < queue.length; n++) {
    const o = queue[n]
    if (!may(o)) continue
    if (o.startsWith("t:")) trim(o.slice(2))
    else if (o.startsWith("v:")) drop(o.slice(2))
  }

  const gone = new Set<string>()
  const cut = new Map<string, [number, number]>()
  for (const [id, r] of kept) {
    if (r[0] >= r[1]) gone.add(id)
    else if (r[0] > 0 || r[1] < traces.get(id)!.segs.length) cut.set(id, r)
  }
  if (!gone.size && !goneVias.size && !cut.size) return { project, traces: [], vias: [], shortened: [] }
  // A trace cut back keeps the points of its segments left; its ends cut off take up a teardrop of theirs, as a trace taken up whole does.
  const tails: Trace[] = []
  const traced = project.traces.map((t) => {
    const r = cut.get(t.id)
    if (!r) return t
    if (r[0] > 0) tails.push({ ...t, points: t.points.slice(0, r[0] + 1) })
    if (r[1] < t.points.length - 1) tails.push({ ...t, points: t.points.slice(r[1]) })
    return { ...t, points: t.points.slice(r[0], r[1] + 1) }
  })
  let next: Project = { ...project, updatedAt: Date.now(), traces: traced, zones: withoutStaleTeardrops(project.zones, tails, traced) }
  next = removeCopper(next, gone, goneVias)
  const left = new Set(next.vias.map((v) => v.id))
  return { project: next, traces: [...gone], vias: project.vias.filter((v) => !left.has(v.id)).map((v) => v.id), shortened: [...cut.keys()] }
}

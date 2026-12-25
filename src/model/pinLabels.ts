import { boxesOverlap, type Box } from "../lib/geometry"
import { silkOutline, silkScene, type SilkScene } from "./silk"
import { defaultPen, landAngle, landPoint, withoutPinLabels } from "./textOps"
import { boardTextWorld, componentTexts, layerText, worldTexts } from "./texts"
import { findPart } from "./library"
import { copperCount } from "./stack"
import { pcbPads } from "./instances"
import { padBox } from "./padDistance"
import type { BoardText, ComponentInstance, PartText, Project, Vec2 } from "./types"

// Pin labels: what a connector's pins are (+12V, GND, SDA), printed beside them. Put on the board as loose text they stayed where the
// pins used to be each time the parts were laid out again, and an assistant typed all of them out once more (65 label edits in one chat,
// December 2026). Here a label is a text of the part that names its pin (`PartText.pin`): it goes where the part goes, and is given
// another clear spot when the one it lands on is not.

type Edge = "up" | "down" | "left" | "right"
const EDGES: Edge[] = ["up", "down", "left", "right"]

/** Part outline to label, and label to label (mm). */
const GAP = 0.25
const LABEL_CLEAR = 0.15
/** Text heights tried when none is asked for, largest first: fabs print 0.8 mm well, and 0.6 mm is about the least that reads. */
const SIZES = [1, 0.8, 0.6]
/** How far along the edge, then out from it, a label that fits nowhere at its pin is looked for (mm). */
const SLIDES = [0, 0.5, -0.5, 1, -1, 1.5, -1.5]
const OUTWARD = [0, 0.75, 1.5, 2.5]

interface Spot {
  at: Vec2
  rot: 0 | 90
  box: Box
}

export interface PinLabelResult {
  project: Project
  /** Labels put on the board: the pin, the text, and the height used. */
  placed: { pin: string; text: string; size: number }[]
  /** Pins whose label found no clear spot, and pins with no pad to stand beside. */
  crowded: string[]
  padless: string[]
}

const inflate = (b: Box, d: number): Box => ({ minX: b.minX - d, minY: b.minY - d, maxX: b.maxX + d, maxY: b.maxY + d })

/** The ink of a text about its own anchor, level and turned a quarter. */
function inkBoxes(project: Project, c: ComponentInstance, text: string, size: number): Record<0 | 90, Box> {
  const bottom = c.pcb.side === "bottom"
  const measure = (rot: 0 | 90): Box => {
    const wt = boardTextWorld({ id: "measure", side: c.pcb.side, layer: bottom ? "B.SilkS" : "F.SilkS", text, x: 0, y: 0, rot, size, thickness: defaultPen(size), ...(bottom ? { mirror: true as const } : {}) })
    return layerText(project, wt)?.box ?? { minX: -size / 2, minY: -size / 2, maxX: size / 2, maxY: size / 2 }
  }
  return { 0: measure(0), 90: measure(90) }
}

/** A label standing outside `outline` on one edge, in line with its pin. */
function spotAt(edge: Edge, outline: Box, pin: Vec2, ink: Box, rot: 0 | 90, slide = 0, out = 0): Spot {
  const midX = (ink.minX + ink.maxX) / 2
  const midY = (ink.minY + ink.maxY) / 2
  const at =
    edge === "up"
      ? { x: pin.x + slide - midX, y: outline.maxY + GAP + out - ink.minY }
      : edge === "down"
        ? { x: pin.x + slide - midX, y: outline.minY - GAP - out - ink.maxY }
        : edge === "left"
          ? { x: outline.minX - GAP - out - ink.maxX, y: pin.y + slide - midY }
          : { x: outline.maxX + GAP + out - ink.minX, y: pin.y + slide - midY }
  return { at, rot, box: { minX: at.x + ink.minX, maxX: at.x + ink.maxX, minY: at.y + ink.minY, maxY: at.y + ink.maxY } }
}

/** What a label may not touch: a pad or hole (the mask clips the ink), other text, the board's edge, or another part, which hides it. */
const isClear = (scene: SilkScene, c: ComponentInstance, box: Box) =>
  scene.onBoard(box) &&
  !scene.pads.some((p) => p.side.includes(c.pcb.side) && boxesOverlap(p.box, box)) &&
  !scene.holes.some((h) => boxesOverlap(h, box)) &&
  !scene.texts.some((t) => t.side === c.pcb.side && boxesOverlap(t.box, box)) &&
  !scene.bodies.some((o) => o.id !== c.id && o.side === c.pcb.side && boxesOverlap(o.box, box))

const edgeDistance = (edge: Edge, outline: Box, p: Vec2) => (edge === "up" ? outline.maxY - p.y : edge === "down" ? p.y - outline.minY : edge === "left" ? p.x - outline.minX : outline.maxX - p.x)

/**
 * Spots for a part's labels at one height, or null where some pin has none. A row of labels reads best on one edge at one angle, so those
 * are tried first (each edge, and each pin's nearest edge for a part with pins on several), nearest the pins winning; two pins in line
 * with each other would share a spot, which rules that edge out. Only then is each label placed on its own.
 */
function findSpots(scene: SilkScene, c: ComponentInstance, outline: Box, pins: { pin: string; at: Vec2; ink: Record<0 | 90, Box> }[]): { spots: Map<string, Spot>; missing: string[] } {
  const nearest = (p: Vec2) => EDGES.reduce((a, b) => (edgeDistance(b, outline, p) < edgeDistance(a, outline, p) - 1e-6 ? b : a))
  const plans: ((p: Vec2) => Edge)[] = [...EDGES.map((e) => () => e), nearest]
  let best: { spots: Map<string, Spot>; cost: number } | null = null
  for (const plan of plans) {
    // Level text first: turned text costs a little more, so it is used where level labels would run into each other.
    for (const rot of [0, 90] as const) {
      const spots = new Map<string, Spot>()
      const taken: Box[] = []
      let cost = rot ? 0.5 * pins.length : 0
      for (const p of pins) {
        const edge = plan(p.at)
        const spot = spotAt(edge, outline, p.at, p.ink[rot], rot)
        if (taken.some((t) => boxesOverlap(inflate(t, LABEL_CLEAR), spot.box)) || !isClear(scene, c, spot.box)) break
        spots.set(p.pin, spot)
        taken.push(spot.box)
        cost += edgeDistance(edge, outline, p.at)
      }
      if (spots.size === pins.length && (!best || cost < best.cost - 1e-6)) best = { spots, cost }
    }
  }
  if (best) return { spots: best.spots, missing: [] }

  const spots = new Map<string, Spot>()
  const missing: string[] = []
  const taken: Box[] = []
  for (const p of pins) {
    let pick: { spot: Spot; cost: number } | null = null
    for (const edge of EDGES) {
      for (const rot of [0, 90] as const) {
        for (const out of OUTWARD) {
          for (const slide of SLIDES) {
            const cost = edgeDistance(edge, outline, p.at) + out + Math.abs(slide) * 1.5 + (rot ? 0.5 : 0)
            if (pick && cost >= pick.cost) continue
            // A label nearer another pin than its own names the wrong one.
            const spot = spotAt(edge, outline, p.at, p.ink[rot], rot, slide, out)
            const mid = { x: (spot.box.minX + spot.box.maxX) / 2, y: (spot.box.minY + spot.box.maxY) / 2 }
            const far = Math.hypot(mid.x - p.at.x, mid.y - p.at.y)
            if (pins.some((q) => q !== p && Math.hypot(mid.x - q.at.x, mid.y - q.at.y) <= far)) continue
            if (taken.some((t) => boxesOverlap(inflate(t, LABEL_CLEAR), spot.box)) || !isClear(scene, c, spot.box)) continue
            pick = { spot, cost }
          }
        }
      }
    }
    if (!pick) missing.push(p.pin)
    else {
      spots.set(p.pin, pick.spot)
      taken.push(pick.spot.box)
    }
  }
  return { spots, missing }
}

/** A part's pin labels, by pin. */
export const pinLabelsOf = (c: ComponentInstance): Map<string, PartText> => new Map((c.texts ?? []).flatMap((t) => (t.pin !== undefined ? [[t.pin, t] as const] : [])))

/**
 * Labels a placed part's pins, by pin number, in place of the labels it had: every label it is to have is given, and one placed before
 * is placed again. With no `size`, the largest height at which they all fit. A pin with no clear spot gets no label and is said.
 */
export function setPinLabels(project: Project, componentId: string, labels: ReadonlyMap<string, string>, size?: number): PinLabelResult {
  const cleared = withoutPinLabels(project, componentId)
  const c = cleared.components.find((x) => x.id === componentId)
  const outline = c && silkOutline(c)
  if (!c || !c.pcb.placed || !outline) return { project, placed: [], crowded: [], padless: [...labels.keys()] }
  const pads = pcbPads(c, copperCount(project.board))
  const at = new Map<string, Vec2>()
  for (const pin of labels.keys()) {
    const boxes = pads.filter((p) => p.pin === pin || p.padNumber === pin).map(padBox)
    // A pin with several pads (a tab and a leg) is labelled at the first: the middle of them can be another pin's place.
    if (boxes.length) at.set(pin, { x: (boxes[0].minX + boxes[0].maxX) / 2, y: (boxes[0].minY + boxes[0].maxY) / 2 })
  }
  const padless = [...labels.keys()].filter((pin) => !at.has(pin))
  if (!at.size) return { project: cleared, placed: [], crowded: [], padless }
  const scene = silkScene(cleared)
  let found: ReturnType<typeof findSpots> | null = null
  let height = size ?? SIZES[0]
  for (const s of size !== undefined ? [size] : SIZES) {
    const pins = [...at].map(([pin, p]) => ({ pin, at: p, ink: inkBoxes(cleared, c, labels.get(pin)!, s) }))
    const next = findSpots(scene, c, outline, pins)
    if (!found || next.missing.length < found.missing.length) {
      found = next
      height = s
    }
    if (!next.missing.length) break
  }
  const texts: PartText[] = [...found!.spots].map(([pin, spot]) => ({
    kind: "user",
    pin,
    text: labels.get(pin)!,
    layer: "F.SilkS",
    ...landPoint(c, spot.at),
    size: height,
    rot: landAngle(c, spot.rot),
    thickness: defaultPen(height),
  }))
  if (!texts.length) return { project: cleared, placed: [], crowded: found!.missing, padless }
  return {
    project: { ...cleared, updatedAt: Date.now(), components: cleared.components.map((x) => (x.id === componentId ? { ...x, texts: [...(x.texts ?? []), ...texts] } : x)) },
    placed: texts.map((t) => ({ pin: t.pin!, text: t.text!, size: height })),
    crowded: found!.missing,
    padless,
  }
}

/** The pins of a part whose labels do not read where they are: on what `isClear` names. */
function unclearLabels(project: Project, c: ComponentInstance): string[] {
  const scene = silkScene(withoutPinLabels(project, c.id))
  return componentTexts(c, copperCount(project.board)).flatMap((wt) => {
    const pin = (wt.source as PartText).pin
    if (pin === undefined || wt.hidden) return []
    const box = layerText(project, wt)?.box
    return !box || isClear(scene, c, box) ? [] : [pin]
  })
}

const labelled = (project: Project) => project.components.filter((c) => c.pcb.placed && c.texts?.some((t) => t.pin !== undefined))

/**
 * The pin labels after parts moved or the board changed: they went with their parts, and a part whose labels now stand on a pad, under
 * another part or off the board has them placed again. Labels still clear are left alone, so ones put somewhere by hand stay there, but
 * for the parts in `again` (a new footprint: the old places were beside the old pads). A part with no room for them all keeps them as
 * they are, for `crowdedPinLabels` to name. Nothing is done for a project with no pin labels.
 */
export function settlePinLabels(project: Project, again: ReadonlySet<string> = new Set()): Project {
  let out = project
  const done = new Set<string>()
  // Twice at most: labels one part could not place may have been kept out by another's old ones, which have moved since.
  for (let pass = 0; pass < 2; pass++) {
    const start = out
    let stuck = false
    for (const { id } of labelled(project)) {
      const c = out.components.find((x) => x.id === id)!
      if (!(again.has(id) && !done.has(id)) && !unclearLabels(out, c).length) continue
      const own = pinLabelsOf(c)
      const text = new Map([...own].map(([pin, t]) => [pin, t.text ?? ""]))
      const size = Math.min(...[...own.values()].map((t) => t.size))
      // At the height they have, else smaller.
      let placed = false
      for (const s of [size, ...SIZES.filter((x) => x < size)]) {
        const next = setPinLabels(out, id, text, s)
        if (next.crowded.length || next.padless.length) continue
        out = next.project
        placed = true
        break
      }
      if (placed) done.add(id)
      else stuck = true
    }
    if (!stuck || out === start) break
  }
  return out
}

/** The labels that found no clear spot and stand on a pad, other text or another part, or past the board's edge, by part. */
export const crowdedPinLabels = (project: Project): { ref: string; pins: string[] }[] =>
  labelled(project).flatMap((c) => {
    const pins = unclearLabels(project, c)
    return pins.length ? [{ ref: c.ref, pins }] : []
  })

/** How far from a part's outline a loose text still reads as naming one of its pins (mm). */
const LOOSE_REACH = 2.5

/**
 * Loose board texts that say what labels are about to: `beside`, the ones with a pin's words beside that pin, by pin, which its label takes
 * the place of; `elsewhere`, the ones with the same words out on the board (left behind by an older layout, or meant). A locked one
 * stays, and one beside another part with pins to name is that part's: a GND at the next connector is no leftover of this one.
 */
export function looseLabels(project: Project, c: ComponentInstance, labels: ReadonlyMap<string, string>): { beside: Map<string, string[]>; elsewhere: BoardText[] } {
  const beside = new Map<string, string[]>()
  const elsewhere: BoardText[] = []
  const words = (t: string) => t.trim().toLowerCase()
  const wanted = new Set([...labels.values()].map(words))
  const outline = silkOutline(c)
  const reach = outline && inflate(outline, LOOSE_REACH)
  const pads = pcbPads(c, copperCount(project.board)).filter((p) => p.pin !== null || p.padNumber !== null)
  const layer = c.pcb.side === "bottom" ? "B.SilkS" : "F.SilkS"
  const others = project.components.flatMap((o) => {
    const part = o.id !== c.id && o.pcb.placed ? findPart(o.partId) : undefined
    const box = part && (part.pins.length > 2 || part.category === "Connectors") ? silkOutline(o) : null
    return box ? [{ layer: o.pcb.side === "bottom" ? "B.SilkS" : "F.SilkS", box: inflate(box, LOOSE_REACH) }] : []
  })
  for (const wt of worldTexts(project)) {
    if (wt.kind !== "board" || !wt.layer.endsWith(".SilkS")) continue
    const t = project.texts[wt.index]
    if (!wanted.has(words(t.text))) continue
    const box = layerText(project, wt)?.box
    if (box && reach && !wt.locked && wt.layer === layer && pads.length && boxesOverlap(reach, box)) {
      const mid = { x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2 }
      const far = (p: Vec2) => Math.hypot(p.x - mid.x, p.y - mid.y)
      const nearest = pads.reduce((a, b) => (far(b) < far(a) ? b : a))
      const pin = [...labels.keys()].find((k) => (nearest.pin === k || nearest.padNumber === k) && words(labels.get(k)!) === words(t.text))
      if (pin !== undefined) {
        beside.set(pin, [...(beside.get(pin) ?? []), t.id])
        continue
      }
    }
    if (wt.locked || (box && others.some((o) => o.layer === wt.layer && boxesOverlap(o.box, box)))) continue
    elsewhere.push(t)
  }
  return { beside, elsewhere }
}

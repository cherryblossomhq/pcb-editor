import { computeConnectivity, pinKey } from "./connectivity"
import { decouplingPairs, padGap } from "./decoupling"
import { isPhysical, pcbPads } from "./instances"
import { findPart } from "./library"
import { onBoard } from "./partFlags"
import { resolvedComponents } from "./ruleAreas"
import type { ComponentInstance, Project } from "./types"

// Parts that serve one pin: a two-pin passive (a resistor, a capacitor, an inductor) with one pin on a supply or ground and the
// other joined to exactly one pin of a part with three pins or more, a chip or a connector: a USB-C receptacle's CC pull-down, a
// pull-up on an enable or strapping pin, a filter resistor from a rail into a chip's pin. A series part (a base resistor between
// a header and a transistor) is left out: which end it belongs at is a choice. Automatic placement keeps decoupling capacitors and
// power stages at their pins (`autoplace.ts`); the rest it packs by wiring length, and a benchmark's examiner found a USB charger's
// CC pull-downs in the corner opposite the connector and a filter resistor across the board from its pin (December 2026).

/** Supplies and ground by name, as the router widens them (`autoroute.ts`), with a prefix or suffix (VCC_3V3, +5V, VBAT_IN). */
const RAIL_NAME = /^(\+?[0-9]+v[0-9]*|[0-9]+v[0-9]+|[adp]?gnd\w*|vss\w*|vcc\w*|vdd\w*|vin\w*|vbus\w*|vbat\w*|vsys\w*|v\+)$/i

/** A part that serves one pin and sits further than this from it, pad edge to pad edge (mm), is named. */
export const SUPPORT_FAR_MM = 5

export interface SupportGap {
  ref: string
  /** The pin it serves, as REF.PIN, and that pin's net. */
  serves: string
  net: string
  gap: number
}

/** Placed parts that serve one pin and sit more than `SUPPORT_FAR_MM` from it, furthest first; `ids` keeps those parts alone. */
export function supportGaps(project: Project, ids?: ReadonlySet<string>): SupportGap[] {
  const sch = computeConnectivity(project)
  const placed = resolvedComponents(project).filter((c) => onBoard(c) && c.pcb.placed && !!c.footprint)
  const byId = new Map<string, ComponentInstance>(placed.map((c) => [c.id, c]))
  const byAny = new Map(project.components.map((c) => [c.id, c]))
  const netById = new Map(sch.nets.map((n) => [n.id, n]))
  const decoupling = new Set(decouplingPairs(project, sch).map((p) => p.capId))
  const rail = (netId: string | undefined) => {
    const net = netId ? netById.get(netId) : undefined
    return !!net && (RAIL_NAME.test(net.name) || net.pins.some((p) => !!findPart(byAny.get(p.componentId)?.partId ?? "")?.powerNet))
  }
  const out: SupportGap[] = []
  for (const c of placed) {
    if (ids && !ids.has(c.id)) continue
    if (decoupling.has(c.id)) continue
    const part = findPart(c.partId)
    if (!part || !isPhysical(part) || part.pins.length !== 2 || part.category !== "Passives") continue
    let best: SupportGap | null = null
    for (const pin of part.pins) {
      const netId = sch.pinNet.get(pinKey(c.id, pin.number))
      const other = part.pins.find((p) => p !== pin)!
      if (!rail(sch.pinNet.get(pinKey(c.id, other.number)))) continue
      const net = netId ? netById.get(netId) : undefined
      if (!net) continue
      const others = net.pins.filter((p) => p.componentId !== c.id)
      if (others.length !== 1) continue
      const host = byId.get(others[0].componentId)
      const hostPart = host ? findPart(host.partId) : undefined
      if (!host || !hostPart || !isPhysical(hostPart) || hostPart.pins.length < 3) continue
      const mine = pcbPads(c).filter((p) => p.pin === pin.number)
      const theirs = pcbPads(host).filter((p) => p.pin === others[0].pin)
      if (!mine.length || !theirs.length) continue
      const gap = Math.min(...mine.flatMap((a) => theirs.map((b) => padGap(a, b))))
      const shown = hostPart.pins.find((p) => p.number === others[0].pin)?.name
      const serves = `${host.ref}.${shown && shown !== others[0].pin ? shown : others[0].pin}`
      if (!best || gap < best.gap) best = { ref: c.ref, serves, net: net.name, gap }
    }
    if (best && best.gap > SUPPORT_FAR_MM) out.push(best)
  }
  return out.sort((a, b) => b.gap - a.gap)
}

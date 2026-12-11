import { describe, expect, it } from "vitest"
import { runTool } from "../src/ai/tools"
import { boardCheckSeverity } from "../src/model/checkRules"
import { computeConnectivity } from "../src/model/connectivity"
import { getFootprint } from "../src/model/footprints"
import { pcbPads } from "../src/model/instances"
import { EXTENSION_NAMES, importKicadBoard } from "../src/model/kicad/board"
import { addComponent, connectPins, createProject, labelPin } from "../src/model/ops"
import { analyzePcb } from "../src/model/pcb"
import type { Project, Trace, Vec2, Via, Zone } from "../src/model/types"
import { board, footprint, pad } from "./kicad-board-fixtures"

// Dangling copper and shorts inside one part, which KiCad's DRC reported on boards Sakura had edited after `run_checks` said every check
// passed (December 2026): a via joined on one layer only (`via_dangling`), a track end touching nothing (`track_dangling`), two pads of one
// part on different nets that touch (`shorting_items`). And `clear_routing`, which left the rest of a branch behind when it took part of it.

const analyze = (p: Project) => analyzePcb(p, computeConnectivity(p))
const found = (p: Project, ...kinds: string[]) => analyze(p).violations.filter((v) => kinds.includes(v.kind))
const DANGLING = ["dangling-via", "dangling-track", "floating-copper"]
const tr = (id: string, points: Vec2[], extra: Partial<Trace> = {}): Trace => ({ id, layer: "top", width: 0.25, points, ...extra })
const via = (id: string, at: Vec2, extra: Partial<Via> = {}): Via => ({ id, x: at.x, y: at.y, diameter: 0.6, drill: 0.3, ...extra })

/** Resistors on the board at the given places, R1.2 joined to the pin 1 of every other one on the net N; R1.1 is on A. */
function resistors(...at: Vec2[]): { p: Project; pad: (ref: string, pin: string) => Vec2 } {
  let p = createProject("Dangling")
  const ids: string[] = []
  at.forEach((xy, i) => {
    const made = addComponent(p, "resistor", { sch: { x: i * 3, y: 0 }, pcb: { x: xy.x, y: xy.y, placed: true } })
    p = made.project
    ids.push(made.component.id)
  })
  for (const id of ids.slice(1)) p = connectPins(p, { componentId: ids[0], pin: "2" }, { componentId: id, pin: "1" })
  p = labelPin(p, { componentId: ids[0], pin: "2" }, "N")
  p = labelPin(p, { componentId: ids[0], pin: "1" }, "A")
  const pad = (ref: string, pin: string) => {
    const c = p.components.find((x) => x.ref === ref)!
    const q = pcbPads(c).find((x) => x.pin === pin)!
    return { x: q.x, y: q.y }
  }
  return { p, pad }
}

/** R1.2 to R2.1 on N: on top to a via, on the bottom to a second via, on top again. */
function throughVias(lock3 = false) {
  const { p, pad } = resistors({ x: -5, y: 0 }, { x: 5, y: 0 })
  const a = pad("R1", "2")
  const b = pad("R2", "1")
  return {
    ...p,
    traces: [tr("t1", [a, { x: -2, y: 2 }]), tr("t2", [{ x: -2, y: 2 }, { x: 2, y: 2 }], { layer: "bottom" }), tr("t3", [{ x: 2, y: 2 }, b], lock3 ? { locked: true } : {})],
    vias: [via("v1", { x: -2, y: 2 }), via("v2", { x: 2, y: 2 })],
  }
}

describe("a dangling via", () => {
  it("is a via its net reaches on one layer only, said where and by its id", () => {
    const routed = throughVias()
    expect(found(routed, ...DANGLING)).toEqual([])
    expect(analyze(routed).ratsnest).toEqual([])
    // Without the bottom trace each via has its top trace alone.
    const cut = { ...routed, traces: routed.traces.filter((t) => t.id !== "t2") }
    const vias = found(cut, "dangling-via")
    expect(vias.map((v) => [v.severity, v.message, v.at, v.items])).toEqual([
      ["warning", "Via on N is connected on top only (dangling)", { x: -2, y: 2 }, ["v:v1"]],
      ["warning", "Via on N is connected on top only (dangling)", { x: 2, y: 2 }, ["v:v2"]],
    ])
    // A via that joins two traces on one layer is dangling too, as KiCad has it.
    const junction = { ...cut, traces: [...cut.traces, tr("t4", [{ x: -2, y: 2 }, { x: -2, y: 4 }])] }
    expect(found(junction, "dangling-via").map((v) => v.items)).toContainEqual(["v:v1"])
  })

  it("is a stitching via in a pour on one side only, and not one in pours on both", () => {
    const { p } = resistors({ x: -5, y: 0 }, { x: 5, y: 0 })
    const top: Zone = { id: "z1", net: "N", layer: "top" }
    const bottom: Zone = { id: "z2", net: "N", layer: "bottom" }
    const stitched = { ...p, vias: [via("s1", { x: 0, y: 4 }, { net: "N" })] }
    expect(found({ ...stitched, zones: [top, bottom] }, ...DANGLING)).toEqual([])
    expect(found({ ...stitched, zones: [top] }, "dangling-via").map((v) => v.message)).toEqual(["Via on N is connected on top only (dangling)"])
  })
})

describe("a dangling track end", () => {
  it("is a trace end that touches nothing of its net, at that end", () => {
    const { p, pad } = resistors({ x: -5, y: 0 }, { x: 5, y: 0 })
    const a = pad("R1", "2")
    const b = pad("R2", "1")
    const joined = { ...p, traces: [tr("t1", [a, b])] }
    expect(found(joined, ...DANGLING)).toEqual([])
    const stub = { ...joined, traces: [...joined.traces, tr("t2", [b, { x: 6, y: 4 }])] }
    expect(found(stub, ...DANGLING).map((v) => [v.kind, v.message, v.at, v.items])).toEqual([["dangling-track", "Trace end on N touches nothing (dangling)", { x: 6, y: 4 }, ["t:t2"]]])
  })

  it("is not a trace that ends on another's middle, nor one inside a pad; it is a short one whose ends both lie on one other trace", () => {
    const { p, pad } = resistors({ x: -5, y: 0 }, { x: 5, y: 0 }, { x: 0, y: -6 })
    const a = pad("R1", "2")
    const b = pad("R2", "1")
    const c = pad("R3", "1")
    const tee = { ...p, traces: [tr("t1", [a, { x: a.x, y: 3 }, { x: b.x, y: 3 }, b]), tr("t2", [c, { x: c.x, y: 3 }])] }
    expect(found(tee, ...DANGLING)).toEqual([])
    const inPad = { ...tee, traces: [...tee.traces, tr("t3", [{ x: a.x - 0.1, y: a.y }, { x: a.x + 0.1, y: a.y }], { width: 0.2 })] }
    expect(found(inPad, ...DANGLING)).toEqual([])
    // kicad-cli 10 reports this one: both its ends are on t1, nearer t1's corner at one of them.
    const onTrack = { ...tee, traces: [...tee.traces, tr("t4", [{ x: a.x, y: 3 }, { x: a.x + 0.1, y: 3 }])] }
    expect(found(onTrack, ...DANGLING).map((v) => v.items)).toEqual([["t:t4"]])
  })

  it("is not said of copper that reaches nothing at all, which is floating", () => {
    const { p } = resistors({ x: -5, y: 0 }, { x: 5, y: 0 })
    const lone = { ...p, traces: [tr("t1", [{ x: 0, y: 5 }, { x: 2, y: 5 }])] }
    expect(found(lone, ...DANGLING).map((v) => v.kind)).toEqual(["floating-copper"])
  })
})

describe("on a project from KiCad", () => {
  const ALL = new Set(Object.keys(EXTENSION_NAMES))
  const imp = (text: string): Project => {
    const r = importKicadBoard(text, { built: ALL })
    if (r.status !== "imported") throw new Error(`refused: ${r.message}`)
    return r.project
  }
  const nets = ['(net 0 "")', '(net 1 "A")', '(net 2 "B")']
  const outline = '(gr_rect (start 0 0) (end 40 20) (stroke (width 0.1) (type default)) (fill none) (layer "Edge.Cuts"))'
  const r1 = footprint({ ref: "R1", at: "5 5", pads: [pad({ number: "1", at: "-0.8 0", size: "0.8 0.9", net: '(net 1 "A")' }), pad({ number: "2", at: "0.8 0", size: "0.8 0.9", net: '(net 2 "B")' })] })
  const dangling = imp(
    board({
      nets,
      outline,
      body: [r1, '(segment (start 4.2 5) (end 4.2 9) (width 0.25) (layer "F.Cu") (net 1))', '(via (at 4.2 9) (size 0.6) (drill 0.3) (layers "F.Cu" "B.Cu") (net 1))', '(segment (start 5.8 5) (end 8 3) (width 0.25) (layer "F.Cu") (net 2))'],
    }),
  )

  it("are KiCad's via_dangling and track_dangling, at the project's severities", () => {
    expect(found(dangling, "dangling-via", "dangling-track").map((v) => [v.kind, v.severity])).toEqual([
      ["dangling-track", "warning"],
      ["dangling-via", "warning"],
    ])
    const set = (drc: Record<string, string>) => ({ ...dangling, kicad: { ...dangling.kicad, checks: { drc } } }) as Project
    expect(boardCheckSeverity(set({ via_dangling: "error" }), "dangling-via", "warning")).toBe("error")
    expect(found(set({ via_dangling: "error", track_dangling: "ignore" }), "dangling-via", "dangling-track").map((v) => [v.kind, v.severity])).toEqual([["dangling-via", "error"]])
  })

  it("two pads of one part that touch on different nets are a short, as KiCad's shorting_items, and a net tie's are not", () => {
    const touching = (extra = "") =>
      imp(board({ nets, outline, body: [footprint({ ref: "C1", at: "10 5", pads: [pad({ number: "1", at: "-0.5 0", size: "1 1", net: '(net 1 "A")' }), pad({ number: "2", at: "0.5 0", size: "1 1", net: '(net 2 "B")' })], extra })] }))
    expect(found(touching(), "short").map((v) => [v.severity, v.message])).toEqual([["error", "Short between A, B (C1.1 touches C1.2)"]])
    expect(found(touching('(net_tie_pad_groups "1, 2")'), "short")).toEqual([])
  })
})

describe("pads of one part on different nets", () => {
  it("that touch are a short on a board drawn here, and pads on one net are not", () => {
    // 2 mm pads at a 2 mm pitch, as the footprinter draws when asked: they touch where they meet.
    const { project: p, component: c1 } = addComponent(createProject("Pads"), "capacitor_polarized", { footprint: "electrolytic_d5mm_p2mm_id1mm_od2mm", pcb: { x: 0, y: 0, placed: true } })
    const two = labelPin(labelPin(p, { componentId: c1.id, pin: "1" }, "A"), { componentId: c1.id, pin: "2" }, "B")
    expect(found(two, "short").map((v) => [v.message, v.at, v.items])).toEqual([["Short between A, B (C1.1 touches C1.2)", { x: 0, y: 0 }, [`pad:${c1.id}:0`, `pad:${c1.id}:1`]]])
    const one = labelPin(labelPin(p, { componentId: c1.id, pin: "1" }, "A"), { componentId: c1.id, pin: "2" }, "A")
    expect(found(one, "short")).toEqual([])
  })

  it("never touch on the library's 5 mm electrolytic, whose footprinter pads did (KiCad's 1.6 mm lands)", () => {
    const fp = getFootprint("electrolytic_d5mm_p2mm")
    expect(fp.pads.map((q) => [q.pin, q.x, q.width, q.holeDiameter])).toEqual([
      ["1", -1, 1.6, 0.8],
      ["2", 1, 1.6, 0.8],
    ])
    // A pitch that leaves room keeps the footprinter's own, and so does a name that sets its pads.
    expect(getFootprint("electrolytic_d6.3mm_p2.5mm").pads.map((q) => q.width)).toEqual([2, 2])
    expect(getFootprint("electrolytic_d5mm_p2mm_id0.6mm_od1.2mm").pads.map((q) => q.width)).toEqual([1.2, 1.2])
  })
})

describe("run_checks", () => {
  it("says where each finding is and the trace or via it is about", () => {
    const routed = throughVias()
    const cut = { ...routed, traces: routed.traces.filter((t) => t.id !== "t2") }
    const out = runTool(cut, "run_checks", {})
    expect(out.result).toContain("- warning: Via on N is connected on top only (dangling) at (-2, 2) [via v1]")
    expect(out.result).toContain("- warning: Via on N is connected on top only (dangling) at (2, 2) [via v2]")
  })
})

describe("clear_routing takes up what it leaves leading nowhere", () => {
  it("by at: the rest of the branch, vias and traces, goes too, and the reply says so", () => {
    const out = runTool(throughVias(), "clear_routing", { at: [0, 2] })
    expect(out.isError, out.result).toBe(false)
    expect(out.result).toBe("Removed 1 trace(s) and 0 via(s) (t2). Also took up 2 trace(s) and 2 via(s) it left leading nowhere (t1, t3, v1, v2).")
    expect(out.project.traces).toEqual([])
    expect(out.project.vias).toEqual([])
  })

  it("never locked copper, nor copper of another net", () => {
    const { p, pad } = resistors({ x: -5, y: 0 }, { x: 5, y: 0 })
    const routed = throughVias(true)
    // A stub of A, R1.1's net, that dangles already and touches nothing that goes.
    const a = pad("R1", "1")
    const withStub = { ...routed, components: p.components, traces: [...routed.traces, tr("s1", [a, { x: a.x, y: -3 }])] }
    const out = runTool(withStub, "clear_routing", { ids: ["t2"] })
    expect(out.project.traces.map((t) => t.id).sort()).toEqual(["s1", "t3"])
    expect(out.project.vias).toEqual([])
    expect(found(out.project, "dangling-track").map((v) => v.items)).toEqual([["t:t3"], ["t:s1"]])
  })

  it("by ids: a trace that went on past a junction is cut back to it", () => {
    const { p, pad } = resistors({ x: -5, y: 0 }, { x: 5, y: 0 }, { x: 0, y: 8 })
    const a = pad("R1", "2")
    const b = pad("R2", "1")
    const c = pad("R3", "1")
    const routed = { ...p, traces: [tr("T", [a, { x: 0, y: 3 }, { x: 0, y: 6 }]), tr("U", [{ x: 0, y: 3 }, b]), tr("V", [{ x: 0, y: 6 }, c])] }
    expect(found(routed, ...DANGLING)).toEqual([])
    const out = runTool(routed, "clear_routing", { ids: ["V"] })
    expect(out.result).toContain("Also cut back 1 trace(s) to where they still touch their net (T).")
    expect(out.project.traces.find((t) => t.id === "T")!.points).toEqual([a, { x: 0, y: 3 }])
    expect(found(out.project, ...DANGLING)).toEqual([])
  })

  it("by refs and by nets the same way", () => {
    const byRef = runTool(throughVias(), "clear_routing", { refs: ["R1"] })
    expect(byRef.project.traces).toEqual([])
    expect(byRef.project.vias).toEqual([])
    expect(byRef.result).toContain("Also took up 2 trace(s) and 2 via(s)")
    const byNet = runTool(throughVias(true), "clear_routing", { nets: ["N"] })
    expect(byNet.project.traces.map((t) => t.id)).toEqual(["t3"])
  })
})

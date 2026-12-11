import { describe, expect, it } from "vitest"
import { pcbToolLabel } from "../src/ai/pcbTools"
import { runTool, toolPhase } from "../src/ai/tools"
import { addTrace, createProject } from "../src/model/ops"
import type { Project } from "../src/model/types"
import { getConnectivity, getPcbAnalysis } from "../src/store/analysis"

// What hand-routing a USB-C board through chat asked for (December 2026, 1,156 draw_trace calls, 22% refused):
// a via on its own (131 were drawn as a 0.6 mm stub ending on one), a via moved (312 draws came right after a delete), the copper read as
// numbers (via positions were read off pictures, and 22 clear_routing at calls missed), a clearance refusal that says how much is missing,
// a router that names what is in the way, and drill-hole refusals that name the holes.

/** Two terminal blocks of two 2.6 mm through-hole pads (1.3 mm drills), 7.5 mm apart, at x = -12 and 12: J1.1 and J2.1 on L1 (y = 3.75), J1.2 and J2.2 on L2 (y = -3.75). */
function board(): Project {
  const made = runTool(createProject("vias"), "create_part", {
    name: "TB2-7.5",
    description: "2-position PCB terminal block, 7.5 mm pitch",
    category: "Connectors",
    pins: [
      { number: "1", name: "1", kind: "passive" },
      { number: "2", name: "2", kind: "passive" },
    ],
    land: {
      pads: [
        { number: "1", x: 0, y: 0, shape: "circle", d: 2.6, drill: 1.3 },
        { number: "2", x: 0, y: -7.5, shape: "circle", d: 2.6, drill: 1.3 },
      ],
    },
  })
  const id = /part_id "([^"]+)"/.exec(made.result)![1]
  let p = made.project
  p = runTool(p, "add_component", { part_id: id, ref: "J1", x: 0, y: 0 }).project
  p = runTool(p, "add_component", { part_id: id, ref: "J2", x: 20, y: 0 }).project
  p = runTool(p, "connect", { pins: ["J1.1", "J2.1"], net_name: "L1" }).project
  p = runTool(p, "connect", { pins: ["J1.2", "J2.2"], net_name: "L2" }).project
  return { ...p, components: p.components.map((c) => ({ ...c, pcb: { ...c.pcb, x: c.ref === "J1" ? -12 : 12, y: 3.75, placed: true } })) }
}

/** The board with R1, an 0603 (0.8 mm pads, 1.65 mm apart), at (0, 8): R1.1 on L1, R1.2 on L2. */
function withResistor(): Project {
  let p = runTool(board(), "add_component", { part_id: "resistor", ref: "R1", x: 10, y: 0 }).project
  p = runTool(p, "connect", { pins: ["R1.1", "J1.1"], net_name: "L1" }).project
  p = runTool(p, "connect", { pins: ["R1.2", "J1.2"], net_name: "L2" }).project
  return { ...p, components: p.components.map((c) => (c.ref === "R1" ? { ...c, pcb: { ...c.pcb, x: 0, y: 8, rot: 0, placed: true } } : c)) }
}

const errors = (p: Project) => getPcbAnalysis(p).violations.filter((v) => v.severity === "error" && v.kind !== "unrouted")
const netId = (p: Project, name: string) => getConnectivity(p).nets.find((n) => n.name === name)!.id

describe("place_vias", () => {
  it("puts a via on a pour, on the pour's net and joined to it with no trace", () => {
    const poured = runTool(board(), "set_pour", { net: "L2", layer: "bottom" }).project
    const out = runTool(poured, "place_vias", { vias: [{ at: [0, -10] }] })
    expect(out.isError, out.result).toBe(false)
    expect(out.result).toMatch(/^Placed 1 via:\n\w+ at \(0, -10\), L2, 0\.6\/0\.3 mm, on the L2 pour on bottom\nL2 has /)
    const via = out.project.vias.at(-1)!
    expect(via).toMatchObject({ x: 0, y: -10, diameter: 0.6, drill: 0.3, routedNet: "L2" })
    const a = getPcbAnalysis(out.project)
    expect(a.viaNet.get(via.id)).toBe(netId(out.project, "L2"))
    expect(a.violations.filter((v) => v.kind === "floating-copper")).toEqual([])
    expect(errors(out.project)).toEqual([])
  })

  it("takes the net of a trace it sits on, or the one given on no copper, and refuses one on no copper and no net", () => {
    const drawn = runTool(board(), "draw_trace", { from: "J1.1", points: [0, 3.75] }).project
    const out = runTool(drawn, "place_vias", { vias: [{ at: { x: -5, y: 3.75 } }, { at: [0, -12] }], net: "L2" })
    // The first is on L1's trace, which is not L2: refused; the second on no copper takes L2.
    expect(out.isError, out.result).toBe(false)
    expect(out.result).toMatch(/at \(0, -12\), L2, 0\.6\/0\.3 mm, on no copper yet: draw_trace from it/)
    expect(out.result).toMatch(/Not placed: \(-5, 3\.75\) is on a L1 trace on top \(id \w+\), of L1, not L2/)
    const onTrace = runTool(drawn, "place_vias", { vias: [{ at: [-5, 3.75] }] })
    expect(onTrace.result).toMatch(/at \(-5, 3\.75\), L1, 0\.6\/0\.3 mm, on a L1 trace on top \(id \w+\)/)
    expect(getPcbAnalysis(onTrace.project).viaNet.get(onTrace.project.vias.at(-1)!.id)).toBe(netId(drawn, "L1"))
    const none = runTool(board(), "place_vias", { vias: [{ at: [0, -12] }] })
    expect(none.isError).toBe(true)
    expect(none.result).toContain("(0, -12) is on no copper: give net, or put it on a pad, trace or pour of its net")
  })

  it("puts a via in a pin's pad only where the rules allow via-in-pad, and never in a through-hole pin", () => {
    const p = withResistor()
    const refused = runTool(p, "place_vias", { vias: [{ pin: "R1.1" }] })
    expect(refused.isError).toBe(true)
    expect(refused.result).toContain("R1.1: a via in a pad needs via-in-pad, which the design rules don't allow")
    const allowed = { ...p, rules: { ...p.rules, viaInPad: true } }
    const out = runTool(allowed, "place_vias", { vias: [{ pin: "R1.1" }] })
    expect(out.isError, out.result).toBe(false)
    expect(out.result).toMatch(/at \(-0\.825, 8\) \(R1\.1\), L1, 0\.6\/0\.3 mm, in R1\.1's pad/)
    expect(errors(out.project)).toEqual([])
    expect(runTool(allowed, "place_vias", { vias: [{ pin: "J1.1" }] }).result).toContain("J1.1 is a through-hole pin: its pad is on every layer already")
    // "Add a via to the centre of C1.2" was refused by draw_trace as "Those points make no trace" (December 2026).
    expect(runTool(p, "draw_trace", { net: "L1", points: [-12, 3.75, -12, 3.75] }).result).toContain("place_vias puts a via on its own")
  })

  it("places the clear ones, refuses the others naming what is in the way, and with snap_mm moves one to the nearest clear spot", () => {
    // An L2 trace on top at y = -6; a via of L1 at y = -6.6 comes 0.175 mm from it (0.3 + 0.125 = 0.425 between centre and edge).
    const under = runTool(board(), "draw_trace", { from: "J1.2", points: [-12, -6, 0, -6] }).project
    const out = runTool(under, "place_vias", { vias: [{ at: [-5, -6.6] }, { at: [5, -12] }], net: "L1" })
    expect(out.isError, out.result).toBe(false)
    expect(out.project.vias).toHaveLength(1)
    expect(out.result).toMatch(/Not placed: \(-5, -6\.6\): Clearance 0\.175 mm < 0\.2 mm .* It comes 0\.175 mm from a L2 trace on top near \(-5, -6\) \(id \w+\) \(clearance 0\.2, 0\.025 short\)\. snap_mm moves it/)
    const snapped = runTool(under, "place_vias", { vias: [{ at: [-5, -6.6] }], net: "L1", snap_mm: 0.5 })
    expect(snapped.isError, snapped.result).toBe(false)
    expect(snapped.result).toMatch(/at \(-5, -6\.65\), L1, .*; moved 0\.05 mm from \(-5, -6\.6\), the nearest clear spot/)
    expect(errors(snapped.project)).toEqual([])
    const none = runTool(under, "place_vias", { vias: [{ at: [-5, -6.35] }], net: "L1", snap_mm: 0.1 })
    expect(none.isError).toBe(true)
    expect(none.result).toContain("No clear spot on the same copper within 0.1 mm")
  })

  it("names the hole a via's drill comes too close to, and where", () => {
    const poured = runTool(board(), "set_pour", { net: "L2", layer: "bottom" }).project
    const first = runTool(poured, "place_vias", { vias: [{ at: [0, -10] }] }).project
    const id = first.vias.at(-1)!.id
    const out = runTool(first, "place_vias", { vias: [{ at: [0.5, -10] }] })
    expect(out.isError).toBe(true)
    expect(out.result).toContain(`Its hole, at (0.5, -10), is 0.200 mm from via ${id}'s hole at (0, -10) (holes keep 0.25 mm apart).`)
    expect(out.result).not.toContain("Holes 0.20 mm apart")
    // draw_trace's via at its end says the same of its hole.
    const one = runTool(board(), "draw_trace", { from: "J1.1", points: [0, 3.75], via_at_end: true }).project
    const two = runTool(one, "draw_trace", { from: "J2.1", points: [0.5, 3.75], via_at_end: true })
    expect(two.isError).toBe(true)
    expect(two.result).toContain(`The hole of the via at its end, at (0.5, 3.75), is 0.200 mm from via ${one.vias[0].id}'s hole at (0, 3.75) (holes keep 0.25 mm apart).`)
  })

  it("makes a blind via on a board with inner layers, and is labelled for Sakura", () => {
    const four = runTool(board(), "set_board", { copper_layers: 4 }).project
    const drawn = runTool(four, "draw_trace", { from: "J1.1", points: [0, 3.75] }).project
    const out = runTool(drawn, "place_vias", { vias: [{ at: [-5, 3.75] }], layers: ["top", "in1"] })
    expect(out.isError, out.result).toBe(false)
    expect(out.project.vias.at(-1)).toMatchObject({ kind: "blind", from: "top", to: "in1" })
    expect(out.result).toContain("blind top to in1")
    expect(runTool(drawn, "place_vias", { vias: [{ at: [-5, 3.75] }], layers: ["top"] }).result).toContain("layers is two of top, in1, in2, bottom")
    expect(pcbToolLabel("place_vias", { vias: [{}, {}] })).toBe("Placing 2 vias")
    expect(toolPhase("move_via")).toBe("Routing")
  })
})

describe("move_via", () => {
  it("moves a via and drags the ends of the traces on it along", () => {
    const drawn = runTool(board(), "draw_trace", { from: "J1.1", points: [0, 3.75], via_at_end: true }).project
    const via = drawn.vias[0]
    const out = runTool(drawn, "move_via", { id: via.id, by: [0, 2] })
    expect(out.isError, out.result).toBe(false)
    expect(out.result).toMatch(new RegExp(`^Moved via ${via.id} from \\(0, 3\\.75\\) to \\(0, 5\\.75\\), with the trace on it \\(\\w+\\)\\. L1 has 1 open connection\\(s\\) left\\.`))
    expect(out.project.vias[0]).toMatchObject({ x: 0, y: 5.75 })
    expect(out.project.traces[0].points.at(-1)).toEqual({ x: 0, y: 5.75 })
    expect(errors(out.project)).toEqual([])
    expect(runTool(drawn, "move_via", { via: via.id, at: [0, 6] }).project.vias[0]).toMatchObject({ x: 0, y: 6 })
  })

  it("refuses a move onto other copper, naming it, and changes nothing", () => {
    const drawn = runTool(board(), "draw_trace", { from: "J1.1", points: [0, 3.75], via_at_end: true }).project
    const out = runTool(drawn, "move_via", { id: drawn.vias[0].id, to: [10.5, -3.75] })
    expect(out.isError).toBe(true)
    expect(out.result).toMatch(/^Error: Not moved to \(10\.5, -3\.75\): .*In the way: the via crosses J2\.2's pad \(L2\) at \(12, -3\.75\)/)
    expect(out.project).toBe(drawn)
    expect(runTool(drawn, "move_via", { id: "nope", to: [0, 0] }).result).toContain("No via with id nope")
    expect(runTool(drawn, "move_via", { id: drawn.vias[0].id }).result).toContain("Give to (x, y in mm) or by (dx, dy)")
  })
})

describe("get_design copper", () => {
  function routed(): Project {
    let p = runTool(board(), "draw_trace", { from: "J1.1", points: [-6, 3.75], via_at_end: true }).project
    p = runTool(p, "draw_trace", { from: "J2.2", points: [6, -3.75], layer: "bottom", width: 0.5 }).project
    return p
  }

  it("is left out of the answer unless asked for", () => {
    const design = JSON.parse(runTool(routed(), "get_design", {}).result)
    expect(design.copper).toBeUndefined()
    expect(design.components).toHaveLength(2)
  })

  it("lists every trace and via as numbers, by net and by region", () => {
    const p = routed()
    const out = runTool(p, "get_design", { copper: true })
    expect(out.isError, out.result).toBe(false)
    const read = JSON.parse(out.result)
    expect(read.components).toBeUndefined()
    expect(read.copper.traces).toEqual([
      { id: p.traces[0].id, net: "L1", layer: "top", width: 0.25, points: [[-12, 3.75], [-6, 3.75]] },
      { id: p.traces[1].id, net: "L2", layer: "bottom", width: 0.5, points: [[12, -3.75], [6, -3.75]] },
    ])
    expect(read.copper.vias).toEqual([{ id: p.vias[0].id, net: "L1", x: -6, y: 3.75, diameter: 0.6, drill: 0.3 }])
    expect(JSON.parse(runTool(p, "get_design", { nets: ["L2"] }).result).copper).toEqual({ traces: [read.copper.traces[1]], vias: [] })
    expect(JSON.parse(runTool(p, "get_design", { copper: true, region: [-7, 3, -5, 5] }).result).copper).toEqual({ traces: [read.copper.traces[0]], vias: read.copper.vias })
    expect(JSON.parse(runTool(p, "get_design", { net: "L9" }).result).copper_notes).toBe("No net named L9.")
    expect(runTool(p, "get_design", { copper: true, region: [1, 2] }).result).toContain("region is min_x, min_y, max_x, max_y in mm")
  })

  it("with refs, gives the parts and the copper around them", () => {
    const p = routed()
    const read = JSON.parse(runTool(p, "get_design", { refs: ["J1"], copper: true }).result)
    expect(read.components.map((c: { ref: string }) => c.ref)).toEqual(["J1"])
    expect(read.copper.traces.map((t: { id: string }) => t.id)).toEqual([p.traces[0].id])
    expect(read.copper.vias).toEqual([])
  })
})

describe("refusals that say how far and what is in the way", () => {
  it("print a clearance gap to three decimals, how much is missing, and the stretch that comes close", () => {
    // From J2.1 left and down to 1.593 mm from J2.2's centre: its 0.25 mm trace's edge is 0.168 mm from the pad.
    const out = runTool(board(), "draw_trace", { from: "J2.1", points: [10.407, 3.75, 10.407, -3.75] })
    expect(out.isError).toBe(true)
    expect(out.result).toContain("its stretch from (10.407, 3.75) to (10.407, -3.75) comes 0.168 mm from J2.2's pad (L2) at (12, -3.75) (clearance 0.2, 0.032 short)")
    expect(out.result).not.toContain("The router found no way")
  })

  it("name what stands between the ends, with ids and layers, when the router finds no way", () => {
    // J2.1 boxed in by an L2 ring on both layers, tied to J2.2.
    let p = board()
    const ring = [
      { x: 9.5, y: 1.25 },
      { x: 14.5, y: 1.25 },
      { x: 14.5, y: 6.25 },
      { x: 9.5, y: 6.25 },
      { x: 9.5, y: 1.25 },
    ]
    for (const layer of ["top", "bottom"] as const) {
      p = addTrace(p, { layer, width: 0.25, points: ring }).project
      p = addTrace(p, { layer, width: 0.25, points: [{ x: 12, y: 1.25 }, { x: 12, y: -3.75 }] }).project
    }
    const [top, , bottom] = p.traces
    const routedOnly = runTool(p, "draw_trace", { from: "J1.1", to: "J2.1", route: true })
    expect(routedOnly.isError).toBe(true)
    expect(routedOnly.result).toContain(
      `The router found no way between J1.1 and J2.1 at 0.25 mm that keeps every clearance. On the straight line between them, nearest (-12, 3.75) first: on top, crosses a L2 trace near (9.5, 3.75) (id ${top.id}); on bottom, crosses a L2 trace near (9.5, 3.75) (id ${bottom.id}).`,
    )
    const straight = runTool(p, "draw_trace", { from: "J1.1", to: "J2.1" })
    expect(straight.isError).toBe(true)
    expect(straight.result).toContain(`In the way, in order along it: crosses a L2 trace near (9.5, 3.75) (id ${top.id})`)
    expect(straight.result).toContain(`The router found no way round at 0.25 mm either. On the straight line between them (besides top), nearest (-12, 3.75) first: on bottom, crosses a L2 trace near (9.5, 3.75) (id ${bottom.id}).`)
  })
})

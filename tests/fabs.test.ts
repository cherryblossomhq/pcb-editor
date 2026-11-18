import { describe, expect, it } from "vitest"
import { runTool } from "../src/ai/tools"
import { fabricationNotes } from "../src/export/notes"
import { boardFinish } from "../src/model/board"
import { applyFab, boardFab, fabIssues, FABS, findFab, forgetFab, refitFab, rulesMatchFab } from "../src/model/fabs"
import { setCopperLayerCount } from "../src/model/layerOps"
import { createProject } from "../src/model/ops"
import { parseProjectFile, serializeProject } from "../src/model/projectFile"
import { boardStackup } from "../src/model/rules"
import { copperLayers } from "../src/model/stack"
import type { Project } from "../src/model/types"

// Manufacturer profiles: one step makes the board for a fab (its stackup, thickness, copper, finish, colours and limits), and the board then
// says what no longer matches it.

const applied = (p: Project, id: string, stackup?: string) => {
  const res = applyFab(p, id, { stackup })
  if ("error" in res) throw new Error(res.error)
  return res.project
}
const layered = (n: number) => setCopperLayerCount(createProject("t"), n).project
const total = (p: Project) => boardStackup(p.board).reduce((t, l) => t + (l.thickness ?? 0), 0)

describe("the profiles", () => {
  it("every stackup has the copper of its layer count, adds up to its thickness, and every limit is a positive length", () => {
    for (const fab of FABS) {
      for (const n of fab.layers) {
        const stackups = fab.stackups(n)
        expect(stackups.length, `${fab.name} ${n} layers`).toBeGreaterThan(0)
        const limits = fab.limits(n)
        for (const v of Object.values(limits)) expect(v).toBeGreaterThan(0)
        expect(limits.minClearance).toBeLessThanOrEqual(limits.clearance)
        // The fab's own via passes its own ring.
        expect((limits.minViaDiameter - limits.minDrill) / 2).toBeGreaterThanOrEqual(limits.minAnnularRing - 1e-9)
        for (const s of stackups) {
          expect(s.layers).toBe(n)
          const p = applied(layered(n), fab.id, s.id)
          const rows = p.board.stack!.rows!
          expect(rows.filter((r) => r.type === "copper").map((r) => r.name)).toEqual(copperLayers(p.board).map((l) => (l === "top" ? "F.Cu" : l === "bottom" ? "B.Cu" : `In${l.slice(2)}.Cu`)))
          // Published stackups add up to within a few percent of the nominal finished thickness (the fabs' own sums do).
          expect(Math.abs(total(p) - p.board.thickness) / p.board.thickness, `${s.id}: ${total(p)}`).toBeLessThan(0.06)
          expect(fabIssues(p), s.id).toEqual([])
        }
      }
    }
  })

  it("finds a fab by its id or its name", () => {
    expect(findFab("jlcpcb")?.name).toBe("JLCPCB")
    expect(findFab("OSH Park")?.id).toBe("oshpark")
    expect(findFab("nope")).toBeUndefined()
  })
})

describe("applying a fab", () => {
  it("JLCPCB on a two-layer board: its limits in the rules, a stackup for the board's thickness, and the working sizes grown to meet them", () => {
    const p0 = createProject("t")
    const p = applied({ ...p0, board: { ...p0.board, thickness: 1 }, rules: { ...p0.rules, viaDiameter: 0.4, viaDrill: 0.2, preferredWidths: [0.08, 0.15, 0.3] } }, "jlcpcb")
    expect(p.board.fab).toEqual({ id: "jlcpcb", stackup: "JLC FR-4 2 layer" })
    expect(p.board.thickness).toBe(1)
    expect(Math.abs(total(p) - 1)).toBeLessThan(1e-3)
    expect(p.rules).toMatchObject({ minTraceWidth: 0.1, clearance: 0.15, minClearance: 0.1, minDrill: 0.3, minViaDiameter: 0.45, minAnnularRing: 0.075, holeClearance: 0.2, edgeClearance: 0.4 })
    expect(p.rules.viaDrill).toBe(0.3)
    expect(p.rules.viaDiameter).toBe(0.45)
    expect(p.rules.preferredWidths).toEqual([0.15, 0.3])
    expect(rulesMatchFab(p.rules, findFab("jlcpcb")!, 2)).toBe(true)
  })

  it("JLCPCB on four layers takes JLC04161H-7628 by default, or the stackup asked for", () => {
    const p = applied(layered(4), "jlcpcb")
    expect(p.board.fab?.stackup).toBe("JLC04161H-7628")
    expect(p.board.thickness).toBe(1.6)
    const dielectrics = p.board.stack!.rows!.filter((r) => r.type === "prepreg" || r.type === "core")
    expect(dielectrics.map((r) => [r.type, r.thickness, r.epsilonR])).toEqual([
      ["prepreg", 0.2104, 4.4],
      ["core", 1.065, 4.6],
      ["prepreg", 0.2104, 4.4],
    ])
    expect(applied(p, "jlcpcb", "jlc04161h-3313").board.fab?.stackup).toBe("JLC04161H-3313")
    const bad = applyFab(p, "jlcpcb", { stackup: "JLC06161H-3313" })
    expect("error" in bad && bad.error).toContain("JLC04161H-7628")
  })

  it("OSH Park makes ENIG boards with purple mask, and its own limits per layer count", () => {
    const p = applied(createProject("t"), "oshpark")
    expect(boardFinish(p.board)).toBe("enig")
    expect(applied({ ...p, board: { ...p.board, finish: "hasl" } }, "oshpark").board.finish).toBe("enig")
    expect(p.board.maskColor).toBe(findFab("oshpark")!.maskColor)
    expect(p.rules.minTraceWidth).toBeCloseTo(0.1524)
    const four = applied(layered(4), "oshpark")
    expect(four.rules.minTraceWidth).toBeCloseTo(0.127)
    const thin = applied(p, "oshpark", "OSH Park 2oz 0.8mm")
    expect([thin.board.thickness, thin.board.copperWeight]).toEqual([0.8, 2])
  })

  it("refuses a layer count the profile has no stackup for, and a fab it doesn't know", () => {
    const res = applyFab(layered(8), "jlcpcb")
    expect("error" in res && res.error).toMatch(/2, 4 and 6 copper layers.*has 8/)
    const none = applyFab(createProject("t"), "acme")
    expect("error" in none && none.error).toContain("jlcpcb")
  })

  it("keeps the corner mounting holes clear of the fab's edge clearance", () => {
    const p0 = createProject("t")
    const p = applied({ ...p0, board: { ...p0.board, mountingHoles: { drill: 3.2, diameter: 6, inset: 3 } } }, "oshpark")
    expect(p.board.mountingHoles!.inset - 3).toBeGreaterThanOrEqual(p.rules.edgeClearance - 1e-9)
  })
})

describe("what no longer matches", () => {
  it("names a rule below the fab's, a stackup changed by hand, a finish and a thickness it doesn't make", () => {
    let p = applied(layered(4), "jlcpcb")
    p = { ...p, rules: { ...p.rules, clearance: 0.12, minClearance: 0.08 } }
    p = { ...p, board: { ...p.board, thickness: 1.2, stack: { ...p.board.stack!, rows: p.board.stack!.rows!.map((r) => (r.name === "dielectric 2" ? { ...r, thickness: 0.8 } : r)) } } }
    const issues = fabIssues(p)
    expect(issues.join("\n")).toMatch(/copper clearance is 0\.12 mm, below JLCPCB's 0\.15 mm/)
    expect(issues.join("\n")).toMatch(/minimum clearance is 0\.08 mm/)
    expect(issues.join("\n")).toMatch(/JLC04161H-7628 is 1\.6 mm thick, and the board is set to 1\.2 mm/)
    expect(issues.join("\n")).toMatch(/no longer JLC04161H-7628/)
    expect(fabIssues({ ...applied(createProject("t"), "oshpark"), board: { ...applied(createProject("t"), "oshpark").board, finish: "hasl" } }).join()).toMatch(/offers ENIG only/)
  })

  it("a stricter rule is fine, and the stackup still matches after a save and a load", () => {
    const p = applied(layered(6), "jlcpcb")
    expect(fabIssues({ ...p, rules: { ...p.rules, clearance: 0.3 } })).toEqual([])
    const back = parseProjectFile(serializeProject(p), { id: "x" })
    expect(back.board.fab).toEqual(p.board.fab)
    expect(fabIssues(back)).toEqual([])
  })

  it("a board with no fab has nothing to match; forgetting the fab keeps the stackup and rules", () => {
    expect(fabIssues(createProject("t"))).toEqual([])
    const p = applied(layered(4), "jlcpcb")
    const forgot = forgetFab(p)
    expect(forgot.board.fab).toBeUndefined()
    expect(forgot.board.stack!.rows).toEqual(p.board.stack!.rows)
    expect(forgot.rules).toEqual(p.rules)
  })
})

describe("changing the layer count of a board made for a fab", () => {
  it("takes the fab's default stackup for the new count, and its limits when the rules were the fab's", () => {
    const p = applied(createProject("t"), "oshpark")
    const four = refitFab(setCopperLayerCount(p, 4).project, 2)
    expect(four.board.fab).toEqual({ id: "oshpark", stackup: "OSH Park 4 layer" })
    expect(four.rules.minTraceWidth).toBeCloseTo(0.127)
    expect(fabIssues(four)).toEqual([])
  })

  it("leaves rules changed by hand as they are", () => {
    const p = applied(createProject("t"), "oshpark")
    const own = { ...p, rules: { ...p.rules, clearance: 0.3 } }
    const four = refitFab(setCopperLayerCount(own, 4).project, 2)
    expect(four.rules.clearance).toBe(0.3)
    expect(four.board.fab?.stackup).toBe("OSH Park 4 layer")
  })
})

describe("set_board fab", () => {
  it("makes the board for a fab, and get_design reports it with its other stackups", () => {
    const out = runTool(layered(4), "set_board", { fab: "jlcpcb", fab_stackup: "JLC04161H-1080" })
    expect(out.isError).toBe(false)
    expect(out.result).toContain("JLCPCB's JLC04161H-1080 stackup")
    expect(out.result).toContain("run_checks")
    const board = JSON.parse(runTool(out.project, "get_design", {}).result).board_mm
    expect(board.fab).toBe("jlcpcb")
    expect(board.fab_stackup).toBe("JLC04161H-1080")
    expect(board.fab_stackups).toContain("JLC04161H-7628")
    expect(board.fab_issues).toBeUndefined()
  })

  it("the fields given with it win, and the reply says what no longer matches", () => {
    const out = runTool(layered(4), "set_board", { fab: "jlcpcb", thickness: 1.2 })
    expect(out.project.board.thickness).toBe(1.2)
    expect(out.result).toContain("no longer matches its fab")
    expect(JSON.parse(runTool(out.project, "get_design", {}).result).board_mm.fab_issues.join()).toContain("1.2 mm")
  })

  it("copper_layers with a fab set takes the fab's stackup for the new count", () => {
    const p = runTool(createProject("t"), "set_board", { fab: "jlcpcb" }).project
    const out = runTool(p, "set_board", { copper_layers: 6 })
    expect(out.project.board.fab?.stackup).toBe("JLC06161H-3313")
    expect(out.result).toContain("JLC06161H-3313")
  })

  it("refuses an unknown stackup, a stackup with no fab, and none forgets the fab", () => {
    expect(runTool(createProject("t"), "set_board", { fab: "oshpark", fab_stackup: "nope" }).isError).toBe(true)
    expect(runTool(createProject("t"), "set_board", { fab_stackup: "JLC04161H-7628" }).isError).toBe(true)
    const p = runTool(createProject("t"), "set_board", { fab: "oshpark" }).project
    const none = runTool(p, "set_board", { fab: "none" }).project
    expect(boardFab(none.board)).toBeNull()
    expect(none.rules).toEqual(p.rules)
  })

  it("the fabrication notes name the fab and its stackup", () => {
    const p = runTool(layered(4), "set_board", { fab: "jlcpcb" }).project
    expect(fabricationNotes(p, [], [])).toContain("Made for          JLCPCB, stackup JLC04161H-7628")
  })
})

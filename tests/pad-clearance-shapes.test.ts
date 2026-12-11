import { describe, expect, it } from "vitest"
import { computeConnectivity } from "../src/model/connectivity"
import type { WorldPad } from "../src/model/instances"
import { mountingHoles } from "../src/model/board"
import { addComponent, createProject, labelPin, resolvePinSpec, updateComponent } from "../src/model/ops"
import { padBox } from "../src/model/padDistance"
import { analyzePcb, itemDistance, type CopperItem } from "../src/model/pcb"
import type { Project } from "../src/model/types"

// Pads are measured on their real outlines: a round or pill pad against a rectangular one used to be measured box to box, so a round
// mounting hole more than the clearance from a square pad across the diagonal was reported closer than it (reported by a user, December 2026).

const pad = (shape: WorldPad["shape"], x: number, y: number, width: number, height: number): CopperItem => {
  const p: WorldPad = { componentId: `c-${x}-${y}`, pin: null, padNumber: null, shape, x, y, width, height, layers: ["top"] }
  return { kind: "pad", id: `pad:${x}:${y}`, pad: p, netId: null, layers: ["top"], box: padBox(p) }
}

describe("the distance between two pads", () => {
  it("is a circle's own, not its box's, against a rectangle across the diagonal", () => {
    // A 6 mm circle at the origin and a 1 mm square whose nearest corner is 3.5 mm away along the diagonal: 0.5 mm apart, where the boxes overlap.
    const a = 3.5 / Math.SQRT2
    const d = itemDistance(pad("circle", 0, 0, 6, 6), pad("rect", a + 0.5, a + 0.5, 1, 1))
    expect(d).toBeCloseTo(0.5, 6)
  })

  it("is a pill's own against a rectangle", () => {
    // A 4 by 2 mm pill (its ends round, radius 1, centred 1 mm either side) and a square off its end along the diagonal.
    const a = 1.3 / Math.SQRT2
    const d = itemDistance(pad("pill", 0, 0, 4, 2), pad("rect", 1 + a + 0.5, a + 0.5, 1, 1))
    expect(d).toBeCloseTo(0.3, 6)
  })

  it("is still the boxes' gap for two rectangles", () => {
    expect(itemDistance(pad("rect", 0, 0, 2, 2), pad("rect", 3, 4, 2, 2))).toBeCloseTo(Math.hypot(1, 2), 6)
  })
})

/** A board with M3 corner holes (a 6 mm ring) and a 0603 resistor whose left pad's bottom-left corner is `a` mm right of and above the bottom-left hole's centre. */
function besideHole(a: number): Project {
  let p = createProject("hole")
  p = { ...p, board: { ...p.board, mountingHoles: { drill: 3.2, diameter: 6, inset: 3.5 } } }
  p = addComponent(p, "resistor", { ref: "R1", sch: { x: 0, y: 0, rot: 0 } }).project
  for (const [pin, net] of [["R1.1", "A"], ["R1.2", "B"]]) p = labelPin(p, resolvePinSpec(p, pin)!, net)
  const hole = mountingHoles(p.board).find((h) => h.id === "mh-bl")!
  // The 0603's left pad is 0.8 by 0.95 mm, 0.825 mm left of the part's origin: its bottom-left corner goes to the hole's centre plus (a, a).
  return updateComponent(p, p.components[0].id, { pcb: { x: hole.x + a + 0.825 + 0.4, y: hole.y + a + 0.475, rot: 0, side: "top", placed: true } })
}

const clearanceErrors = (p: Project) =>
  analyzePcb(p, computeConnectivity(p))
    .violations.filter((v) => v.kind === "clearance")
    .map((v) => v.message)

describe("a round mounting hole beside a square pad", () => {
  it("passes when the ring is more than the clearance from the pad's corner, though its box is not", () => {
    // The ring's box is 0.1 mm from the pad, under the 0.2 mm clearance; the ring itself is 3.1 * sqrt(2) - 3 = 1.38 mm from the corner.
    const p = besideHole(3.1)
    expect(p.rules.clearance).toBe(0.2)
    expect(clearanceErrors(p)).toEqual([])
  })

  it("is reported at its real gap when it is closer, and not taken as touching the pad", () => {
    // 0.1 mm from the corner along the diagonal, where the boxes overlap: the old measure joined the hole's ring to R1.1 and said nothing.
    const p = besideHole(3.1 / Math.SQRT2)
    expect(clearanceErrors(p)).toEqual([expect.stringMatching(/^Clearance 0\.1\d* mm < 0\.2 mm between (a mounting hole and R1\.1|R1\.1 and a mounting hole)$/)])
  })
})

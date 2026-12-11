import { describe, expect, it } from "vitest"
import { pcbPads } from "../src/model/instances"
import { addComponent, autoPlacePcb, createProject, labelPin, resolvePinSpec, updateComponent } from "../src/model/ops"
import { SUPPORT_FAR_MM, supportGaps } from "../src/model/supportParts"
import type { Project } from "../src/model/types"

/** A USB-C receptacle with its CC1 pull-down, and a header driving a transistor through a base resistor, placed on the board. */
function board(): Project {
  let p = createProject("t")
  const add = (partId: string, x: number) => {
    const r = addComponent(p, partId, { sch: { x, y: 0, rot: 0 } })
    p = r.project
    return r.component.ref
  }
  const net = (name: string, ...pins: string[]) => {
    for (const spec of pins) p = labelPin(p, resolvePinSpec(p, spec)!, name)
  }
  add("usb_c", 0)
  add("resistor", 5)
  add("header_1x3", 10)
  add("resistor", 15)
  add("npn", 20)
  net("CC1", "J1.CC1", "R1.1")
  net("GND", "R1.2", "J1.GND", "J2.3", "Q1.E")
  net("IN1", "J2.1", "R2.1")
  net("BASE", "R2.2", "Q1.B")
  return autoPlacePcb(p)
}

const ref = (p: Project, r: string) => p.components.find((c) => c.ref === r)!

describe("parts that serve one pin", () => {
  it("names a pull-down left away from the pin it serves, and not one beside it", () => {
    const p = board()
    const j1 = ref(p, "J1")
    const cc1 = pcbPads(j1).find((pad) => pad.pin === "A5")!
    const near = updateComponent(p, ref(p, "R1").id, { pcb: { x: cc1.x, y: cc1.y - 3 } })
    expect(supportGaps(near).map((g) => g.ref)).not.toContain("R1")
    const far = updateComponent(p, ref(p, "R1").id, { pcb: { x: j1.pcb.x + 25, y: j1.pcb.y + 20 } })
    const gaps = supportGaps(far)
    expect(gaps.map((g) => `${g.ref} ${g.serves}`)).toContain("R1 J1.CC1")
    expect(gaps.find((g) => g.ref === "R1")!.gap).toBeGreaterThan(SUPPORT_FAR_MM)
  })

  it("leaves out a series part, whose end is a choice, and parts not asked about", () => {
    const p = board()
    const q1 = ref(p, "Q1")
    const far = updateComponent(p, ref(p, "R2").id, { pcb: { x: q1.pcb.x + 30, y: q1.pcb.y + 25 } })
    expect(supportGaps(far).map((g) => g.ref)).not.toContain("R2")
    const r1 = ref(p, "R1")
    const moved = updateComponent(p, r1.id, { pcb: { x: r1.pcb.x + 30, y: r1.pcb.y + 25 } })
    expect(supportGaps(moved, new Set([ref(p, "R2").id]))).toEqual([])
  })
})

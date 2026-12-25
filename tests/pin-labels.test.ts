import { describe, expect, it } from "vitest"
import { runTool } from "../src/ai/tools"
import { kicadFiles } from "../src/export/kicad"
import { boxesOverlap } from "../src/lib/geometry"
import { computeConnectivity } from "../src/model/connectivity"
import { pcbPads } from "../src/model/instances"
import { createProject } from "../src/model/ops"
import { padBox } from "../src/model/padDistance"
import { analyzePcb } from "../src/model/pcb"
import { crowdedPinLabels, settlePinLabels } from "../src/model/pinLabels"
import { parseProjectFile, serializeProject } from "../src/model/projectFile"
import { getDesignators } from "../src/model/silk"
import { layerText, worldTexts } from "../src/model/texts"
import type { Project } from "../src/model/types"

// Labels typed onto the board stayed behind each time its parts were laid out again (December 2026): a pin label belongs to its part.

const run = (p: Project, name: string, input: unknown) => {
  const out = runTool(p, name, input)
  expect(out.isError, out.result).toBe(false)
  return out
}

/** Two pin headers and a few resistors on a 50 x 40 mm board. */
function board(): Project {
  let p = createProject("Labels")
  for (const [ref, n] of [["J1", 4], ["J2", 3]] as const) {
    const made = run(p, "create_part", {
      name: `HDR-1x${n}`,
      description: `1x${n} pin header`,
      category: "Connectors",
      pins: Array.from({ length: n }, (_, i) => ({ number: String(i + 1), name: String(i + 1), kind: "passive" })),
      land: { pads: Array.from({ length: n }, (_, i) => ({ number: String(i + 1), x: i * 2.54, y: 0, shape: "circle", d: 1.7, drill: 1 })) },
    })
    p = run(made.project, "add_component", { part_id: /part_id "([^"]+)"/.exec(made.result)![1], ref, x: n * 4, y: 0 }).project
  }
  for (let i = 1; i <= 6; i++) p = run(p, "add_component", { part_id: "resistor", ref: `R${i}`, x: i * 3, y: 8 }).project
  return run(p, "layout_pcb", {}).project
}

const LABELS = { "J1.1": "+12V", "J1.2": "GND", "J1.3": "SDA", "J1.4": "SCL", "J2.1": "3V3", "J2.2": "PULSE", "J2.3": "GND" }
const part = (p: Project, ref: string) => p.components.find((c) => c.ref === ref)!
const labelBoxes = (p: Project) =>
  worldTexts(p).flatMap((wt) => {
    const pin = "pin" in wt.source ? wt.source.pin : undefined
    return pin === undefined ? [] : [{ ref: wt.component!.ref, pin, text: wt.content, box: layerText(p, wt)!.box! }]
  })

/** Every label is there, clear of every pad and of the others, and nearer its own pin than any other of its part. */
function expectReadable(p: Project) {
  const labels = labelBoxes(p)
  expect(Object.fromEntries(labels.map((l) => [`${l.ref}.${l.pin}`, l.text]))).toEqual(LABELS)
  const pads = p.components.flatMap((c) => pcbPads(c))
  for (const l of labels) {
    expect(pads.some((pad) => boxesOverlap(padBox(pad), l.box)), `${l.ref}.${l.pin} on a pad`).toBe(false)
    expect(labels.some((o) => o !== l && boxesOverlap(o.box, l.box)), `${l.ref}.${l.pin} on another label`).toBe(false)
    const far = (pad: { x: number; y: number }) => Math.hypot((l.box.minX + l.box.maxX) / 2 - pad.x, (l.box.minY + l.box.maxY) / 2 - pad.y)
    const nearest = pcbPads(part(p, l.ref)).reduce((a, b) => (far(b) < far(a) ? b : a))
    expect(nearest.pin).toBe(l.pin)
  }
  expect(analyzePcb(p, computeConnectivity(p)).violations.filter((v) => v.kind === "silk-over-copper")).toEqual([])
}

describe("pin labels", () => {
  it("labels every connector in one call, clear of pads and of each other, leaving designators to the editor", () => {
    const out = run(board(), "pcb_text", { pins: LABELS })
    expect(out.result).toContain("1 +12V, 2 GND, 3 SDA, 4 SCL")
    expectReadable(out.project)
    expect(getDesignators(out.project).has(part(out.project, "J1").id)).toBe(true)
    expect(JSON.parse(run(out.project, "get_design", {}).result).texts).toMatchObject({ pin_labels: LABELS, parts_with_text: 0, designators_hidden: 0 })
  })

  it("keeps them beside their pins through a turn, a flip, a relayout and a smaller board", () => {
    let p = run(board(), "pcb_text", { pins: LABELS }).project
    for (const [name, input] of [
      ["place_parts", { placements: [{ ref: "J1", x: 0, y: 0, rotation: 90 }] }],
      ["place_parts", { placements: [{ ref: "J1", rotation: 180 }] }],
      ["place_parts", { placements: [{ ref: "J2", x: 12, y: -12, side: "bottom" }] }],
      ["layout_pcb", { relayout_all: true }],
      ["set_board", { width: 40, height: 32 }],
      ["layout_pcb", { relayout_all: true }],
    ] as const) {
      p = run(p, name, input).project
      expectReadable(p)
    }
  })

  it("places one again when it lands on something, and leaves clear ones where a person put them", () => {
    const p = run(board(), "pcb_text", { pins: LABELS }).project
    expect(settlePinLabels(p)).toBe(p)
    const label = labelBoxes(p).find((l) => l.ref === "J1" && l.pin === "2")!
    const on = { x: (label.box.minX + label.box.maxX) / 2, y: (label.box.minY + label.box.maxY) / 2 }
    // A resistor dropped on the label.
    expectReadable(run(p, "place_parts", { placements: [{ ref: "R1", ...on }] }).project)
  })

  it("changes and removes labels, giving the part back its state when the last goes", () => {
    const before = board()
    const p = run(before, "pcb_text", { pins: LABELS }).project
    const changed = run(p, "pcb_text", { pins: { "J1.1": "VIN", "J1.2": "" } }).project
    expect(labelBoxes(changed).filter((l) => l.ref === "J1").map((l) => l.text).sort()).toEqual(["SCL", "SDA", "VIN"])
    const none = run(p, "pcb_text", { pins: LABELS, remove: true }).project
    expect(part(none, "J1").texts).toBeUndefined()
    expect(getDesignators(none)).toEqual(getDesignators(before))
  })

  it("moves a designator by hand and hands it back without losing the labels", () => {
    const p = run(board(), "pcb_text", { pins: LABELS }).project
    const moved = run(p, "pcb_text", { refs: ["J1"], size: 1.2 }).project
    expect(labelBoxes(moved)).toHaveLength(7)
    const back = run(moved, "pcb_text", { refs: ["J1"], reset: true }).project
    expect(labelBoxes(back)).toHaveLength(7)
    expect(getDesignators(back).has(part(back, "J1").id)).toBe(true)
  })

  it("refuses unknown pins, and a place given with pins", () => {
    expect(runTool(board(), "pcb_text", { pins: { "J9.1": "X" } }).result).toContain("J9.1: no such pin")
    expect(runTool(board(), "pcb_text", { pins: { "J1.1": "X" }, x: 1, y: 1 }).result).toContain("places its labels itself")
  })

  it("is saved with the project and written to KiCad beside the reference", async () => {
    const p = run(board(), "pcb_text", { pins: LABELS }).project
    const read = parseProjectFile(serializeProject(p), { id: p.id })
    expect(labelBoxes(read)).toEqual(labelBoxes(p))
    const text = JSON.stringify(await kicadFiles(p)).replaceAll('\\"', '"')
    expect(text).toContain(`(fp_text user "PULSE"`)
    expect(text).toContain(`(property "Reference" "J1"`)
  })
})

/** Four 8-pin headers, all labelled, and 24 resistors, with room for everything. */
function crowdable(): Project {
  let p = createProject("Crowded")
  const names = ["+12V", "GND", "SDA", "SCL", "PULSE", "RESET", "MOSI", "MISO"]
  const pins: Record<string, string> = {}
  for (let k = 1; k <= 4; k++) {
    const made = run(p, "create_part", {
      name: `HDR-8-${k}`,
      description: "1x8 pin header",
      category: "Connectors",
      pins: names.map((_, i) => ({ number: String(i + 1), name: String(i + 1), kind: "passive" })),
      land: { pads: names.map((_, i) => ({ number: String(i + 1), x: i * 2.54, y: 0, shape: "circle", d: 1.7, drill: 1 })) },
    })
    p = run(made.project, "add_component", { part_id: /part_id "([^"]+)"/.exec(made.result)![1], ref: `J${k}`, x: k * 24, y: 0 }).project
    names.forEach((t, i) => (pins[`J${k}.${i + 1}`] = t))
  }
  for (let i = 1; i <= 24; i++) p = run(p, "add_component", { part_id: "resistor", ref: `R${i}`, x: i * 3, y: 8 }).project
  p = run(p, "set_board", { width: 70, height: 60 }).project
  return run(run(p, "layout_pcb", {}).project, "pcb_text", { pins }).project
}

describe("pin labels with no room", () => {
  it("are named by the tool that left them there, until there is room again", () => {
    const p = crowdable()
    expect(crowdedPinLabels(p)).toEqual([])
    const small = run(run(p, "set_board", { width: 27, height: 20 }).project, "layout_pcb", { relayout_all: true })
    const left = crowdedPinLabels(small.project)
    expect(left.length).toBeGreaterThan(0)
    const n = left.flatMap((c) => c.pins).length
    expect(small.result).toMatch(new RegExp(`${n} pin labels? ha(s|ve) no clear spot`))
    expect(small.result).toContain(`${left[0].ref}.${left[0].pins[0]}`)
    // A move of another part says it too, since it is still so.
    expect(run(small.project, "place_parts", { placements: [{ ref: "R1", rotation: 90 }] }).result).toMatch(/no clear spot/)
    const roomy = run(run(small.project, "set_board", { width: 70, height: 60 }).project, "layout_pcb", { relayout_all: true })
    expect(crowdedPinLabels(roomy.project)).toEqual([])
    expect(roomy.result).not.toContain("clear spot")
  })
})

describe("pin labels and a new footprint", () => {
  it("are placed again beside its pads", () => {
    let p = createProject("Footprint")
    p = run(p, "add_component", { part_id: "resistor", ref: "R1", x: 0, y: 0 }).project
    p = run(run(p, "layout_pcb", {}).project, "pcb_text", { pins: { "R1.1": "IN", "R1.2": "OUT" } }).project
    for (const footprint of ["2512", "0402", "axial_p10.16mm"]) {
      p = run(p, "update_component", { ref: "R1", footprint }).project
      const pads = pcbPads(part(p, "R1"))
      const labels = labelBoxes(p)
      expect(labels.map((l) => l.text).sort()).toEqual(["IN", "OUT"])
      for (const l of labels) expect(pads.some((pad) => boxesOverlap(padBox(pad), l.box)), `${footprint} ${l.text}`).toBe(false)
    }
  })

  it("are checked against their own part's pads", () => {
    let p = run(board(), "pcb_text", { pins: { "J1.1": "+12V" } }).project
    const j = part(p, "J1")
    // Dragged by hand onto the pad it names.
    p = { ...p, components: p.components.map((c) => (c.id === j.id ? { ...c, texts: c.texts!.map((t) => ({ ...t, x: 0, y: 0 })) } : c)) }
    expect(analyzePcb(p, computeConnectivity(p)).violations.filter((v) => v.kind === "silk-over-copper").map((v) => v.message)).toEqual([expect.stringContaining(`J1's text "+12V" is over J1.1's pad`)])
  })
})

describe("pin labels where loose text named the pins", () => {
  /** J1's pins named by loose text above them, and a GND far from any. */
  function loose(): Project {
    let p = board()
    const pads = pcbPads(part(p, "J1"))
    for (const [i, text] of ["+12V", "GND", "SDA", "SCL"].entries()) p = run(p, "pcb_text", { text, x: pads[i].x, y: pads[i].y + 2.2 }).project
    return run(p, "pcb_text", { text: "gnd", x: 20, y: -17 }).project
  }
  const J1 = { "J1.1": "+12V", "J1.2": "GND", "J1.3": "SDA", "J1.4": "SCL" }

  it("takes the place of the ones beside the pins, and names the others to take off in one call", () => {
    const before = loose()
    const out = run(before, "pcb_text", { pins: J1 })
    expect(out.project.texts.map((t) => t.text)).toEqual(["gnd"])
    expect(labelBoxes(out.project)).toHaveLength(4)
    expect(out.result).toContain("took the place of 4 loose board texts")
    const id = out.project.texts[0].id
    expect(out.result).toContain(`"gnd" ${id}`)
    const off = run(out.project, "pcb_text", { ids: [id, "nope"], remove: true })
    expect(off.project.texts).toEqual([])
    expect(off.result).toContain("There is no board text nope")
  })

  it("leaves other words, and a text the same as another pin's label, alone", () => {
    const out = run(loose(), "pcb_text", { pins: { "J1.1": "VIN", "J1.3": "GND" } })
    expect(out.project.texts.map((t) => t.text)).toEqual(["+12V", "GND", "SDA", "SCL", "gnd"])
    expect(out.result).toContain("stay elsewhere")
  })

  it("doesn't take another connector's labels for leftovers", () => {
    let p = loose()
    const j2 = pcbPads(part(p, "J2"))
    p = run(p, "pcb_text", { text: "GND", x: j2[0].x, y: j2[0].y + 2.2 }).project
    const out = run(p, "pcb_text", { pins: J1 })
    expect(out.project.texts.map((t) => t.text)).toEqual(["gnd", "GND"])
    expect(out.result).toContain(`"gnd" ${out.project.texts[0].id}`)
    expect(out.result).not.toContain(out.project.texts[1].id)
  })

  it("asks for remove with ids", () => {
    const p = loose()
    const out = runTool(p, "pcb_text", { ids: [p.texts[0].id] })
    expect(out.isError).toBe(true)
    expect(out.project.texts).toHaveLength(5)
  })
})

describe("a board too small for its parts", () => {
  it("says so when it is made smaller and when it is laid out, naming what takes the room", () => {
    const small = run(board(), "set_board", { width: 16, height: 9 })
    expect(small.result).toMatch(/the board is tight/)
    expect(small.result).toMatch(/What takes the most room: J1 [\d.]+x[\d.]+ mm \(without it \d+%\)/)
    expect(run(small.project, "layout_pcb", { relayout_all: true }).result).toMatch(/What takes the most room: J1/)
    expect(run(board(), "set_board", { width: 8, height: 8 }).result).toMatch(/J1 \([\d.]+x[\d.]+ mm\).* can't fit this board either way round/)
  })

  it("names a part longer than the board, on a board however empty", () => {
    let p = createProject("Long")
    const made = run(p, "create_part", {
      name: "HDR-20",
      description: "1x20 pin header",
      category: "Connectors",
      pins: Array.from({ length: 20 }, (_, i) => ({ number: String(i + 1), name: String(i + 1), kind: "passive" })),
      land: { pads: Array.from({ length: 20 }, (_, i) => ({ number: String(i + 1), x: i * 2.54, y: 0, shape: "circle", d: 1.7, drill: 1 })) },
    })
    p = run(made.project, "add_component", { part_id: /part_id "([^"]+)"/.exec(made.result)![1], ref: "J1", x: 0, y: 0 }).project
    const small = run(p, "set_board", { width: 40, height: 39 }).result
    expect(small).toMatch(/J1 \([\d.]+x[\d.]+ mm\) can't fit this board either way round/)
    expect(small).not.toContain("tight")
  })

  it("counts each side for itself, so parts moved to the other side free this one", () => {
    const small = run(run(board(), "set_board", { width: 16, height: 11 }).project, "layout_pcb", { relayout_all: true })
    const one = Number(/courtyards take (\d+)% of the board's area\./.exec(small.result)![1])
    let p = small.project
    p = { ...p, components: p.components.map((c) => ({ ...c, pcb: { ...c.pcb, placed: false, side: c.ref.startsWith("R") ? ("bottom" as const) : c.pcb.side } })) }
    const two = /courtyards take (\d+)% of the board's area on the (top|bottom) and (\d+)% on the (top|bottom)\./.exec(run(p, "layout_pcb", {}).result)!
    expect(Number(two[1])).toBeLessThan(one)
    expect(Math.abs(Number(two[1]) + Number(two[3]) - one)).toBeLessThanOrEqual(1)
  })

  it("says nothing on a board with room", () => {
    expect(run(board(), "set_board", { width: 45 }).result).not.toContain("room")
    expect(run(board(), "layout_pcb", { relayout_all: true }).result).not.toContain("takes the most room")
  })
})

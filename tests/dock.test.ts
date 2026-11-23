import { describe, expect, it } from "vitest"
import { defaultLayout, groupOf, groups, moveToGroup, openTab, readLayout, removeTab, splitGroup, type DockGroup, type DockNode } from "../src/store/dock"

// The dock's layout: tabs in groups, groups in rows and columns (`store/dock.ts`).

const g = (id: string, ...tabs: DockGroup["tabs"]): DockGroup => ({ kind: "group", id, tabs, active: tabs[0] })
const row = (...children: DockNode[]): DockNode => ({ kind: "split", id: "r", dir: "row", children, sizes: children.map(() => 1 / children.length) })

/** The layout as text: groups by their tabs, rows as [a | b], columns as [a / b]. */
function shape(n: DockNode | null): string {
  if (!n) return "-"
  if (n.kind === "group") return n.tabs.join(",")
  return `[${n.children.map(shape).join(n.dir === "row" ? " | " : " / ")}]`
}

describe("the dock's layout", () => {
  it("starts with the views in one group and the tools beside them", () => {
    expect(shape(defaultLayout())).toBe("[schematic,pcb,3d | inspect,parts,checks]")
  })

  it("splits a group at an edge, going the way of the split it is in", () => {
    const base = row(g("v", "schematic", "pcb"), g("t", "inspect"))
    expect(shape(splitGroup(base, "pcb", "v", "right"))).toBe("[schematic | pcb | inspect]")
    expect(shape(splitGroup(base, "pcb", "v", "bottom"))).toBe("[[schematic / pcb] | inspect]")
    expect(shape(splitGroup(base, "inspect", "v", "left"))).toBe("[inspect | schematic,pcb]")
    // A group's only tab can't split away from itself.
    expect(splitGroup(base, "inspect", "t", "left")).toBe(base)
  })

  it("keeps the shares of a split summing to one", () => {
    const out = splitGroup(row(g("v", "schematic", "pcb"), g("t", "inspect")), "pcb", "v", "right")!
    expect(out.kind === "split" && out.sizes.reduce((a, b) => a + b, 0)).toBeCloseTo(1)
    expect(out.kind === "split" && out.sizes[0]).toBeCloseTo(0.25)
  })

  it("moves a tab into a group, or within it, and drops the group it left empty", () => {
    const base = row(g("v", "schematic", "pcb", "3d"), g("t", "inspect"))
    expect(shape(moveToGroup(base, "inspect", "v", 1))).toBe("schematic,inspect,pcb,3d")
    // Within the group: before the tab at the index it had.
    expect(shape(moveToGroup(base, "schematic", "v", 2))).toBe("[pcb,schematic,3d | inspect]")
    expect(shape(moveToGroup(base, "3d", "v", 0))).toBe("[3d,schematic,pcb | inspect]")
    expect(groupOf(moveToGroup(base, "pcb", "t"), "pcb")!.active).toBe("pcb")
  })

  it("closes a tab, showing its neighbour, and folds a split left with one group", () => {
    const base = row(g("v", "schematic", "pcb"), g("t", "inspect"))
    expect(shape(removeTab(base, "inspect"))).toBe("schematic,pcb")
    expect(groupOf(removeTab(base, "schematic"), "pcb")!.active).toBe("pcb")
    expect(removeTab(g("v", "schematic"), "schematic")).toBeNull()
  })

  it("opens a closed tab where it was, else with its kind, else at its edge", () => {
    const base = row(g("v", "schematic"), g("t", "inspect"))
    expect(shape(openTab(base, "pcb", "t"))).toBe("[schematic | inspect,pcb]")
    expect(shape(openTab(base, "pcb"))).toBe("[schematic,pcb | inspect]")
    expect(shape(openTab(base, "checks"))).toBe("[schematic | inspect,checks]")
    expect(shape(openTab(base, "sakura"))).toBe("[sakura | schematic | inspect]")
    expect(shape(openTab(null, "parts"))).toBe("parts")
    // A tool goes to the right panel: the last group of tools, not the first.
    expect(shape(openTab(row(g("a", "parts"), g("v", "schematic"), g("b", "inspect")), "history"))).toBe("[parts | schematic | inspect,history]")
  })

  it("reads a stored layout leniently: unknown and repeated tabs dropped, empty groups gone", () => {
    const raw = { kind: "split", dir: "row", children: [{ kind: "group", tabs: ["schematic", "nope", "pcb"], active: "nope" }, { kind: "group", tabs: ["pcb"] }, { kind: "group", tabs: ["inspect"] }], sizes: [2, 1, "x"] }
    const read = readLayout(raw)!
    expect(shape(read)).toBe("[schematic,pcb | inspect]")
    expect(groups(read)[0].active).toBe("schematic")
    expect(read.kind === "split" && read.sizes[0]).toBeCloseTo(2 / 3)
    expect(readLayout("junk")).toBeNull()
  })
})

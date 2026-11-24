import { describe, expect, it } from "vitest"
import { netHighlightGeometry } from "../src/editor/three/netHighlight"
import type { Trace, Via } from "../src/model/types"

const trace = (layer: Trace["layer"], points: Trace["points"]): Trace => ({ id: `t-${layer}-${points.length}`, layer, width: 0.25, points })
const via = (x: number, y: number): Via => ({ id: `v-${x}-${y}`, x, y, diameter: 0.6, drill: 0.3 })

describe("netHighlightGeometry", () => {
  it("builds a tube for a top-layer trace and nothing else for an empty net", () => {
    const empty = netHighlightGeometry({ traces: [], vias: [] }, 1, -1)
    expect(empty.traces).toBeNull()
    expect(empty.vias).toBeNull()

    const g = netHighlightGeometry({ traces: [trace("top", [{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 5, y: 5 }])], vias: [] }, 1, -1)
    expect(g.traces).not.toBeNull()
    expect(g.traces!.attributes.position.count).toBeGreaterThan(0)
    expect(g.vias).toBeNull()
  })

  it("builds a via cylinder spanning top to bottom Z", () => {
    const g = netHighlightGeometry({ traces: [], vias: [via(2, 2)] }, 1, -1)
    expect(g.vias).not.toBeNull()
    const z = g.vias!.attributes.position
    let minZ = Infinity
    let maxZ = -Infinity
    for (let i = 0; i < z.count; i++) {
      minZ = Math.min(minZ, z.getZ(i))
      maxZ = Math.max(maxZ, z.getZ(i))
    }
    expect(maxZ - minZ).toBeCloseTo(2, 1)
  })

  it("leaves out a trace on an inner layer, which the exploded view has no Z for", () => {
    const g = netHighlightGeometry({ traces: [trace("in1", [{ x: 0, y: 0 }, { x: 1, y: 0 }])], vias: [] }, 1, -1)
    expect(g.traces).toBeNull()
  })

  it("draws nothing for a via when the top and bottom layers coincide (both hidden)", () => {
    const g = netHighlightGeometry({ traces: [], vias: [via(0, 0)] }, 0, 0)
    expect(g.vias).toBeNull()
  })
})

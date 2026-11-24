import * as THREE from "three"
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js"
import type { Trace, Via, Vec2 } from "../../model/types"

// The glowing geometry for one net in the exploded 3D view: a tube along each of its traces, at its layer's current (possibly
// exploded) Z, and a thin cylinder at each via spanning from the top copper layer's Z to the bottom's. Built fresh whenever the
// selected net, the explode amount or a layer's visibility changes (`rebuildHighlight` in boardScene.ts) — cheap, since it is one
// net's geometry, never the whole board's.

const TRACE_RADIUS_SCALE = 1.6
const VIA_RADIUS_SCALE = 0.55
const MIN_RADIUS = 0.05

export interface NetHighlightInput {
  traces: Trace[]
  vias: Via[]
}

export interface NetHighlightGeometry {
  traces: THREE.BufferGeometry | null
  vias: THREE.BufferGeometry | null
}

/** A piecewise-straight curve through a trace's points, so the tube follows its actual bends rather than rounding them off. */
function traceCurve(points: readonly Vec2[], z: number): THREE.CurvePath<THREE.Vector3> {
  const path = new THREE.CurvePath<THREE.Vector3>()
  for (let i = 0; i < points.length - 1; i++) {
    const a = new THREE.Vector3(points[i].x, points[i].y, z)
    const b = new THREE.Vector3(points[i + 1].x, points[i + 1].y, z)
    path.add(new THREE.LineCurve3(a, b))
  }
  return path
}

function traceLength(points: readonly Vec2[]): number {
  let len = 0
  for (let i = 1; i < points.length; i++) len += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y)
  return len
}

function traceTube(points: readonly Vec2[], z: number, radius: number): THREE.BufferGeometry | null {
  if (points.length < 2) return null
  const curve = traceCurve(points, z)
  const segments = Math.max(points.length - 1, Math.round(traceLength(points) * 3))
  return new THREE.TubeGeometry(curve, segments, Math.max(MIN_RADIUS, radius), 8, false)
}

/** A thin plated-looking cylinder standing at a via's x/y, from `topZ` to `bottomZ` (whichever layers the stack currently has). */
function viaCylinder(v: Via, topZ: number, bottomZ: number): THREE.BufferGeometry | null {
  const height = Math.abs(topZ - bottomZ)
  if (height < 1e-6) return null
  const r = Math.max(MIN_RADIUS, (v.diameter / 2) * VIA_RADIUS_SCALE)
  const g = new THREE.CylinderGeometry(r, r, height, 16, 1, true)
  g.rotateX(Math.PI / 2)
  g.translate(v.x, v.y, (topZ + bottomZ) / 2)
  return g
}

/** The highlight geometry for one net's copper, at the top and bottom copper layers' current world Z. A trace on an inner layer
 * is left out: the exploded view only separates the outer layers (see explodeLayers.ts), so there is nowhere to anchor it. */
export function netHighlightGeometry(copper: NetHighlightInput, topZ: number, bottomZ: number): NetHighlightGeometry {
  const traceGeoms: THREE.BufferGeometry[] = []
  for (const t of copper.traces) {
    if (t.layer !== "top" && t.layer !== "bottom") continue
    const g = traceTube(t.points, t.layer === "top" ? topZ : bottomZ, (t.width / 2) * TRACE_RADIUS_SCALE)
    if (g) traceGeoms.push(g)
  }
  const viaGeoms: THREE.BufferGeometry[] = []
  for (const v of copper.vias) {
    const g = viaCylinder(v, topZ, bottomZ)
    if (g) viaGeoms.push(g)
  }
  const traces = traceGeoms.length ? mergeGeometries(traceGeoms, false) : null
  const vias = viaGeoms.length ? mergeGeometries(viaGeoms, false) : null
  for (const g of traceGeoms) g.dispose()
  for (const g of viaGeoms) g.dispose()
  return { traces, vias }
}

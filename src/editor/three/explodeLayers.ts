// The exploded 3D view's physical layers, front to back. Each id is also the name of the mesh in the board's
// group (`assembleBoard` in buildBoard.ts) that the layer moves: see `applyExplode` in boardScene.ts.

export type ExplodeLayerId = "mask-top" | "copper-top" | "substrate" | "copper-bottom" | "mask-bottom"

export interface ExplodeLayerInfo {
  id: ExplodeLayerId
  label: string
  tag: string
}

export const EXPLODE_LAYERS: ExplodeLayerInfo[] = [
  { id: "mask-top", label: "Top silkscreen & mask", tag: "Soldermask" },
  { id: "copper-top", label: "Top copper", tag: "Exposed copper" },
  { id: "substrate", label: "Substrate", tag: "FR-4 core" },
  { id: "copper-bottom", label: "Bottom copper", tag: "Exposed copper" },
  { id: "mask-bottom", label: "Bottom silkscreen & mask", tag: "Soldermask" },
]

/** How far each layer moves at full explode, as a multiple of the gap: substrate stays put, copper sits between it and the mask. */
export const EXPLODE_OFFSET: Record<ExplodeLayerId, number> = {
  "mask-top": 1.6,
  "copper-top": 0.8,
  substrate: 0,
  "copper-bottom": -0.8,
  "mask-bottom": -1.6,
}

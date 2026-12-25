import * as THREE from "three"
import { getZoneFills } from "../../store/analysis"
import { BoardScene, type ModelStatus } from "../../editor/three/boardScene"
import { HOME_DIR } from "../../editor/three/home"
import { encodeWithinBytes, type Board3dShot, type LookImage, type LookRenderer } from "./encode"
import type { PixelSize } from "./limits"

// The browser half of looking: an SVG drawn on a canvas, and the 3D board drawn by a scene of its
// own in a box off screen. Neither touches the page the user is looking at: no view changes, no
// camera moves, and the scene and its WebGL context are gone when the picture is made.

function loadImage(svg: string): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }))
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      URL.revokeObjectURL(url)
      resolve(img)
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error("The drawing could not be turned into a picture."))
    }
    img.src = url
  })
}

function svg(source: string, size: PixelSize, maxBytes: number): Promise<LookImage> {
  let image: Promise<HTMLImageElement> | null = null
  return encodeWithinBytes(async (scale) => {
    image ??= loadImage(source)
    const img = await image
    const canvas = document.createElement("canvas")
    canvas.width = Math.max(1, Math.round(size.width * scale))
    canvas.height = Math.max(1, Math.round(size.height * scale))
    const ctx = canvas.getContext("2d")
    if (!ctx) throw new Error("The picture couldn't be drawn: no canvas to draw it on.")
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    return canvas
  }, maxBytes)
}

/** How long a picture waits for model files not read yet: a library's are fetched the first time, and a STEP file takes seconds to read. */
const MODELS_WAIT_MS = 15_000

/** From the board towards the camera. */
function direction(view: Board3dShot["view"]): THREE.Vector3 {
  if (view === "home") return new THREE.Vector3(...HOME_DIR)
  // Straight up and down are poles of the camera's: a hair off them, on the side that keeps the board's north up.
  if (view === "top") return new THREE.Vector3(0, -0.002, 1)
  if (view === "bottom") return new THREE.Vector3(0, 0.002, -1)
  const round = THREE.MathUtils.degToRad(view.azimuth)
  const up = THREE.MathUtils.degToRad(THREE.MathUtils.clamp(view.elevation, -89.9, 89.9))
  return new THREE.Vector3(Math.sin(round) * Math.cos(up), -Math.cos(round) * Math.cos(up), Math.sin(up))
}

/** Files named per reason before the rest are counted. */
const FILES_NAMED = 8

/** Which models the picture is without, so a part drawn as bare pads isn't taken for one with no model. Files are named by reason: a board's often share one. */
function undrawn(status: ModelStatus | null): string | undefined {
  if (!status) return undefined
  const files = new Map<string, string[]>()
  for (const { name, error } of status.failed) {
    const why = error.replace(/\.$/, "") || "unknown error"
    files.set(why, [...(files.get(why) ?? []), name])
  }
  const failed = [...files].map(([why, names]) => `${names.slice(0, FILES_NAMED).join(", ")}${names.length > FILES_NAMED ? ` and ${names.length - FILES_NAMED} more` : ""} (${why})`)
  const said = [
    ...(status.loading ? [`${status.loading} 3D model file(s) were still being read, so their parts show only pads: look again in a moment.`] : []),
    ...(failed.length ? [`3D model files that couldn't be read, so their parts show only pads: ${failed.join("; ")}.`] : []),
  ]
  return said.length ? said.join(" ") : undefined
}

async function board3d(project: Parameters<LookRenderer["board3d"]>[0], shot: Board3dShot, size: PixelSize, maxBytes: number): Promise<LookImage> {
  const host = document.createElement("div")
  host.setAttribute("aria-hidden", "true")
  host.style.cssText = `position:fixed;left:-20000px;top:0;width:${size.width}px;height:${size.height}px;pointer-events:none;`
  document.body.appendChild(host)
  let scene: BoardScene | null = null
  try {
    try {
      scene = new BoardScene(host, null)
    } catch {
      throw new Error("The 3D view needs WebGL, which is turned off or unavailable here.")
    }
    let status: ModelStatus | null = null
    scene.onModelStatus = (s) => (status = s)
    scene.setProject(project, getZoneFills(project))
    // A big board is made in a worker.
    await scene.boardReady()
    // Model files already read are drawn at once; others are waited for. The bare board needs none.
    if (shot.only !== "board") await scene.modelsReady(MODELS_WAIT_MS)
    // Models alone, and none could be read: an empty picture would say nothing.
    if (shot.only && !scene.showOnly(shot.only, shot.parts)) throw new Error(undrawn(status) ?? "None of these parts has a 3D model to show without the board.")
    scene.aim(direction(shot.view), shot.area ?? null)
    // The scene is drawn once per scale: it is gone before the encoder asks for another.
    const live = scene
    const image = await encodeWithinBytes(async (scale) => live.capture(Math.round(size.width * scale)), maxBytes)
    const note = shot.only === "board" ? undefined : undrawn(status)
    return note ? { ...image, note } : image
  } finally {
    scene?.dispose()
    host.remove()
  }
}

export const browserRenderer: LookRenderer = { svg, board3d }

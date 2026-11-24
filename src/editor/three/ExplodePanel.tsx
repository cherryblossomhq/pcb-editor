import { useState } from "react"
import { Crosshair, Eye, EyeOff } from "lucide-react"
import { boardColors } from "../../model/board"
import type { PcbAnalysis } from "../../model/pcb"
import type { Project } from "../../model/types"
import { getConnectivity } from "../../store/analysis"
import { Button, IconButton, Slider } from "../../ui/controls"
import { netCopper } from "../pcb/hitIndex"
import type { BoardScene } from "./boardScene"
import { EXPLODE_LAYERS, type ExplodeLayerId } from "./explodeLayers"

const shell = "pointer-events-auto flex w-[280px] flex-col gap-3 rounded-[10px] border border-line bg-surface/95 p-3 text-[12.5px] shadow-float backdrop-blur"

/** A reasonable swatch per layer: the board's own mask colour for the mask layers, FR4 tan for the substrate, a copper tone for the rest. */
function layerColor(id: ExplodeLayerId, mask: string): string {
  if (id === "mask-top" || id === "mask-bottom") return mask
  if (id === "substrate") return "#c9b98a"
  return "#c9824f"
}

/** The floating panel for the 3D view's exploded layers: a slider to pull the stack apart, a layer list to isolate or hide one,
 * and a net picker that lights its traces and vias at their layers' current Z (`BoardScene.setHighlightNet`). */
export function ExplodePanel({ project, pcb, scene }: { project: Project; pcb: PcbAnalysis | null; scene: BoardScene | null }) {
  const [explode, setExplodeState] = useState(0)
  const [isolated, setIsolatedState] = useState<ExplodeLayerId | null>(null)
  const [hidden, setHiddenState] = useState<ReadonlySet<ExplodeLayerId>>(() => new Set())
  const [netId, setNetId] = useState("")

  const applyExplode = (v: number, animate = true) => {
    setExplodeState(v)
    scene?.setExplode(v, animate)
  }

  const toggleIsolate = (id: ExplodeLayerId) => {
    const next = isolated === id ? null : id
    setIsolatedState(next)
    scene?.setIsolatedLayer(next)
  }

  const toggleHidden = (id: ExplodeLayerId) => {
    const was = hidden.has(id)
    const next = new Set(hidden)
    if (was) next.delete(id)
    else next.add(id)
    setHiddenState(next)
    scene?.setLayerHidden(id, !was)
  }

  const pickNet = (id: string) => {
    setNetId(id)
    if (!id || !pcb) {
      scene?.setHighlightNet(null)
      return
    }
    const copper = netCopper(project, pcb, id)
    scene?.setHighlightNet(copper ? { traces: copper.traces, vias: copper.vias } : null)
  }

  const mask = boardColors(project.board).mask
  const nets = getConnectivity(project)
    .nets.filter((n) => n.pins.length > 1)
    .sort((a, b) => a.name.localeCompare(b.name))

  return (
    <div className={shell} role="region" aria-label="Exploded layer view">
      <div className="flex flex-col gap-1.5">
        <span className="font-[600] text-ink">Explode</span>
        <div className="flex items-center gap-2">
          <Button variant="ghost" className="shrink-0 px-2 text-[12px]" onClick={() => applyExplode(0)}>
            Collapse
          </Button>
          <Slider label="Explode amount" value={explode} onChange={(v) => applyExplode(v, false)} />
          <Button variant="ghost" className="shrink-0 px-2 text-[12px]" onClick={() => applyExplode(1)}>
            Explode
          </Button>
        </div>
      </div>

      <ul className="flex flex-col gap-0.5" aria-label="Layers">
        {EXPLODE_LAYERS.map((layer) => {
          const isHidden = hidden.has(layer.id)
          const isIsolated = isolated === layer.id
          return (
            <li key={layer.id} className={`flex items-center gap-2 rounded-[6px] px-1.5 py-1 ${isIsolated ? "bg-chrome" : ""}`}>
              <span className="h-2.5 w-2.5 shrink-0 rounded-full border border-ink/10" style={{ background: layerColor(layer.id, mask), opacity: isHidden ? 0.3 : 1 }} aria-hidden />
              <span className={`min-w-0 flex-1 truncate ${isHidden ? "text-ink-3" : "text-ink"}`} title={layer.tag}>
                {layer.label}
              </span>
              <IconButton
                label={isIsolated ? `Stop isolating ${layer.label}` : `Isolate ${layer.label} and orbit it alone`}
                active={isIsolated}
                onClick={() => toggleIsolate(layer.id)}
              >
                <Crosshair size={14} />
              </IconButton>
              <IconButton label={isHidden ? `Show ${layer.label}` : `Hide ${layer.label}`} onClick={() => toggleHidden(layer.id)}>
                {isHidden ? <EyeOff size={14} /> : <Eye size={14} />}
              </IconButton>
            </li>
          )
        })}
      </ul>

      <div className="flex flex-col gap-1">
        <span className="font-[600] text-ink">Routing</span>
        <select aria-label="Highlight a net" className="field h-8" value={netId} onChange={(e) => pickNet(e.target.value)}>
          <option value="">None</option>
          {nets.map((n) => (
            <option key={n.id} value={n.id}>
              {n.name}
            </option>
          ))}
        </select>
      </div>
    </div>
  )
}

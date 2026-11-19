import { ArrowUp, Sparkles } from "lucide-react"
import { useUi } from "../store/uiStore"

/**
 * Sakura's way in while its panel is closed: a round pill floating at the canvas's bottom-left,
 * drawn as the chat's own composer (placeholder, send button) so it reads as "this opens the
 * chat". A click opens the panel with the focus in the real composer.
 */
export function SakuraPill() {
  return (
    <button
      onClick={() => useUi.getState().setCopilotOpen(true)}
      aria-label="Ask Sakura"
      className="group pointer-events-auto flex h-11 w-[300px] items-center gap-2.5 rounded-full border border-line bg-surface pl-3.5 pr-1.5 text-left shadow-float transition hover:-translate-y-px hover:border-ink-3"
    >
      <Sparkles size={16} className="shrink-0 text-brand" />
      <span className="min-w-0 flex-1 truncate text-[13px] text-ink-3 group-hover:text-ink-2">Ask Sakura to build or route…</span>
      <span className="mono shrink-0 text-[11px] text-ink-3">⌘L</span>
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand text-white">
        <ArrowUp size={16} />
      </span>
    </button>
  )
}

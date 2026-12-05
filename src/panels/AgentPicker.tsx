import { Bot, Check, ChevronDown, RefreshCw, Sparkles } from "lucide-react"
import { useEffect, useRef, useState, type ReactNode } from "react"
import { agentSource, SAKURA_AGENT, type AgentInfo } from "../ai/agents"
import { useUi } from "../store/uiStore"
import { useDismiss } from "../ui/controls"
import { onMenuKeyDown } from "../ui/menuKeys"
import { ClaudeLogo, CursorLogo, OpenAiLogo } from "./assistantLogos"

// Who answers in Sakura's panel, where the host runs agents of the user's own (the desktop app):
// each agent found on the computer, with what it needs when it isn't ready, the model to run it on,
// and Sakura on Cherry Blossom's managed AI.

/** An agent's mark: its maker's, where the editor has it. */
export function AgentLogo({ id }: { id: string }): ReactNode {
  if (id.startsWith("claude")) return <ClaudeLogo />
  if (id.startsWith("codex")) return <OpenAiLogo />
  if (id.startsWith("cursor")) return <CursorLogo />
  if (id === SAKURA_AGENT) return <Sparkles size={13} className="shrink-0 text-brand" aria-hidden />
  return <Bot size={13} className="shrink-0 text-ink-2" aria-hidden />
}

/** The model picked for an agent, while the agent still offers it. */
export const pickedModel = (agent: AgentInfo, models: Record<string, string>) => agent.models.find((m) => m.id === models[agent.id])

const STATUS: Record<AgentInfo["status"], string> = { ready: "Ready", missing: "Not installed", signed_out: "Not signed in", error: "Not working" }

export function AgentPicker({ agents, current, disabled }: { agents: AgentInfo[]; current: AgentInfo | null; disabled: boolean }) {
  const models = useUi((s) => s.settings.agentModels)
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  useDismiss(ref, open, () => setOpen(false))

  useEffect(() => {
    if (!open) return
    menu.current?.querySelector<HTMLElement>("[aria-checked='true']")?.focus()
    // Installed or signed in since the panel last looked.
    agentSource()?.refresh()
  }, [open])
  useEffect(() => {
    if (disabled) setOpen(false)
  }, [disabled])

  const close = () => {
    setOpen(false)
    trigger.current?.focus()
  }
  const update = useUi.getState().updateSettings
  const pick = (id: string) => {
    update({ agent: id })
    close()
  }
  const model = current ? pickedModel(current, models) : undefined
  const row = "flex w-full items-start gap-2 rounded-[6px] px-2 py-1.5 text-left outline-none hover:bg-chrome focus-visible:bg-chrome"
  return (
    // Not `relative`: the list anchors to the message box.
    <div ref={ref} className="min-w-0">
      <button
        ref={trigger}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen(!open)}
        onKeyDown={(e) => {
          if ((e.key === "ArrowUp" || e.key === "ArrowDown") && !open) {
            e.preventDefault()
            setOpen(true)
          }
        }}
        className={`flex h-[26px] min-w-0 max-w-full items-center gap-[5px] rounded-[6px] px-2 text-[12px] font-medium text-ink transition-colors disabled:opacity-50 ${
          open ? "bg-chrome-2" : "hover:bg-chrome-2"
        }`}
      >
        <span className="sr-only">Agent: </span>
        <AgentLogo id={current?.id ?? SAKURA_AGENT} />
        <span className="truncate">{current ? current.name : "Sakura"}</span>
        {model && <span className="shrink-0 truncate font-normal text-ink-2">{model.name}</span>}
        <ChevronDown size={11} aria-hidden className={`shrink-0 text-ink-2 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div
          ref={menu}
          role="menu"
          aria-label="Agent"
          onKeyDown={(e) => onMenuKeyDown(e, menu.current, close)}
          className="absolute bottom-[calc(100%+6px)] right-1.5 z-30 flex max-h-[min(520px,70vh)] w-[288px] max-w-[calc(100%-12px)] origin-bottom-right animate-pop-in flex-col overflow-y-auto rounded-[10px] border border-line bg-surface p-1 shadow-menu"
        >
          <div className="flex items-center justify-between px-2 pb-0.5 pt-1">
            <span className="text-[11px] font-medium text-ink-3">Your agents, on your own plan</span>
            <button
              type="button"
              role="menuitem"
              onClick={() => agentSource()?.refresh()}
              aria-label="Look for agents again"
              title="Look again"
              className="inline-flex size-5 items-center justify-center rounded-[5px] text-ink-3 outline-none hover:bg-chrome hover:text-ink focus-visible:bg-chrome"
            >
              <RefreshCw size={11} aria-hidden />
            </button>
          </div>
          {agents.map((a) => {
            const checked = a.id === current?.id
            return (
              <div key={a.id} className="flex flex-col">
                <button type="button" role="menuitemradio" aria-checked={checked} onClick={() => pick(a.id)} className={`${row} ${checked ? "bg-chrome" : ""}`}>
                  <span className="mt-0.5">
                    <AgentLogo id={a.id} />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="text-[12.5px] font-medium text-ink">{a.name}</span>
                    <span className={`truncate text-[11.5px] leading-snug ${a.status === "ready" ? "text-ink-2" : "text-warn"}`}>
                      {a.status === "ready" ? (a.detail ?? STATUS.ready) : STATUS[a.status]}
                    </span>
                  </span>
                  <Check size={13} aria-hidden className={`mt-0.5 shrink-0 text-ink ${checked ? "" : "invisible"}`} />
                </button>
                {checked && a.status === "ready" && a.models.length > 1 && (
                  <div role="group" aria-label={`${a.name} model`} className="flex flex-wrap gap-1 px-2 pb-1.5 pl-[30px] pt-0.5">
                    {a.models.map((m) => {
                      const on = m.id === (pickedModel(a, models)?.id ?? a.models[0].id)
                      return (
                        <button
                          key={m.id}
                          type="button"
                          role="menuitemradio"
                          aria-checked={on}
                          onClick={() => update({ agentModels: { ...models, [a.id]: m.id } })}
                          className={`h-6 rounded-[6px] border px-2 text-[11.5px] outline-none focus-visible:border-select ${
                            on ? "border-ink/40 bg-chrome-2 font-medium text-ink" : "border-line text-ink-2 hover:bg-chrome"
                          }`}
                        >
                          {m.name}
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>
            )
          })}
          <div className="my-1 h-px bg-line" />
          <button type="button" role="menuitemradio" aria-checked={!current} onClick={() => pick(SAKURA_AGENT)} className={`${row} ${!current ? "bg-chrome" : ""}`}>
            <span className="mt-0.5">
              <AgentLogo id={SAKURA_AGENT} />
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="text-[12.5px] font-medium text-ink">Sakura</span>
              <span className="text-[11.5px] leading-snug text-ink-2">On a Cherry Blossom plan</span>
            </span>
            <Check size={13} aria-hidden className={`mt-0.5 shrink-0 text-ink ${!current ? "" : "invisible"}`} />
          </button>
        </div>
      )}
    </div>
  )
}

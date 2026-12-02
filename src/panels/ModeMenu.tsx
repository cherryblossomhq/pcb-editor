import { Check, ChevronDown, MessageCircleQuestion, Zap } from "lucide-react"
import { useEffect, useRef, useState, type ComponentType } from "react"
import type { CopilotMode } from "../store/settings"
import { useUi } from "../store/uiStore"
import { useDismiss } from "../ui/controls"
import { onMenuKeyDown } from "../ui/menuKeys"

const MODES: { mode: CopilotMode; label: string; hint: string; Icon: ComponentType<{ size?: number; className?: string; "aria-hidden"?: boolean }> }[] = [
  { mode: "agent", label: "Agent", hint: "Edits the design: parts, wiring, layout and routing", Icon: Zap },
  { mode: "ask", label: "Ask", hint: "Answers about the design and changes nothing", Icon: MessageCircleQuestion },
]

/** Agent or Ask, at the start of the composer's row: what Sakura may do with the next message (`ai/askMode.ts`). */
export function ModeMenu({ disabled }: { disabled: boolean }) {
  const mode = useUi((s) => s.settings.mode)
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  useDismiss(ref, open, () => setOpen(false))

  useEffect(() => {
    if (open) menu.current?.querySelector<HTMLElement>("[aria-checked='true']")?.focus()
  }, [open])

  const close = () => {
    setOpen(false)
    trigger.current?.focus()
  }
  const { label, Icon } = MODES.find((m) => m.mode === mode) ?? MODES[0]
  return (
    // Not positioned: the list opens above the message box, from its left edge.
    <div ref={ref}>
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
        className={`inline-flex h-[26px] shrink-0 items-center gap-[5px] rounded-[7px] px-2 text-[12px] font-medium text-ink transition-colors disabled:opacity-50 ${
          open ? "bg-chrome-2" : "bg-chrome hover:bg-chrome-2"
        }`}
      >
        <span className="sr-only">Mode: </span>
        <Icon size={12} aria-hidden />
        {label}
        <ChevronDown size={11} aria-hidden className={`text-ink-3 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div
          ref={menu}
          role="menu"
          aria-label="Mode"
          onKeyDown={(e) => onMenuKeyDown(e, menu.current, close)}
          className="absolute bottom-[calc(100%+6px)] left-1.5 z-30 flex w-[260px] max-w-[calc(100%-12px)] origin-bottom-left animate-pop-in flex-col gap-0.5 rounded-[10px] border border-line bg-surface p-1 shadow-menu"
        >
          {MODES.map((m) => (
            <button
              key={m.mode}
              type="button"
              role="menuitemradio"
              aria-checked={m.mode === mode}
              onClick={() => {
                if (m.mode !== mode) useUi.getState().updateSettings({ mode: m.mode })
                close()
              }}
              className={`flex w-full items-start gap-2 rounded-[6px] px-2 py-1.5 text-left outline-none hover:bg-chrome focus-visible:bg-chrome ${m.mode === mode ? "bg-chrome" : ""}`}
            >
              <m.Icon size={13} aria-hidden className="mt-0.5 shrink-0 text-ink-2" />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-[12.5px] font-medium text-ink">{m.label}</span>
                <span className="text-[11.5px] leading-snug text-ink-2">{m.hint}</span>
              </span>
              <Check size={13} aria-hidden className={`mt-0.5 shrink-0 text-ink ${m.mode === mode ? "" : "invisible"}`} />
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

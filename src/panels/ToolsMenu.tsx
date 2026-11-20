import { Check, ChevronDown, History, ListChecks, Package, PanelRightClose, SlidersHorizontal } from "lucide-react"
import { useRef, useState, type ReactNode } from "react"
import { projectStorage } from "../store/projectStore"
import { uiApi, useUi, type ToolPanel } from "../store/uiStore"
import { IconButton, Kbd, useDismiss } from "../ui/controls"
import { Tooltip } from "../ui/Tooltip"

/** What each tool panel is called, in the Tools menu and its own header, and the key that shows or hides it. */
const TOOLS: Record<ToolPanel, { title: string; icon: ReactNode; hide: string; shortcut?: string }> = {
  parts: { title: "Parts", icon: <Package size={15} />, hide: "Hide parts library", shortcut: "[" },
  inspect: { title: "Inspect", icon: <SlidersHorizontal size={15} />, hide: "Hide inspector", shortcut: "]" },
  checks: { title: "Checks", icon: <ListChecks size={15} />, hide: "Hide checks" },
  history: { title: "Version history", icon: <History size={15} />, hide: "Hide version history" },
}

/** The menu's order: the tools used most first. */
const MENU: ToolPanel[] = ["parts", "inspect", "checks", "history"]

/** A tool panel's header: its name, its own actions, and the button that closes it. */
export function PanelHeader({ panel, children, divider = false }: { panel: ToolPanel; children?: ReactNode; divider?: boolean }) {
  const tool = TOOLS[panel]
  return (
    <div className={`flex h-11 shrink-0 items-center justify-between pl-3.5 pr-1.5 ${divider ? "border-b border-line" : ""}`}>
      <h2 className="text-[13px] font-[650] text-ink">{tool.title}</h2>
      <span className="flex items-center">
        {children}
        <IconButton label={tool.hide} shortcut={tool.shortcut} onClick={() => uiApi().closePanel(panel)}>
          <PanelRightClose size={16} />
        </IconButton>
      </span>
    </div>
  )
}

/**
 * The top bar's Tools menu: the parts library, Inspect, Checks and version history (where storage
 * keeps one), each a panel at the right of the canvas that the menu shows or hides.
 */
export function ToolsMenu() {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useDismiss(ref, open, () => setOpen(false))
  const panels = useUi((s) => s.panels)
  const tools = MENU.filter((p) => p !== "history" || !!projectStorage()?.history)
  return (
    <div ref={ref} className="relative shrink-0">
      <Tooltip label="Tools" hint="Parts, Inspect, Checks and more">
        <button
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className={`flex h-8 items-center gap-1 whitespace-nowrap rounded-[6px] pl-2.5 pr-2 text-[12.5px] font-[600] text-ink ${open ? "bg-chrome-2" : "hover:bg-chrome"}`}
        >
          Tools
          <ChevronDown size={14} className={`text-ink-3 transition-transform ${open ? "rotate-180" : ""}`} />
        </button>
      </Tooltip>
      {open && (
        <div role="menu" aria-label="Tools" className="absolute left-0 top-10 z-30 w-[220px] origin-top-left animate-pop-in rounded-[10px] border border-line bg-surface p-1 shadow-menu">
          {tools.map((p) => {
            const tool = TOOLS[p]
            const shown = panels.includes(p)
            return (
              <button
                key={p}
                type="button"
                role="menuitemcheckbox"
                aria-checked={shown}
                onClick={() => {
                  uiApi().togglePanel(p)
                  setOpen(false)
                }}
                className="flex h-8 w-full items-center gap-2.5 rounded-[7px] px-2.5 text-left text-[13px] text-ink hover:bg-chrome"
              >
                <span className="text-ink-2">{tool.icon}</span>
                <span className="flex-1">{tool.title}</span>
                {tool.shortcut && <Kbd>{tool.shortcut}</Kbd>}
                <Check size={14} className={`shrink-0 text-ink ${shown ? "" : "invisible"}`} />
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

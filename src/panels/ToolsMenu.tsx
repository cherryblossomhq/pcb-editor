import { Check, ChevronDown, Download, History, ListChecks, Package, Search, X } from "lucide-react"
import { useRef, useState, type ReactNode } from "react"
import { uiApi, useUi, type ToolPanel } from "../store/uiStore"
import { IconButton, Kbd, useDismiss } from "../ui/controls"
import { Tooltip } from "../ui/Tooltip"
import { ExportDialogHost } from "./ExportDialog"

/** What each tool panel is called, in the Tools menu and its own header, and the key that shows or hides it. */
const TOOLS: Record<ToolPanel, { title: string; icon: ReactNode; close: string; shortcut?: string }> = {
  inspect: { title: "Inspect", icon: <Search size={15} />, close: "Close inspector", shortcut: "I" },
  parts: { title: "Parts", icon: <Package size={15} />, close: "Close parts library", shortcut: "P" },
  checks: { title: "Rule checks", icon: <ListChecks size={15} />, close: "Close rule checks" },
  history: { title: "Version history", icon: <History size={15} />, close: "Close version history" },
}

/** A tool panel's name, as its header and the Tools menu show it. */
export const toolTitle = (panel: ToolPanel) => TOOLS[panel].title

/** The key that shows or hides a tool panel. */
export const toolShortcut = (panel: ToolPanel) => TOOLS[panel].shortcut

/** The tool panel a key (lowercased, pressed alone) shows or hides: I for Inspect, P for Parts. */
export const panelForKey = (key: string) => (Object.keys(TOOLS) as ToolPanel[]).find((p) => TOOLS[p].shortcut?.toLowerCase() === key)

/** The menu's order, the tools used most first. Version history is a button of its own beside Tools (`TopBar`). */
const MENU: ToolPanel[] = ["inspect", "parts", "checks"]

const ROW = "flex h-8 w-full items-center gap-2.5 rounded-[7px] px-2.5 text-left text-[13px] text-ink hover:bg-chrome"

/** A tool panel's header: its name, its own actions, and a small x that closes it. */
export function PanelHeader({ panel, children, divider = false }: { panel: ToolPanel; children?: ReactNode; divider?: boolean }) {
  const tool = TOOLS[panel]
  return (
    <div className={`flex h-11 shrink-0 items-center justify-between pl-3.5 pr-1.5 ${divider ? "border-b border-line" : ""}`}>
      <h2 className="text-[13px] font-[650] text-ink">{tool.title}</h2>
      <span className="flex items-center">
        {children}
        <IconButton label={tool.close} shortcut={tool.shortcut} onClick={() => uiApi().closePanel(panel)}>
          <X size={14} />
        </IconButton>
      </span>
    </div>
  )
}

/**
 * The top bar's Tools menu, between the views and Undo: Inspect, the parts library and Rule checks, each
 * a panel at the right of the canvas that the menu shows or hides, and the Export dialog.
 */
export function ToolsMenu() {
  const [open, setOpen] = useState(false)
  const [exporting, setExporting] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useDismiss(ref, open, () => setOpen(false))
  const panels = useUi((s) => s.panels)
  return (
    <div ref={ref} className="relative shrink-0">
      <Tooltip label="Tools" hint="Inspect, Parts, Rule checks and Export">
        <button
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className={`flex h-8 items-center gap-1 whitespace-nowrap rounded-[var(--radius-ctl)] border border-line pl-3 pr-2 text-[12.5px] font-[650] text-ink transition-colors ${open ? "bg-chrome-2" : "bg-surface hover:bg-chrome"}`}
        >
          Tools
          <ChevronDown size={14} className={`text-ink-3 transition-transform ${open ? "rotate-180" : ""}`} />
        </button>
      </Tooltip>
      {open && (
        <div role="menu" aria-label="Tools" className="absolute right-0 top-10 z-30 w-[220px] origin-top-right animate-pop-in rounded-[10px] border border-line bg-surface p-1 shadow-menu">
          {MENU.map((p) => {
            const tool = TOOLS[p]
            const shown = panels.includes(p)
            return (
              <button
                key={p}
                type="button"
                role="menuitemcheckbox"
                aria-checked={shown}
                aria-keyshortcuts={tool.shortcut}
                onClick={() => {
                  uiApi().togglePanel(p)
                  setOpen(false)
                }}
                className={ROW}
              >
                <span className="text-ink-2">{tool.icon}</span>
                <span className="flex-1">{tool.title}</span>
                {/* The key is said by aria-keyshortcuts, so the row's name is the tool's alone ("Parts", not "Parts["). */}
                {tool.shortcut && (
                  <span aria-hidden className="flex">
                    <Kbd>{tool.shortcut}</Kbd>
                  </span>
                )}
                <Check size={14} className={`shrink-0 text-ink ${shown ? "" : "invisible"}`} />
              </button>
            )
          })}
          <div role="separator" className="mx-1 my-1 h-px bg-line" />
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false)
              setExporting(true)
            }}
            className={ROW}
          >
            <span className="text-ink-2">
              <Download size={15} />
            </span>
            <span className="flex-1">Export</span>
          </button>
        </div>
      )}
      <ExportDialogHost open={exporting} onClose={() => setExporting(false)} />
    </div>
  )
}

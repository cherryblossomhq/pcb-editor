import { Check, ChevronDown, Columns2, Download, History, LayoutTemplate, ListChecks, Package, Search } from "lucide-react"
import { useRef, useState, type ReactNode } from "react"
import { defaultLayout, dockApi, sideBySideLayout } from "../store/dock"
import { uiApi, useUi, type ToolPanel } from "../store/uiStore"
import { Kbd, useDismiss } from "../ui/controls"
import { Tooltip } from "../ui/Tooltip"
import { DockActions } from "./Dock"
import { ExportDialogHost } from "./ExportDialog"

/** What each tool panel is called, in the Tools menu and its own header, and the key that shows or hides it. */
const TOOLS: Record<ToolPanel, { title: string; icon: ReactNode; shortcut?: string }> = {
  inspect: { title: "Inspect", icon: <Search size={15} />, shortcut: "I" },
  parts: { title: "Parts", icon: <Package size={15} />, shortcut: "P" },
  checks: { title: "Rule checks", icon: <ListChecks size={15} /> },
  history: { title: "Version history", icon: <History size={15} /> },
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

/** A tool panel's own actions: its tab names it and closes it, so they go at the right of its group's tabs. */
export function PanelHeader({ children }: { children?: ReactNode }) {
  return children ? <DockActions>{children}</DockActions> : null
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
          {/* Layouts of the dock to start from: views and panels are tabs, dragged anywhere from there. */}
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              dockApi().setLayout(sideBySideLayout())
              uiApi().setView("schematic")
              setOpen(false)
            }}
            className={ROW}
          >
            <span className="text-ink-2">
              <Columns2 size={15} />
            </span>
            <span className="flex-1">Schematic beside PCB</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              dockApi().setLayout(defaultLayout())
              uiApi().setView("schematic")
              setOpen(false)
            }}
            className={ROW}
          >
            <span className="text-ink-2">
              <LayoutTemplate size={15} />
            </span>
            <span className="flex-1">Reset layout</span>
          </button>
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

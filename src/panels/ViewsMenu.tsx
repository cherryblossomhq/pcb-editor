import { ChevronDown, Columns2, LayoutTemplate } from "lucide-react"
import { useRef, useState, type ReactNode } from "react"
import { defaultLayout, dockApi, hasTab, sideBySideLayout, TOOL_TABS, useDock } from "../store/dock"
import { projectStorage } from "../store/projectStore"
import { uiApi, type ToolPanel } from "../store/uiStore"
import { useDismiss } from "../ui/controls"
import { Tooltip } from "../ui/Tooltip"
import { DockActions, MENU, MENU_ROW, TAB_INFO, TabMenuItems, toggleTab } from "./Dock"

/** A tool panel's name, as its tab and the Views menu show it. */
export const toolTitle = (panel: ToolPanel) => TAB_INFO[panel].title

/** The key that shows or hides a tool panel. */
export const toolShortcut = (panel: ToolPanel) => TAB_INFO[panel].shortcut

/** The tool panel a key (lowercased, pressed alone) shows or hides: I for Inspect, P for Parts. */
export const panelForKey = (key: string) => TOOL_TABS.find((p) => TAB_INFO[p].shortcut?.toLowerCase() === key)

/** A tool panel's own actions: its tab names it and closes it, so they go at the right of its group's tabs. */
export function PanelHeader({ children }: { children?: ReactNode }) {
  return children ? <DockActions>{children}</DockActions> : null
}

/**
 * The top bar's Views menu: every tab of the dock (the canvases and the panels), checked while it
 * is open, a click showing or hiding it; then layouts to start from.
 */
export function ViewsMenu() {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useDismiss(ref, open, () => setOpen(false))
  const root = useDock((s) => s.root)
  const hasHistory = !!projectStorage()?.history
  const layout = (make: typeof defaultLayout) => {
    dockApi().setLayout(make())
    uiApi().setView("schematic")
    setOpen(false)
  }
  return (
    <div ref={ref} className="relative shrink-0">
      <Tooltip label="Views" hint="Show or hide the canvases and panels, or pick a layout">
        <button
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className={`flex h-7 items-center gap-1 whitespace-nowrap rounded-[var(--radius-ctl)] pl-2.5 pr-1.5 text-[12.5px] font-[600] text-ink transition-colors ${open ? "bg-chrome-2" : "hover:bg-chrome-2"}`}
        >
          Views
          <ChevronDown size={14} className={`text-ink-3 transition-transform ${open ? "rotate-180" : ""}`} />
        </button>
      </Tooltip>
      {open && (
        <div role="menu" aria-label="Views" className={`absolute right-0 top-9 origin-top-right ${MENU}`}>
          <TabMenuItems
            available={(t) => t !== "history" || hasHistory}
            checked={(t) => hasTab(root, t)}
            onPick={(t) => {
              toggleTab(t)
              setOpen(false)
            }}
          />
          <div role="separator" className="mx-1 my-1 h-px bg-line" />
          <button type="button" role="menuitem" onClick={() => layout(sideBySideLayout)} className={MENU_ROW}>
            <span className="text-ink-2">
              <Columns2 size={13} />
            </span>
            <span className="flex-1">Schematic beside PCB</span>
          </button>
          <button type="button" role="menuitem" onClick={() => layout(defaultLayout)} className={MENU_ROW}>
            <span className="text-ink-2">
              <LayoutTemplate size={13} />
            </span>
            <span className="flex-1">Reset layout</span>
          </button>
        </div>
      )}
    </div>
  )
}

import { ChevronDown, LayoutTemplate, Sparkles } from "lucide-react"
import { useRef, useState, type ReactNode } from "react"
import { defaultLayout, dockApi, DOCK_TABS, hasTab, useDock } from "../store/dock"
import { projectStorage } from "../store/projectStore"
import { useUi, type ToolPanel } from "../store/uiStore"
import { useDismiss } from "../ui/controls"
import { Tooltip } from "../ui/Tooltip"
import { DockActions, MENU, MENU_ROW, MenuCheckRow, TAB_INFO, TabMenuItems, toggleTab } from "./Dock"

/** A tool panel's name, as its tab and the Panels menu show it. */
export const toolTitle = (panel: ToolPanel) => TAB_INFO[panel].title

/** The key that shows or hides a tool panel. */
export const toolShortcut = (panel: ToolPanel) => TAB_INFO[panel].shortcut

/** The tool panel a key (lowercased, pressed alone) shows or hides: I for Inspect, P for Parts. */
export const panelForKey = (key: string) => DOCK_TABS.find((p) => TAB_INFO[p].shortcut?.toLowerCase() === key)

/** A tool panel's own actions: its tab names it and closes it, so they go at the right of its group's tabs. */
export function PanelHeader({ children }: { children?: ReactNode }) {
  return children ? <DockActions>{children}</DockActions> : null
}

/**
 * The top bar's Panels menu: Sakura (the panel at the canvas's left), then the tool panels of the
 * right panel, each checked while it is open and shown or hidden by a click; then Reset layout,
 * which puts the right panel back as it first opens.
 */
export function PanelsMenu() {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useDismiss(ref, open, () => setOpen(false))
  const root = useDock((s) => s.root)
  const copilotOpen = useUi((s) => s.copilotOpen)
  const hasHistory = !!projectStorage()?.history
  return (
    <div ref={ref} className="relative shrink-0">
      <Tooltip label="Panels" hint="Show or hide Sakura and the tool panels">
        <button
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className={`flex h-7 items-center gap-1 whitespace-nowrap rounded-[var(--radius-ctl)] pl-2.5 pr-1.5 text-[12.5px] font-[600] text-ink transition-colors ${open ? "bg-chrome-2" : "hover:bg-chrome-2"}`}
        >
          Panels
          <ChevronDown size={14} className={`text-ink-3 transition-transform ${open ? "rotate-180" : ""}`} />
        </button>
      </Tooltip>
      {open && (
        <div role="menu" aria-label="Panels" className={`absolute right-0 top-9 origin-top-right ${MENU}`}>
          <MenuCheckRow
            title="Sakura"
            icon={<Sparkles size={13} className="text-brand" />}
            shortcut="⌃L"
            checked={copilotOpen}
            onClick={() => {
              useUi.getState().toggleCopilot()
              setOpen(false)
            }}
          />
          <div role="separator" className="mx-1 my-1 h-px bg-line" />
          <TabMenuItems
            available={(t) => t !== "history" || hasHistory}
            checked={(t) => hasTab(root, t)}
            onPick={(t) => {
              toggleTab(t)
              setOpen(false)
            }}
          />
          <div role="separator" className="mx-1 my-1 h-px bg-line" />
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              dockApi().setLayout(defaultLayout())
              setOpen(false)
            }}
            className={MENU_ROW}
          >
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

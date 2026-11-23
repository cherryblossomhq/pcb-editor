import { Box, CircuitBoard, Columns2, History, ListChecks, Package, Search, Sparkles, Spline, X } from "lucide-react"
import { createContext, Fragment, memo, useContext, useEffect, useRef, useState, type ComponentType, type DragEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react"
import { createPortal } from "react-dom"
import { stopFollowing } from "../store/presence"
import { dockApi, isShown, isViewTab, shownTabs, useDock, type DockGroup, type DockNode, type DockSplit, type DockTab, type DropZone } from "../store/dock"
import { uiApi, useUi } from "../store/uiStore"
import { IconButton } from "../ui/controls"

/**
 * The dock (`store/dock.ts`) drawn: groups of tabs in rows and columns. A tab is dragged by its
 * title to another group's tabs, or onto a group to join it (its middle) or to split it (an edge);
 * the gutters between groups are dragged to resize them.
 */

export const TAB_INFO: Record<DockTab, { title: string; icon: ReactNode; shortcut?: string }> = {
  schematic: { title: "Schematic", icon: <Spline size={13} /> },
  pcb: { title: "PCB", icon: <CircuitBoard size={13} /> },
  "3d": { title: "3D", icon: <Box size={13} /> },
  sakura: { title: "Sakura", icon: <Sparkles size={13} className="text-brand" />, shortcut: "⌃L" },
  inspect: { title: "Inspect", icon: <Search size={13} />, shortcut: "I" },
  parts: { title: "Parts", icon: <Package size={13} />, shortcut: "P" },
  checks: { title: "Rule checks", icon: <ListChecks size={13} /> },
  history: { title: "Version history", icon: <History size={13} /> },
}

const DOCK_MIME = "application/x-cherryblossom-dock-tab"

/** The smallest a group is dragged to, across and down. */
const MIN_W = 200
const MIN_H = 120

interface DockContext {
  Body: ComponentType<{ tab: DockTab }>
  available: (tab: DockTab) => boolean
}
const Ctx = createContext<DockContext | null>(null)

/** Where a panel's own actions go: the right end of its group's tab strip, beside the tabs. */
const ActionsSlot = createContext<HTMLElement | null>(null)

/** A panel's actions (an import button, say), drawn at the right of its tab strip. */
export function DockActions({ children }: { children: ReactNode }) {
  const slot = useContext(ActionsSlot)
  return slot ? createPortal(children, slot) : null
}

/** Show a tab and, for a view, give it the keys. */
export function activateTab(tab: DockTab) {
  if (isViewTab(tab)) {
    if (uiApi().view !== tab) stopFollowing()
    uiApi().setView(tab)
  } else dockApi().reveal(tab)
}

/** Show or hide a tab, as the Views menu and the keys do: shown, it closes; behind another tab or closed, it comes to the front. */
export function toggleTab(tab: DockTab) {
  if (isShown(useDock.getState().root, tab)) dockApi().close(tab)
  else activateTab(tab)
}

export function Dock({ Body, available, empty }: DockContext & { empty: ReactNode }) {
  const root = useDock((s) => s.root)
  const dragging = useDock((s) => !!s.dragging)
  // A drag ends wherever it is let go, even where nothing takes the tab, or over a tab that moved
  // away meanwhile and never hears its own dragend.
  useEffect(() => {
    if (!dragging) return
    const end = () => setTimeout(() => dockApi().setDragging(null))
    window.addEventListener("dragend", end)
    window.addEventListener("drop", end)
    return () => {
      window.removeEventListener("dragend", end)
      window.removeEventListener("drop", end)
    }
  }, [dragging])
  return (
    <Ctx.Provider value={{ Body, available }}>
      <div className="flex min-h-0 min-w-0 flex-1 px-1.5 pb-1.5">{root ? <NodeView node={root} /> : empty}</div>
    </Ctx.Provider>
  )
}

const NodeView = memo(function NodeView({ node }: { node: DockNode }) {
  return node.kind === "group" ? <GroupView group={node} /> : <SplitView split={node} />
})

function SplitView({ split }: { split: DockSplit }) {
  const row = split.dir === "row"
  const cells = useRef<(HTMLDivElement | null)[]>([])
  // The shares while a gutter is dragged; the dock keeps them once it is let go.
  const [live, setLive] = useState<number[] | null>(null)
  const sizes = live ?? split.sizes

  const startDrag = (i: number, e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    e.preventDefault()
    const a = cells.current[i - 1]
    const b = cells.current[i]
    if (!a || !b) return
    const size = (el: HTMLElement) => (row ? el.getBoundingClientRect().width : el.getBoundingClientRect().height)
    const aPx = size(a)
    const pairPx = aPx + size(b)
    const pair = split.sizes[i - 1] + split.sizes[i]
    const min = row ? MIN_W : MIN_H
    const from = row ? e.clientX : e.clientY
    const grip = e.currentTarget
    grip.setPointerCapture(e.pointerId)
    let last = split.sizes
    const move = (ev: PointerEvent) => {
      const next = Math.min(pairPx - min, Math.max(min, aPx + (row ? ev.clientX : ev.clientY) - from))
      const share = (pair * next) / pairPx
      last = split.sizes.map((s, j) => (j === i - 1 ? share : j === i ? pair - share : s))
      setLive(last)
    }
    const up = () => {
      grip.removeEventListener("pointermove", move)
      grip.removeEventListener("pointerup", up)
      grip.removeEventListener("pointercancel", up)
      setLive(null)
      dockApi().resize(split.id, last)
    }
    grip.addEventListener("pointermove", move)
    grip.addEventListener("pointerup", up)
    grip.addEventListener("pointercancel", up)
  }

  return (
    <div className={`flex min-h-0 min-w-0 flex-1 ${row ? "flex-row" : "flex-col"}`}>
      {split.children.map((child, i) => (
        <Fragment key={child.id}>
          {i > 0 && (
            <div
              role="separator"
              aria-orientation={row ? "vertical" : "horizontal"}
              aria-label="Resize panels"
              onPointerDown={(e) => startDrag(i, e)}
              className={`group relative shrink-0 touch-none ${row ? "w-1.5 cursor-col-resize" : "h-1.5 cursor-row-resize"}`}
            >
              <div
                className={`absolute rounded-full bg-select opacity-0 transition-opacity delay-75 group-hover:opacity-100 group-active:opacity-100 ${row ? "inset-y-2 left-1/2 w-[2px] -translate-x-1/2" : "inset-x-2 top-1/2 h-[2px] -translate-y-1/2"}`}
              />
            </div>
          )}
          {/* Inline: a share of the split is a number only the layout knows. */}
          <div ref={(el) => void (cells.current[i] = el)} className="flex" style={{ flex: `${sizes[i]} 1 0px` }}>
            <NodeView node={child} />
          </div>
        </Fragment>
      ))}
    </div>
  )
}

function GroupView({ group }: { group: DockGroup }) {
  const ctx = useContext(Ctx)!
  const dragging = useDock((s) => s.dragging)
  const [slot, setSlot] = useState<HTMLElement | null>(null)
  const { Body } = ctx
  const shown = ctx.available(group.active)
  return (
    <section className="relative flex min-h-[120px] min-w-[200px] flex-1 flex-col overflow-hidden rounded-[10px] border border-line bg-surface">
      <TabStrip group={group} slotRef={setSlot} />
      <div role="tabpanel" aria-label={TAB_INFO[group.active].title} className="relative flex min-h-0 flex-1 flex-col">
        <ActionsSlot.Provider value={slot}>
          {shown ? <Body key={group.active} tab={group.active} /> : <p className="p-4 text-[12.5px] text-ink-3">{TAB_INFO[group.active].title} isn't available here.</p>}
        </ActionsSlot.Provider>
        {dragging && <DropTarget group={group} tab={dragging} />}
      </div>
    </section>
  )
}

function TabStrip({ group, slotRef }: { group: DockGroup; slotRef: (el: HTMLElement | null) => void }) {
  const ctx = useContext(Ctx)!
  const tabs = group.tabs.filter(ctx.available)
  const focusedView = useUi((s) => s.view)
  // The view with the keys is marked only where several views are on screen.
  const viewsShown = useDock((s) => shownTabs(s.root).filter(isViewTab).length)
  // Where a dragged tab would go among these: before the tab at this index.
  const [dropAt, setDropAt] = useState<number | null>(null)

  const over = (e: DragEvent, at: number) => {
    if (!dockApi().dragging) return
    e.preventDefault()
    e.stopPropagation()
    e.dataTransfer.dropEffect = "move"
    if (at !== dropAt) setDropAt(at)
  }
  const drop = (e: DragEvent) => {
    const tab = dockApi().dragging
    if (!tab || dropAt === null) return
    e.preventDefault()
    e.stopPropagation()
    // Count past the tabs this group has and doesn't list (version history without storage that keeps one).
    const before = tabs[dropAt]
    dockApi().moveTo(tab, group.id, before ? group.tabs.indexOf(before) : group.tabs.length)
    setDropAt(null)
    dockApi().setDragging(null)
  }

  return (
    <div
      role="tablist"
      aria-label={`${TAB_INFO[group.active].title} group`}
      className="flex h-9 shrink-0 items-stretch border-b border-line bg-chrome"
      onDragOver={(e) => over(e, tabs.length)}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setDropAt(null)}
      onDrop={drop}
    >
      <div className="scroll-thin flex min-w-0 items-stretch overflow-x-auto">
        {tabs.map((t, i) => (
          <Tab
            key={t}
            tab={t}
            active={group.active === t}
            focused={viewsShown > 1 && focusedView === t}
            dropBefore={dropAt === i}
            onDragOver={(e) => {
              const r = e.currentTarget.getBoundingClientRect()
              over(e, e.clientX < r.left + r.width / 2 ? i : i + 1)
            }}
          />
        ))}
        {dropAt === tabs.length && <span className="my-1.5 w-[2px] shrink-0 rounded-full bg-select" />}
      </div>
      <div className="flex-1" />
      <div ref={slotRef} className="flex shrink-0 items-center" />
      <span className="flex shrink-0 items-center pr-1">
        <IconButton
          label="Split right"
          hint="Move this tab to a new group at the right; or drag a tab to any edge"
          disabled={group.tabs.length < 2}
          className="!h-7 !w-7"
          onClick={() => dockApi().split(group.active, group.id, "right")}
        >
          <Columns2 size={14} />
        </IconButton>
      </span>
    </div>
  )
}

function Tab({ tab, active, focused, dropBefore, onDragOver }: { tab: DockTab; active: boolean; focused: boolean; dropBefore: boolean; onDragOver: (e: DragEvent<HTMLDivElement>) => void }) {
  const info = TAB_INFO[tab]
  return (
    <div
      role="tab"
      aria-label={info.title}
      aria-selected={active}
      tabIndex={active ? 0 : -1}
      draggable
      title={info.shortcut ? `${info.title} (${info.shortcut})` : info.title}
      onDragStart={(e) => {
        e.dataTransfer.setData(DOCK_MIME, tab)
        e.dataTransfer.effectAllowed = "move"
        // After the drag has begun: drawing every drop target under the pointer at once can cancel it.
        setTimeout(() => dockApi().setDragging(tab))
      }}
      onDragEnd={() => dockApi().setDragging(null)}
      onDragOver={onDragOver}
      onClick={() => activateTab(tab)}
      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && activateTab(tab)}
      // A middle click closes, as in a browser.
      onAuxClick={(e) => e.button === 1 && dockApi().close(tab)}
      className={`group/tab relative flex shrink-0 cursor-default select-none items-center gap-1.5 border-r border-line pl-3 pr-1 text-[12.5px] outline-none transition-colors focus-visible:bg-hover ${
        active ? "bg-surface font-[600] text-ink" : "text-ink-2 hover:bg-hover hover:text-ink"
      }`}
    >
      {dropBefore && <span className="absolute inset-y-1.5 -left-px w-[2px] rounded-full bg-select" />}
      {focused && <span className="absolute inset-x-0 top-0 h-[2px] bg-brand" />}
      {active && <span className="absolute inset-x-0 -bottom-px h-px bg-surface" />}
      <span className={active ? "text-ink-2" : "text-ink-3"}>{info.icon}</span>
      <span className="whitespace-nowrap">{info.title}</span>
      <button
        type="button"
        aria-label={`Close ${info.title}`}
        tabIndex={-1}
        onClick={(e) => {
          e.stopPropagation()
          dockApi().close(tab)
        }}
        className={`ml-0.5 flex size-5 items-center justify-center rounded-[4px] text-ink-3 hover:bg-chrome-2 hover:text-ink ${active ? "" : "opacity-0 group-hover/tab:opacity-100"}`}
      >
        <X size={12} />
      </button>
    </div>
  )
}

/** Which part of a group a point over it is: an edge (its outer quarter), or the middle. */
function zoneAt(e: DragEvent, el: HTMLElement): DropZone {
  const r = el.getBoundingClientRect()
  const fx = (e.clientX - r.left) / r.width
  const fy = (e.clientY - r.top) / r.height
  const edges: [DropZone, number][] = [
    ["left", fx],
    ["right", 1 - fx],
    ["top", fy],
    ["bottom", 1 - fy],
  ]
  const [zone, d] = edges.reduce((a, b) => (b[1] < a[1] ? b : a))
  return d < 0.25 ? zone : "center"
}

const PREVIEW: Record<DropZone, string> = {
  center: "inset-1.5",
  left: "inset-y-1.5 left-1.5 w-[calc(50%_-_0.375rem)]",
  right: "inset-y-1.5 right-1.5 w-[calc(50%_-_0.375rem)]",
  top: "inset-x-1.5 top-1.5 h-[calc(50%_-_0.375rem)]",
  bottom: "inset-x-1.5 bottom-1.5 h-[calc(50%_-_0.375rem)]",
}

/** Over a group's body while a tab is dragged: where it would land, and the drop that puts it there. */
function DropTarget({ group, tab }: { group: DockGroup; tab: DockTab }) {
  const [zone, setZone] = useState<DropZone | null>(null)
  // A group's only tab dropped on its own group goes nowhere.
  const self = group.tabs.length === 1 && group.tabs[0] === tab
  return (
    <div
      className="absolute inset-0 z-50"
      onDragOver={(e) => {
        if (self) return
        e.preventDefault()
        e.dataTransfer.dropEffect = "move"
        const z = zoneAt(e, e.currentTarget)
        if (z !== zone) setZone(z)
      }}
      onDragLeave={() => setZone(null)}
      onDrop={(e) => {
        if (self || !zone) return
        e.preventDefault()
        if (zone === "center") dockApi().moveTo(tab, group.id)
        else dockApi().split(tab, group.id, zone)
        dockApi().setDragging(null)
        if (isViewTab(tab)) uiApi().setView(tab)
      }}
    >
      {zone && <div className={`pointer-events-none absolute rounded-[8px] border-2 border-select/70 bg-select/15 transition-all duration-100 ${PREVIEW[zone]}`} />}
    </div>
  )
}

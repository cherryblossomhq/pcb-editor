import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from "react"
import { PcbEditor } from "../editor/pcb/PcbEditor"
import { SchematicEditor } from "../editor/schematic/SchematicEditor"
import { stopCleanup } from "../editor/schematic/cleanupAction"
import { stopTidy } from "../editor/schematic/tidyAction"
import { stopZoneFills } from "../store/analysis"
import { isTyping } from "../editor/viewport"
import { CanvasNotice } from "../panels/CanvasNotice"
import { ImportedNote } from "../kicadImport/ImportedNote"
import { PcbToolbar, SchematicToolbar } from "../panels/CanvasToolbar"
import { ChecksPanel } from "../panels/ChecksPanel"
import { CollabNotices } from "../panels/CollabNotices"
import { FollowFrame } from "../panels/Collaborators"
import { Inspector } from "../panels/Inspector"
import { HistoryPanel } from "../panels/HistoryPanel"
import { LibraryPanel } from "../panels/LibraryPanel"
import { PartEditor } from "../panels/PartEditor"
import { PreviewBanner } from "../panels/PreviewBanner"
import { SakuraPill } from "../panels/SakuraPill"
import { SaveNotice } from "../panels/SaveNotice"
import { SheetTabs } from "../panels/SheetTabs"
import { ShortcutsDialog } from "../panels/ShortcutsDialog"
import { PanelHeader, panelForKey, toolTitle } from "../panels/ToolsMenu"
import { TopBar } from "../panels/TopBar"
import { useEditorAccount } from "../store/account"
import { startBoardLease } from "../store/boardLease"
import { useCopilot } from "../store/copilotStore"
import { followLeader, guestName, guestUserId, startPresence, stopFollowing, usePresence } from "../store/presence"
import { projectApi, projectStorage, useProjectStore } from "../store/projectStore"
import { sheetUses } from "../model/sheets"
import { clampLayer } from "../model/stack"
import { COPILOT_WIDTH, TOOL_PANEL_WIDTH, toolPanelWidth } from "../store/settings"
import { TOOL_PANELS, uiApi, useUi, type ToolPanel } from "../store/uiStore"
import { ReadOnly } from "../ui/form"
import { PanelResizer } from "../ui/PanelResizer"

// three.js is large, and the copilot is only needed once its panel opens; load each when it does.
const Board3D = lazy(() => import("../editor/three/Board3D").then((m) => ({ default: m.Board3D })))
const CopilotPanel = lazy(() => import("../panels/CopilotPanel").then((m) => ({ default: m.CopilotPanel })))

const Loading = ({ dark = false }: { dark?: boolean }) => (
  <div className={`flex h-full items-center justify-center text-[12.5px] ${dark ? "text-ink-3" : "text-ink-2"}`}>Loading…</div>
)

function StatusBar() {
  const cursor = useUi((s) => s.cursor)
  const view = useUi((s) => s.view)
  const layer = useUi((s) => s.activeLayer)
  if (view === "3d") return null
  const unit = view === "pcb" ? "mm" : ""
  return (
    <div className="mono pointer-events-none absolute bottom-3 right-3 z-10 flex gap-3 rounded-[8px] bg-surface/90 px-2.5 py-1 text-[11.5px] text-ink-2 shadow-float">
      <span>
        {cursor ? `${cursor.x.toFixed(view === "pcb" ? 2 : 1)}, ${cursor.y.toFixed(view === "pcb" ? 2 : 1)} ${unit}` : " "}
      </span>
      <span>{view === "pcb" ? `grid 0.25 mm, ${layer} layer` : "grid 0.1"}</span>
    </div>
  )
}

/**
 * Be on the open project with everyone else who has it open: say what this tab is doing, draw
 * them (`store/presence.ts`), and mirror whoever the user follows.
 */
function useCollaboration() {
  const account = useEditorAccount()
  const accountRef = useRef(account)
  accountRef.current = account
  const projectId = useProjectStore((s) => s.project?.id)
  const sessionId = useProjectStore((s) => s.sessionId)
  const userId = account ? (account.user?.id ?? null) : guestUserId()
  useEffect(() => {
    const source = projectStorage()?.presence
    if (!projectId || !sessionId || !source) return
    const me = () => {
      const user = accountRef.current?.user
      return user ? { name: user.name || user.email, pictureUrl: user.pictureUrl ?? undefined } : { name: guestName() }
    }
    return startPresence(projectId, sessionId, source, me, userId)
  }, [projectId, sessionId, userId])
  // Who holds the board lease (a whole-board action running in some tab), and this tab's way to take it.
  useEffect(() => {
    const source = projectStorage()?.locks
    if (!projectId || !sessionId || !source) return
    return startBoardLease(projectId, sessionId, source, () => ({ name: accountRef.current?.user?.name || accountRef.current?.user?.email || guestName() }), userId)
  }, [projectId, sessionId, userId])
  useEffect(followLeader, [])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && usePresence.getState().following) stopFollowing()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])
}

/**
 * One tool panel at the right of the canvas, opened from the top bar (Tools, or the clock beside it), as wide as its
 * left edge is dragged (kept in this browser's settings, `panelWidths`). `room` is how wide it may
 * go from the width it is drawn at, so the canvas keeps its room.
 */
function ToolPanelColumn({ panel, viewer, room }: { panel: ToolPanel; viewer: boolean; room: (drawn: number) => number }) {
  const saved = useUi((s) => toolPanelWidth(panel, s.settings))
  const [dragWidth, setDragWidth] = useState<number | null>(null)
  const width = dragWidth ?? saved
  const limits = TOOL_PANEL_WIDTH[panel]
  return (
    <div className="relative flex shrink-0" style={{ width }}>
      <ToolPanelBody panel={panel} viewer={viewer} />
      <PanelResizer
        edge="left"
        label={`Resize ${toolTitle(panel)}`}
        width={width}
        min={limits.min}
        max={(drawn) => Math.min(limits.max, room(drawn))}
        initial={limits.initial}
        onResize={setDragWidth}
        onDone={(w) => {
          setDragWidth(null)
          const ui = useUi.getState()
          ui.updateSettings({ panelWidths: { ...ui.settings.panelWidths, [panel]: w } })
        }}
      />
    </div>
  )
}

function ToolPanelBody({ panel, viewer }: { panel: ToolPanel; viewer: boolean }) {
  if (panel === "parts") return <LibraryPanel />
  if (panel === "history") return <HistoryPanel />
  return (
    <aside aria-label={toolTitle(panel)} className="flex min-w-0 flex-1 flex-col border-l border-line bg-surface">
      <PanelHeader panel={panel} divider />
      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto">
        {/* A viewer reads every value and changes none: each section disables its controls. */}
        {panel === "inspect" ? (
          <ReadOnly.Provider value={viewer}>
            <Inspector />
          </ReadOnly.Provider>
        ) : (
          <ChecksPanel />
        )}
      </div>
    </aside>
  )
}

/** The canvas keeps at least this much room beside Sakura and the tool panels when either is dragged wider. */
const MIN_CANVAS = 360

/** However wide Sakura's panel was saved, a narrow canvas still shows this much beside it. */
const CANVAS_PEEK = 120

/** The width an element is drawn at, following it as the window or the panels beside it change. */
function useDrawnWidth(ref: RefObject<HTMLElement | null>) {
  const [width, setWidth] = useState(0)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(() => setWidth(el.clientWidth))
    ro.observe(el)
    setWidth(el.clientWidth)
    return () => ro.disconnect()
  }, [ref])
  return width
}

export function Editor() {
  useCollaboration()
  const view = useUi((s) => s.view)
  const openPanels = useUi((s) => s.panels)
  const copilotOpen = useUi((s) => s.copilotOpen)
  const viewer = useProjectStore((s) => s.role === "viewer")
  const hasHistory = !!projectStorage()?.history
  // The open tool panels in their places beside the canvas; version history only where storage keeps one.
  const panels = TOOL_PANELS.filter((p) => openPanels.includes(p) && (p !== "history" || hasHistory))
  // Sakura's width: the saved one, or where the pointer has it while its edge is dragged.
  const savedWidth = useUi((s) => s.settings.copilotWidth)
  const [dragWidth, setDragWidth] = useState<number | null>(null)
  const copilotWidth = dragWidth ?? savedWidth
  const mainRef = useRef<HTMLElement>(null)
  const mainWidth = useDrawnWidth(mainRef)
  // Sakura as drawn: a width saved in a wider window, or with fewer panels open, gives way to the canvas.
  const drawnCopilot = mainWidth ? Math.max(0, Math.min(copilotWidth, mainWidth - CANVAS_PEEK)) : copilotWidth
  // How much of the canvas Sakura's panel lies over: chrome anchored at the canvas's left or centre
  // is placed beside it (`ui/canvasInset.ts`), and a fit or a jump frames the room left.
  const inset = copilotOpen ? drawnCopilot : 0
  // How wide a tool panel may go from the width it is drawn at: the canvas beside Sakura keeps its room.
  const panelRoom = (drawn: number) => drawn + (mainRef.current?.clientWidth ?? 0) - inset - MIN_CANVAS

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey
      // ⌃L (Control, on a Mac too) opens and closes Sakura from anywhere, its own composer included.
      // Not ⌘L: Safari keeps that for its address bar and never hands it to the page.
      if (e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "l") {
        e.preventDefault()
        useUi.getState().toggleCopilot()
        return
      }
      // ⌘B opens and closes the menu of sheets, when the project has sheets, going to the schematic for it.
      if (mod && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "b") {
        const p = projectApi().project
        if (p && sheetUses(p).length > 1) {
          e.preventDefault()
          const ui = useUi.getState()
          ui.setView("schematic")
          ui.setSheetMenu(!ui.sheetMenuOpen)
        }
        return
      }
      if (isTyping(e)) return
      if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault()
        if (e.shiftKey) projectApi().redo()
        else projectApi().undo()
      } else if (mod && e.key.toLowerCase() === "y") {
        e.preventDefault()
        projectApi().redo()
      } else if (!mod && !e.altKey && e.key === "?") {
        e.preventDefault()
        useUi.getState().setShortcutsOpen(true)
      } else if (!mod && !e.altKey && !e.shiftKey && panelForKey(e.key.toLowerCase())) {
        // I and P show or hide Inspect and Parts; ⇧P is a drawing tool on both canvases.
        e.preventDefault()
        useUi.getState().togglePanel(panelForKey(e.key.toLowerCase())!)
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])

  // The active copper layer is one the board has: a project switch, a smaller layer count or an undo of a layer add would leave it on a layer that is gone.
  useEffect(() => {
    const fit = () => {
      const p = projectApi().project
      const ui = useUi.getState()
      if (p && clampLayer(p.board, ui.activeLayer) !== ui.activeLayer) ui.setActiveLayer(clampLayer(p.board, ui.activeLayer))
    }
    fit()
    return useProjectStore.subscribe(fit)
  }, [])

  // A tidy still running in its worker stops with the editor, and the worker with it.
  useEffect(() => stopTidy, [])
  useEffect(() => stopZoneFills, [])
  useEffect(() => stopCleanup, [])
  // Made a viewer while working: put down the drawing tools and stop what would only be refused.
  useEffect(() => {
    if (!viewer) return
    const ui = useUi.getState()
    ui.setSchTool("select")
    ui.setPcbTool("select")
    ui.stopPlacing()
    useCopilot.getState().stop()
    stopTidy()
    stopCleanup()
  }, [viewer])

  // A project opens on its root sheet, with no other project's part open in the part editor.
  const projectId = useProjectStore((s) => s.project?.id)
  useEffect(() => {
    uiApi().setSheet("")
    uiApi().openPartEditor(null)
  }, [projectId])

  return (
    <div className="flex h-full flex-col">
      <TopBar />
      <SaveNotice />
      <div className="flex min-h-0 flex-1">
        <main ref={mainRef} className="relative isolate flex min-w-0 flex-1 flex-col overflow-hidden" style={{ "--canvas-inset": `${inset}px` } as CSSProperties}>
          {/* Sakura lies over the canvas's left side rather than beside it, so opening it moves nothing on the canvas. */}
          {copilotOpen && (
            <aside
              aria-label="Sakura"
              className="absolute inset-y-0 left-0 z-40 flex flex-col border-r border-line bg-surface shadow-float"
              style={{ width: drawnCopilot }}
            >
              <Suspense fallback={<Loading />}>
                <CopilotPanel />
              </Suspense>
              <PanelResizer
                label="Resize Sakura"
                width={drawnCopilot}
                min={COPILOT_WIDTH.min}
                max={() => Math.min(COPILOT_WIDTH.max, (mainRef.current?.clientWidth ?? 0) - MIN_CANVAS)}
                initial={COPILOT_WIDTH.initial}
                onResize={setDragWidth}
                onDone={(w) => {
                  setDragWidth(null)
                  useUi.getState().updateSettings({ copilotWidth: w })
                }}
              />
            </aside>
          )}
          <div className="relative min-h-0 flex-1 overflow-hidden">
            {view === "schematic" && (
              <>
                <SchematicEditor />
                <SchematicToolbar />
              </>
            )}
            {view === "pcb" && (
              <>
                <PcbEditor />
                <PcbToolbar />
              </>
            )}
            {view === "3d" && (
              <div className="absolute inset-0">
                <Suspense fallback={<Loading dark />}>
                  <Board3D />
                </Suspense>
              </div>
            )}
            <StatusBar />
            <FollowFrame />
            <CollabNotices />
            <CanvasNotice />
            <ImportedNote />
            <PreviewBanner />
            {!copilotOpen && (
              <div className="pointer-events-none absolute bottom-3 left-3 z-10">
                <SakuraPill />
              </div>
            )}
          </div>
          {/* A project with sheets below Main: the sheets as tabs under the schematic, which open and close the tree (⌘B) too. */}
          {view === "schematic" && <SheetTabs />}
        </main>
        {panels.map((p) => (
          <ToolPanelColumn key={p} panel={p} viewer={viewer} room={panelRoom} />
        ))}
      </div>
      <PartEditor />
      <ShortcutsDialog />
    </div>
  )
}

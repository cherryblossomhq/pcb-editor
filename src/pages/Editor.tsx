import { lazy, memo, Suspense, useEffect, useRef } from "react"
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
import { Dock, TAB_INFO } from "../panels/Dock"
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
import { panelForKey, toolTitle } from "../panels/ToolsMenu"
import { TopBar } from "../panels/TopBar"
import { useEditorAccount } from "../store/account"
import { startBoardLease } from "../store/boardLease"
import { useCopilot } from "../store/copilotStore"
import { followLeader, guestName, guestUserId, startPresence, stopFollowing, usePresence } from "../store/presence"
import { projectApi, projectStorage, useProjectStore } from "../store/projectStore"
import { sheetUses } from "../model/sheets"
import { clampLayer } from "../model/stack"
import { defaultLayout, dockApi, isViewTab, type DockTab } from "../store/dock"
import { uiApi, useUi, type View } from "../store/uiStore"
import { Button } from "../ui/controls"
import { ReadOnly } from "../ui/form"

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

/** Whether a tab can show here: version history only where storage keeps one. */
const tabAvailable = (tab: DockTab) => tab !== "history" || !!projectStorage()?.history

/**
 * A view as a tab of the dock: its canvas, its toolbar, and (on the view with the keys) what floats
 * over the canvas: the status bar, notices, the follow frame and Sakura's pill. A press anywhere on
 * it gives it the keys.
 */
function ViewPane({ view }: { view: View }) {
  const focused = useUi((s) => s.view === view)
  const copilotOpen = useUi((s) => s.copilotOpen)
  return (
    <div
      className="flex min-h-0 flex-1 flex-col"
      onPointerDownCapture={() => {
        if (uiApi().view === view) return
        stopFollowing()
        uiApi().setView(view)
      }}
    >
      <div className="relative isolate min-h-0 flex-1 overflow-hidden">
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
        {focused && (
          <>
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
          </>
        )}
      </div>
      {/* A project with sheets below Main: the sheets as tabs under the schematic, which open and close the tree (⌘B) too. */}
      {view === "schematic" && <SheetTabs />}
    </div>
  )
}

/** What each tab of the dock holds. Memoised: the dock redraws while a tab is dragged, the canvases needn't. */
const TabBody = memo(function TabBody({ tab }: { tab: DockTab }) {
  const viewer = useProjectStore((s) => s.role === "viewer")
  if (isViewTab(tab)) return <ViewPane view={tab} />
  if (tab === "sakura")
    return (
      <aside aria-label="Sakura" className="flex min-h-0 flex-1 flex-col">
        <Suspense fallback={<Loading />}>
          <CopilotPanel />
        </Suspense>
      </aside>
    )
  if (tab === "parts") return <LibraryPanel />
  if (tab === "history") return <HistoryPanel />
  return (
    <aside aria-label={toolTitle(tab)} className="flex min-h-0 min-w-0 flex-1 flex-col bg-surface">
      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto">
        {/* A viewer reads every value and changes none: each section disables its controls. */}
        {tab === "inspect" ? (
          <ReadOnly.Provider value={viewer}>
            <Inspector />
          </ReadOnly.Provider>
        ) : (
          <ChecksPanel />
        )}
      </div>
    </aside>
  )
})

/** Everything closed: a way back to a view, or to the layout the editor starts with. */
function EmptyDock() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 rounded-[10px] border border-dashed border-line text-[12.5px] text-ink-2">
      <span>Nothing open</span>
      <div className="flex gap-1.5">
        {(["schematic", "pcb", "3d"] as const).map((v) => (
          <Button key={v} onClick={() => uiApi().setView(v)}>
            {TAB_INFO[v].icon}
            {TAB_INFO[v].title}
          </Button>
        ))}
        <Button variant="ghost" onClick={() => dockApi().setLayout(defaultLayout())}>
          Reset layout
        </Button>
      </div>
    </div>
  )
}

export function Editor() {
  useCollaboration()
  const viewer = useProjectStore((s) => s.role === "viewer")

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
      <main className="relative isolate flex min-h-0 flex-1 bg-chrome">
        <Dock Body={TabBody} available={tabAvailable} empty={<EmptyDock />} />
      </main>
      <PartEditor />
      <ShortcutsDialog />
    </div>
  )
}

import { Download, Eye, History, Redo2, Undo2, UserPlus } from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { goHome } from "../App"
import { useEditorAccount } from "../store/account"
import { isShown, useDock } from "../store/dock"
import { stopFollowing, usePresence } from "../store/presence"
import { projectApi, projectStorage, useProjectStore } from "../store/projectStore"
import { uiApi, useUi, type View } from "../store/uiStore"
import { IconButton, Segmented } from "../ui/controls"
import { Tooltip } from "../ui/Tooltip"
import { AccountMenu } from "./AccountMenu"
import { Collaborators, OfflinePill } from "./Collaborators"
import { toggleTab } from "./Dock"
import { ExportDialogHost } from "./ExportDialog"
import { SettingsMenu } from "./SettingsMenu"
import { ShareDialog } from "./ShareDialog"
import { PanelsMenu } from "./PanelsMenu"

/** The logo and the name at the top bar's left end, where a click leads back to every project. */
const BRAND = "flex size-7 shrink-0 items-center justify-center"

function BrandMark() {
  return <img src="/logo.svg" alt="" className="size-[18px]" />
}

const DIVIDER = <span aria-hidden className="mx-1 h-4 w-px shrink-0 bg-line" />

export function TopBar() {
  const name = useProjectStore((s) => s.project?.name ?? "")
  const canUndo = useProjectStore((s) => s.past.length > 0)
  const canRedo = useProjectStore((s) => s.future.length > 0)
  const view = useUi((s) => s.view)
  const viewer = useProjectStore((s) => s.role === "viewer")
  // Looking at an older version reads as a viewer, but the banner says so, and the project is not view only.
  const previewing = useProjectStore((s) => !!s.preview)
  const together = usePresence((s) => s.peers.length > 0)
  const [draft, setDraft] = useState(name)
  // Someone else's rename shows at once, except over a name the user is typing: theirs lands, then
  // the user's when they press Enter, as with any other value two people edit at once.
  const typing = useRef(false)
  // Whether a key was pressed in the field: a click in and out commits nothing, or the name it
  // showed when it was focused would land over someone else's rename made meanwhile.
  const typed = useRef(false)
  useEffect(() => {
    if (!typing.current) setDraft(name)
  }, [name])
  const [sharing, setSharing] = useState(false)
  const canShare = !!projectStorage()?.sharing
  const hasHistory = !!projectStorage()?.history
  const historyShown = useDock((s) => isShown(s.root, "history"))
  const [exporting, setExporting] = useState(false)
  // Someone signed out, on a project open to anyone with its link, has no projects to go back to.
  const signedOut = !!useEditorAccount()?.signIn

  return (
    // One slim row on the panels' own ground, so they start right under it: the project on the
    // left, the views in the middle, and the panels, sharing and export on the right.
    <header className="flex h-10 shrink-0 items-center gap-2 bg-chrome px-2">
      <div className="flex min-w-0 flex-1 items-center gap-0.5">
        {signedOut ? (
          <span className={BRAND}>
            <BrandMark />
          </span>
        ) : (
          <Tooltip label="All projects">
            <button aria-label="All projects" onClick={goHome} className={`${BRAND} rounded-[6px] hover:bg-chrome-2`}>
              <BrandMark />
            </button>
          </Tooltip>
        )}
        {DIVIDER}
        <input
          aria-label="Project name"
          readOnly={viewer}
          className={`h-7 min-w-[6ch] max-w-[260px] truncate rounded-[6px] [field-sizing:content] border border-transparent bg-transparent px-2 text-[13px] font-[600] text-ink outline-none ${viewer ? "" : "hover:border-line focus:border-select focus:bg-surface"}`}
          value={draft}
          onChange={(e) => {
            typed.current = true
            setDraft(e.target.value)
          }}
          onFocus={() => {
            typing.current = true
            typed.current = false
          }}
          onBlur={() => {
            typing.current = false
            const v = draft.trim()
            if (typed.current && v && v !== name) projectApi().commit((p) => ({ ...p, name: v, updatedAt: Date.now() }))
            else setDraft(name)
          }}
          onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
        />
        {viewer && !previewing && (
          <Tooltip label="View only" hint={signedOut ? "You can look around, select, run checks and export. Sign in to do more." : "You can look around, select, run checks and export. Ask the owner for edit access to change it."}>
            <span className="flex h-6 shrink-0 items-center gap-1 rounded-full bg-chrome-2 px-2 text-[11.5px] font-[600] text-ink-2">
              <Eye size={12} />
              View only
            </span>
          </Tooltip>
        )}
      </div>

      <Segmented<View>
        value={view}
        onChange={(v) => {
          // Taking another view is taking the view back from whoever this tab follows.
          stopFollowing()
          uiApi().setView(v)
        }}
        options={[
          { value: "schematic", label: "Schematic" },
          { value: "pcb", label: "PCB" },
          { value: "3d", label: "3D" },
        ]}
      />

      {/* Never narrower than what it holds: in a narrow window the project's name gives way, not these, which would slide over the views. */}
      <div className="flex flex-1 items-center justify-end gap-0.5">
        {/* Sakura and the tool panels, shown or hidden. */}
        <PanelsMenu />
        {DIVIDER}
        <OfflinePill />
        <Collaborators />
        {canShare && (
          <IconButton label="Share" hint="Invite people, or share the project's link" onClick={() => setSharing(true)}>
            <UserPlus size={16} />
          </IconButton>
        )}
        {hasHistory && (
          // Opens in the right panel, with the other tools; lit while it shows.
          <IconButton label="Version history" hint="Every saved version, to look at, restore or fork" active={historyShown} onClick={() => toggleTab("history")}>
            <History size={16} />
          </IconButton>
        )}
        <IconButton label="Export" hint="Fabrication files, BOM, KiCad, Altium, STEP and more" onClick={() => setExporting(true)}>
          <Download size={16} />
        </IconButton>
        {DIVIDER}
        <IconButton label="Undo" shortcut="⌘Z" hint={together ? "Undoes your own changes, not other people's" : undefined} disabled={!canUndo || viewer} onClick={() => projectApi().undo()}>
          <Undo2 size={16} />
        </IconButton>
        <IconButton label="Redo" shortcut="⇧⌘Z" disabled={!canRedo || viewer} onClick={() => projectApi().redo()}>
          <Redo2 size={16} />
        </IconButton>
        {DIVIDER}
        <SettingsMenu onShortcuts={() => uiApi().setShortcutsOpen(true)} />
        <AccountMenu />
      </div>
      {sharing && <ShareDialog onClose={() => setSharing(false)} />}
      <ExportDialogHost open={exporting} onClose={() => setExporting(false)} />
    </header>
  )
}

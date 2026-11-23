import { create } from "zustand"

/**
 * The editor's dock: every view (Schematic, PCB, 3D) and every panel (Sakura, Inspect, Parts, Checks,
 * Version history) is a tab, and tabs sit in groups laid out in rows and columns, as VS Code lays
 * out its editors. A tab is dragged to another group, or to a group's edge to split it; the edges
 * between groups are dragged to resize them. Each tab is open at most once.
 *
 * The layout is this browser's, kept across projects (`DOCK_KEY`), as the panel widths were.
 */

export type DockTab = "schematic" | "pcb" | "3d" | "sakura" | "inspect" | "parts" | "checks" | "history"
export const DOCK_TABS: DockTab[] = ["schematic", "pcb", "3d", "sakura", "inspect", "parts", "checks", "history"]
export const VIEW_TABS = ["schematic", "pcb", "3d"] as const satisfies DockTab[]
export const TOOL_TABS = ["inspect", "parts", "checks", "history"] as const satisfies DockTab[]

export const isViewTab = (t: DockTab): t is (typeof VIEW_TABS)[number] => (VIEW_TABS as readonly DockTab[]).includes(t)

export interface DockGroup {
  kind: "group"
  id: string
  tabs: DockTab[]
  active: DockTab
}

export interface DockSplit {
  kind: "split"
  id: string
  /** `row`: children side by side; `col`: stacked. */
  dir: "row" | "col"
  children: DockNode[]
  /** Each child's share of the split, summing to 1. */
  sizes: number[]
}

export type DockNode = DockGroup | DockSplit

/** Where a tab dropped on a group goes: into it, or into a new group beside it. */
export type DropZone = "center" | "left" | "right" | "top" | "bottom"

let seq = 0
const newId = (kind: "g" | "s") => `${kind}${Date.now().toString(36)}${(seq++).toString(36)}`

const group = (tabs: DockTab[], active = tabs[0]): DockGroup => ({ kind: "group", id: newId("g"), tabs, active })

export function defaultLayout(): DockNode {
  return {
    kind: "split",
    id: newId("s"),
    dir: "row",
    children: [group(["schematic", "pcb", "3d"]), group(["inspect", "parts", "checks"])],
    sizes: [0.76, 0.24],
  }
}

/** Schematic and PCB side by side, the tools at the right: the layout for cross-checking a board against its schematic. */
export function sideBySideLayout(): DockNode {
  return {
    kind: "split",
    id: newId("s"),
    dir: "row",
    children: [group(["schematic"]), group(["pcb", "3d"]), group(["inspect", "parts", "checks"])],
    sizes: [0.39, 0.39, 0.22],
  }
}

// ---------- reading a layout ----------

export function groups(node: DockNode | null): DockGroup[] {
  if (!node) return []
  return node.kind === "group" ? [node] : node.children.flatMap(groups)
}

export const groupOf = (root: DockNode | null, tab: DockTab) => groups(root).find((g) => g.tabs.includes(tab)) ?? null

export const hasTab = (root: DockNode | null, tab: DockTab) => !!groupOf(root, tab)

/** Shown: open and the active tab of its group. */
export const isShown = (root: DockNode | null, tab: DockTab) => groupOf(root, tab)?.active === tab

export const shownTabs = (root: DockNode | null) => groups(root).map((g) => g.active)

// ---------- changing a layout (pure; each returns a new tree, or null for an empty dock) ----------

function mapGroups(node: DockNode, f: (g: DockGroup) => DockNode | null): DockNode | null {
  if (node.kind === "group") return f(node)
  const children: DockNode[] = []
  const sizes: number[] = []
  node.children.forEach((c, i) => {
    const next = mapGroups(c, f)
    if (next) {
      children.push(next)
      sizes.push(node.sizes[i] ?? 1 / node.children.length)
    }
  })
  return normalize({ ...node, children, sizes })
}

/** Drop empty groups, fold a split of one child into the child, and a split into a parent going the same way. */
function normalize(node: DockNode | null): DockNode | null {
  if (!node) return null
  if (node.kind === "group") {
    if (!node.tabs.length) return null
    return node.tabs.includes(node.active) ? node : { ...node, active: node.tabs[0] }
  }
  const children: DockNode[] = []
  const sizes: number[] = []
  node.children.forEach((c, i) => {
    const n = normalize(c)
    if (!n) return
    const share = node.sizes[i] ?? 1 / node.children.length
    if (n.kind === "split" && n.dir === node.dir) {
      n.children.forEach((cc, j) => {
        children.push(cc)
        sizes.push(share * n.sizes[j])
      })
    } else {
      children.push(n)
      sizes.push(share)
    }
  })
  if (!children.length) return null
  if (children.length === 1) return children[0]
  const total = sizes.reduce((a, b) => a + b, 0) || 1
  return { ...node, children, sizes: sizes.map((s) => s / total) }
}

export function removeTab(root: DockNode | null, tab: DockTab): DockNode | null {
  if (!root) return null
  return mapGroups(root, (g) => {
    if (!g.tabs.includes(tab)) return g
    const at = g.tabs.indexOf(tab)
    const tabs = g.tabs.filter((t) => t !== tab)
    if (!tabs.length) return null
    // Closing the shown tab shows its neighbour, as a browser's tabs do.
    return { ...g, tabs, active: g.active === tab ? tabs[Math.min(at, tabs.length - 1)] : g.active }
  })
}

export function activate(root: DockNode | null, tab: DockTab): DockNode | null {
  if (!root || isShown(root, tab)) return root
  return mapGroups(root, (g) => (g.tabs.includes(tab) ? { ...g, active: tab } : g))
}

/** Put `tab` into the group `groupId` at `index` (the end by default), from wherever it was. */
export function moveToGroup(root: DockNode | null, tab: DockTab, groupId: string, index?: number): DockNode | null {
  const target = groups(root).find((g) => g.id === groupId)
  if (!root || !target) return root
  // Within one group: a reorder, counted before the tab leaves its place.
  let at = index ?? target.tabs.length
  const from = target.tabs.indexOf(tab)
  if (from >= 0 && from < at) at--
  const without = target.tabs.length === 1 && from === 0 ? root : removeTab(root, tab)
  if (!without) return root
  return mapGroups(without, (g) => {
    if (g.id !== groupId) return g
    const tabs = g.tabs.filter((t) => t !== tab)
    tabs.splice(Math.max(0, Math.min(at, tabs.length)), 0, tab)
    return { ...g, tabs, active: tab }
  })
}

/** Put `tab` in a new group on one side of the group `groupId`, splitting it. */
export function splitGroup(root: DockNode | null, tab: DockTab, groupId: string, zone: Exclude<DropZone, "center">, share = 0.5): DockNode | null {
  const target = groups(root).find((g) => g.id === groupId)
  if (!root || !target) return root
  // A group's only tab can't be split away from itself.
  if (target.tabs.length === 1 && target.tabs[0] === tab) return root
  const dir: DockSplit["dir"] = zone === "left" || zone === "right" ? "row" : "col"
  const before = zone === "left" || zone === "top"
  const fresh = group([tab])
  const placed = (node: DockNode): DockNode | null => {
    if (node.kind === "group") {
      if (node.id !== groupId) return node
      const g = { ...node, tabs: node.tabs.filter((t) => t !== tab) }
      if (!g.tabs.includes(g.active)) g.active = g.tabs[0]
      return { kind: "split", id: newId("s"), dir, children: before ? [fresh, g] : [g, fresh], sizes: before ? [share, 1 - share] : [1 - share, share] }
    }
    return { ...node, children: node.children.map((c) => placed(c)).filter((c): c is DockNode => !!c) }
  }
  // Take the tab out of every other group first; the target keeps its place in the tree while it does.
  const without = mapGroups(root, (g) => (g.id === groupId || !g.tabs.includes(tab) ? g : g.tabs.length === 1 ? null : { ...g, tabs: g.tabs.filter((t) => t !== tab) }))
  return normalize(without ? placed(without) : null)
}

/** A new group with `tab` at one edge of the whole dock, taking `share` of it. */
export function dockAtEdge(root: DockNode | null, tab: DockTab, edge: Exclude<DropZone, "center">, share: number): DockNode {
  const without = removeTab(root, tab)
  const fresh = group([tab])
  if (!without) return fresh
  const dir: DockSplit["dir"] = edge === "left" || edge === "right" ? "row" : "col"
  const before = edge === "left" || edge === "top"
  return normalize({ kind: "split", id: newId("s"), dir, children: before ? [fresh, without] : [without, fresh], sizes: before ? [share, 1 - share] : [1 - share, share] })!
}

export function setSizes(root: DockNode | null, splitId: string, sizes: number[]): DockNode | null {
  if (!root || root.kind === "group") return root
  if (root.id === splitId) return { ...root, sizes }
  return { ...root, children: root.children.map((c) => setSizes(c, splitId, sizes)!) }
}

/**
 * Open a tab that isn't in the dock: where it was last, or beside its kind (a view with the first
 * group of views, a tool with the last group of tools, the right panel), or at the edge of the dock
 * its kind keeps to (Sakura left, the tools right).
 */
export function openTab(root: DockNode | null, tab: DockTab, lastGroup?: string): DockNode {
  if (root && hasTab(root, tab)) return activate(root, tab)!
  const all = groups(root)
  const last = lastGroup ? all.find((g) => g.id === lastGroup) : undefined
  const kin: readonly DockTab[] = isViewTab(tab) ? VIEW_TABS : tab === "sakura" ? [] : TOOL_TABS
  const kinGroups = all.filter((g) => g.tabs.some((t) => kin.includes(t)))
  const near = last ?? (isViewTab(tab) ? kinGroups[0] : kinGroups.at(-1))
  if (root && near) return moveToGroup(root, tab, near.id)!
  if (isViewTab(tab)) {
    // No view open: the views go in the middle, the largest group being where the canvas was.
    const biggest = all[0]
    return biggest ? splitGroup(root, tab, biggest.id, "left", 0.7)! : group([tab])
  }
  return dockAtEdge(root, tab, tab === "sakura" ? "left" : "right", tab === "sakura" ? 0.26 : 0.24)
}

// ---------- reading a stored layout ----------

function readNode(raw: unknown, seen: Set<DockTab>): DockNode | null {
  if (!raw || typeof raw !== "object") return null
  const r = raw as Record<string, unknown>
  if (r.kind === "group" && Array.isArray(r.tabs)) {
    const tabs = r.tabs.filter((t): t is DockTab => DOCK_TABS.includes(t as DockTab) && !seen.has(t as DockTab))
    tabs.forEach((t) => seen.add(t))
    if (!tabs.length) return null
    return { kind: "group", id: typeof r.id === "string" ? r.id : newId("g"), tabs, active: tabs.includes(r.active as DockTab) ? (r.active as DockTab) : tabs[0] }
  }
  if (r.kind === "split" && (r.dir === "row" || r.dir === "col") && Array.isArray(r.children)) {
    const sizes = Array.isArray(r.sizes) ? r.sizes : []
    const kids: DockNode[] = []
    const shares: number[] = []
    r.children.forEach((c, i) => {
      const n = readNode(c, seen)
      if (!n) return
      kids.push(n)
      const s = sizes[i]
      shares.push(typeof s === "number" && Number.isFinite(s) && s > 0 ? s : 1)
    })
    return normalize({ kind: "split", id: typeof r.id === "string" ? r.id : newId("s"), dir: r.dir, children: kids, sizes: shares })
  }
  return null
}

export function readLayout(raw: unknown): DockNode | null {
  return normalize(readNode(raw, new Set()))
}

// ---------- the store ----------

const DOCK_KEY = "cherryblossom:editor:dock"

function load(): DockNode | null {
  try {
    const raw = localStorage.getItem(DOCK_KEY)
    if (raw) return readLayout(JSON.parse(raw))
  } catch {
    // storage unavailable or unreadable: the default layout
  }
  return defaultLayout()
}

function save(root: DockNode | null) {
  try {
    localStorage.setItem(DOCK_KEY, JSON.stringify(root))
  } catch {
    // storage unavailable; the layout lasts for this visit
  }
}

interface DockState {
  root: DockNode | null
  /** The group each tab was last in, so a closed tab opens where it was. */
  lastGroup: Partial<Record<DockTab, string>>
  /** The tab being dragged, while it is: every group shows where it would land. */
  dragging: DockTab | null
  open: (tab: DockTab) => void
  close: (tab: DockTab) => void
  /** Show a tab: hidden behind another, or not open at all. */
  reveal: (tab: DockTab) => void
  moveTo: (tab: DockTab, groupId: string, index?: number) => void
  split: (tab: DockTab, groupId: string, zone: Exclude<DropZone, "center">) => void
  resize: (splitId: string, sizes: number[]) => void
  setDragging: (tab: DockTab | null) => void
  setLayout: (root: DockNode | null) => void
}

export const useDock = create<DockState>((set, get) => {
  const commit = (root: DockNode | null) => {
    if (root === get().root) return
    const lastGroup = { ...get().lastGroup }
    for (const g of groups(get().root)) for (const t of g.tabs) lastGroup[t] = g.id
    for (const g of groups(root)) for (const t of g.tabs) lastGroup[t] = g.id
    save(root)
    set({ root, lastGroup })
  }
  return {
    root: load(),
    lastGroup: {},
    dragging: null,
    open: (tab) => commit(openTab(get().root, tab, get().lastGroup[tab])),
    close: (tab) => commit(removeTab(get().root, tab)),
    reveal: (tab) => commit(hasTab(get().root, tab) ? activate(get().root, tab) : openTab(get().root, tab, get().lastGroup[tab])),
    moveTo: (tab, groupId, index) => commit(moveToGroup(get().root, tab, groupId, index)),
    split: (tab, groupId, zone) => commit(splitGroup(get().root, tab, groupId, zone)),
    resize: (splitId, sizes) => commit(setSizes(get().root, splitId, sizes)),
    setDragging: (dragging) => set({ dragging }),
    setLayout: (root) => commit(root),
  }
})

export const dockApi = () => useDock.getState()

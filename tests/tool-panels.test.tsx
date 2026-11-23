// @vitest-environment jsdom
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { drawToolForKey } from "../src/editor/pcb/shapeEditing"
import { ShortcutsDialog } from "../src/panels/ShortcutsDialog"
import { panelForKey, ToolsMenu } from "../src/panels/ToolsMenu"
import { TopBar } from "../src/panels/TopBar"
import { connectProjectStorage } from "../src/store/projectStore"
import type { SharingSource } from "../src/store/sharing"
import { dockApi, groupOf, useDock } from "../src/store/dock"
import { uiApi, useUi } from "../src/store/uiStore"
import { memoryStorage } from "./memoryStorage"

// The tool panels (Parts, Inspect, Checks, version history): tabs of the dock, each opened from the
// top bar's Tools menu or (version history) its own button beside it, beside the other tools.

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

// The views alone, no tool open.
beforeEach(() => {
  dockApi().setLayout({ kind: "group", id: "views", tabs: ["schematic", "pcb", "3d"], active: "schematic" })
  useDock.setState({ lastGroup: {} })
})

describe("tool panels", () => {
  it("are shown or hidden by I and P, while ⇧P is the polygon (and the schematic's line)", () => {
    expect(panelForKey("i")).toBe("inspect")
    expect(panelForKey("p")).toBe("parts")
    expect(panelForKey("[")).toBeUndefined()
    expect(drawToolForKey("p", true)).toBe("polygon")
    expect(drawToolForKey("p", false)).toBeUndefined()
    expect(drawToolForKey("d", false)).toBe("line")
  })

  it("open and close one at a time, each on its own", () => {
    uiApi().openPanel("inspect")
    uiApi().openPanel("checks")
    expect(uiApi().panels).toEqual(["inspect", "checks"])
    uiApi().closePanel("inspect")
    expect(uiApi().panels).toEqual(["checks"])
    uiApi().togglePanel("checks")
    expect(uiApi().panels).toEqual([])
  })

  it("open as tabs of one group beside the views, and a toggle brings one behind another to the front before closing it", () => {
    uiApi().openPanel("parts")
    uiApi().openPanel("inspect")
    const tools = groupOf(useDock.getState().root, "parts")!
    expect(tools.tabs).toEqual(["parts", "inspect"])
    expect(tools.active).toBe("inspect")
    expect(groupOf(useDock.getState().root, "schematic")!.id).not.toBe(tools.id)
    uiApi().togglePanel("parts")
    expect(uiApi().panels).toEqual(["inspect", "parts"])
    expect(groupOf(useDock.getState().root, "parts")!.active).toBe("parts")
    uiApi().togglePanel("parts")
    expect(uiApi().panels).toEqual(["inspect"])
  })

  it("open where they were last closed", () => {
    uiApi().openPanel("checks")
    const at = groupOf(useDock.getState().root, "checks")!.id
    dockApi().moveTo("checks", "views")
    uiApi().closePanel("checks")
    uiApi().openPanel("checks")
    expect(groupOf(useDock.getState().root, "checks")!.id).toBe("views")
    expect(at).not.toBe("views")
  })
})

describe("the Tools menu", () => {
  let host: HTMLDivElement
  let root: Root
  beforeEach(() => {
    host = document.createElement("div")
    document.body.appendChild(host)
    root = createRoot(host)
    act(() => root.render(<ToolsMenu />))
  })
  afterEach(() => {
    act(() => root.unmount())
    host.remove()
  })

  const open = () => act(() => host.querySelector<HTMLButtonElement>("button[aria-haspopup=menu]")!.click())
  const items = () => [...host.querySelectorAll<HTMLButtonElement>("[role=menuitemcheckbox]")]

  it("lists the tools, Inspect first, checks the open ones, and shows or hides one per click", () => {
    uiApi().openPanel("inspect")
    open()
    // No version history here: this browser's storage keeps none.
    expect(items().map((b) => [b.textContent, b.getAttribute("aria-checked")])).toEqual([
      ["InspectI", "true"],
      ["PartsP", "false"],
      ["Rule checks", "false"],
    ])
    act(() => items()[2].click())
    expect(uiApi().panels).toEqual(["inspect", "checks"])
    expect(host.querySelector("[role=menu]")).toBeNull()
    // Inspect is behind Rule checks now: the first click brings it to the front, the second closes it.
    open()
    act(() => items()[0].click())
    expect(uiApi().panels).toEqual(["inspect", "checks"])
    open()
    act(() => items()[0].click())
    expect(uiApi().panels).toEqual(["checks"])
  })

  it("ends with Export, which opens the Export dialog rather than a panel", () => {
    open()
    const exportRow = [...host.querySelectorAll<HTMLButtonElement>("[role=menuitem]")].at(-1)!
    expect(exportRow.textContent).toBe("Export")
    expect(host.querySelector("[role=menu]")!.lastElementChild).toBe(exportRow)
  })
})

describe("the top bar beside Tools", () => {
  let host: HTMLDivElement
  let root: Root
  beforeEach(() => {
    host = document.createElement("div")
    document.body.appendChild(host)
    root = createRoot(host)
  })
  afterEach(() => {
    act(() => root.unmount())
    host.remove()
    connectProjectStorage(null)
  })

  const button = (name: string) => host.querySelector<HTMLButtonElement>(`header button[aria-label="${name}"]`)

  it("has Version history and Share as buttons of their own, where storage keeps a history and shares", () => {
    connectProjectStorage({ ...memoryStorage().storage, sharing: {} as SharingSource })
    act(() => root.render(<TopBar />))
    const history = button("Version history")!
    expect(history.getAttribute("aria-pressed")).toBe("false")
    act(() => history.click())
    expect(uiApi().panels).toEqual(["history"])
    expect(history.getAttribute("aria-pressed")).toBe("true")
    act(() => history.click())
    expect(uiApi().panels).toEqual([])
    expect(button("Share")).not.toBeNull()
    // Neither is in a menu any more.
    act(() => host.querySelector<HTMLButtonElement>("button[aria-haspopup=menu]")!.click())
    expect(host.querySelector("[role=menu]")!.textContent).not.toContain("Version history")
    act(() => button("Settings")!.click())
    expect(host.querySelector("[role=menu][aria-label=Settings]")!.textContent).not.toContain("Share")
  })

  it("has neither where this browser keeps the projects", () => {
    act(() => root.render(<TopBar />))
    expect(button("Version history")).toBeNull()
    expect(button("Share")).toBeNull()
  })
})

describe("keyboard shortcuts", () => {
  let host: HTMLDivElement
  let root: Root
  beforeEach(() => {
    host = document.createElement("div")
    document.body.appendChild(host)
    root = createRoot(host)
    useUi.setState({ shortcutsOpen: false })
    act(() =>
      root.render(
        <>
          <TopBar />
          <ShortcutsDialog />
        </>,
      ),
    )
  })
  afterEach(() => {
    act(() => root.unmount())
    host.remove()
  })

  it("open from the Settings menu, list every canvas's keys, and close on Escape", () => {
    act(() => host.querySelector<HTMLButtonElement>('button[aria-label="Settings"]')!.click())
    const row = [...host.querySelectorAll<HTMLButtonElement>("[role=menuitem]")].find((b) => b.textContent?.startsWith("Keyboard shortcuts"))!
    expect(row.getAttribute("aria-keyshortcuts")).toBe("?")
    act(() => row.click())
    const dialog = host.querySelector("[role=dialog]")!
    expect(dialog.getAttribute("aria-labelledby")).toBe("shortcuts-title")
    expect([...dialog.querySelectorAll("section")].map((s) => s.getAttribute("aria-label"))).toEqual(["Everywhere", "Schematic", "PCB", "While routing"])
    const keysOf = (does: string) => [...dialog.querySelectorAll("dt")].find((d) => d.textContent === does)!.nextElementSibling!.textContent
    expect(keysOf("Show or hide Inspect")).toBe("I")
    expect(keysOf("Show or hide Parts")).toBe("P")
    expect(keysOf("Line")).toBe("⇧P")
    expect(keysOf("Polygon")).toBe("⇧P")
    // Escape closes it.
    act(() => void window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })))
    expect(host.querySelector("[role=dialog]")).toBeNull()
  })
})

// @vitest-environment jsdom
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { drawToolForKey } from "../src/editor/pcb/shapeEditing"
import { ShortcutsDialog } from "../src/panels/ShortcutsDialog"
import { panelForKey, ViewsMenu } from "../src/panels/ViewsMenu"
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

describe("the Views menu", () => {
  let host: HTMLDivElement
  let root: Root
  beforeEach(() => {
    host = document.createElement("div")
    document.body.appendChild(host)
    root = createRoot(host)
    act(() => root.render(<ViewsMenu />))
  })
  afterEach(() => {
    act(() => root.unmount())
    host.remove()
  })

  const open = () => act(() => host.querySelector<HTMLButtonElement>("button[aria-haspopup=menu]")!.click())
  const items = () => [...host.querySelectorAll<HTMLButtonElement>("[role=menuitemcheckbox]")]
  const item = (name: string) => items().find((b) => b.textContent?.startsWith(name))!

  it("lists every tab, the canvases first, checks the open ones, and shows or hides one per click", () => {
    open()
    // No version history here: this browser's storage keeps none.
    expect(items().map((b) => [b.textContent, b.getAttribute("aria-checked")])).toEqual([
      ["Schematic", "true"],
      ["PCB", "true"],
      ["3D", "true"],
      ["Sakura⌃L", "false"],
      ["InspectI", "false"],
      ["PartsP", "false"],
      ["Rule checks", "false"],
    ])
    act(() => item("Rule checks").click())
    expect(uiApi().panels).toEqual(["checks"])
    expect(host.querySelector("[role=menu]")).toBeNull()
    open()
    act(() => item("Inspect").click())
    expect(uiApi().panels).toEqual(["inspect", "checks"])
    // Inspect is in front of Rule checks now: a click hides it.
    open()
    act(() => item("Inspect").click())
    expect(uiApi().panels).toEqual(["checks"])
  })

  it("ends with the layouts to start from", () => {
    open()
    const rows = [...host.querySelectorAll<HTMLButtonElement>("[role=menuitem]")]
    expect(rows.map((b) => b.textContent)).toEqual(["Schematic beside PCB", "Reset layout"])
    expect(host.querySelector("[role=menu]")!.lastElementChild).toBe(rows.at(-1))
  })
})

describe("the top bar", () => {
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

  it("has Share and Export as buttons of their own, and Version history in Views, where storage keeps a history and shares", () => {
    connectProjectStorage({ ...memoryStorage().storage, sharing: {} as SharingSource })
    act(() => root.render(<TopBar />))
    expect(button("Share")).not.toBeNull()
    expect(button("Export")).not.toBeNull()
    // No views of its own: the dock's tabs and the Views menu choose them.
    expect(host.querySelector("[role=tab]")).toBeNull()
    act(() => host.querySelector<HTMLButtonElement>("button[aria-haspopup=menu]")!.click())
    const history = [...host.querySelectorAll<HTMLButtonElement>("[role=menuitemcheckbox]")].find((b) => b.textContent === "Version history")!
    act(() => history.click())
    expect(uiApi().panels).toEqual(["history"])
    act(() => button("Settings")!.click())
    expect(host.querySelector("[role=menu][aria-label=Settings]")!.textContent).not.toContain("Share")
  })

  it("has no Share, and no Version history in Views, where this browser keeps the projects", () => {
    act(() => root.render(<TopBar />))
    expect(button("Share")).toBeNull()
    expect(button("Export")).not.toBeNull()
    act(() => host.querySelector<HTMLButtonElement>("button[aria-haspopup=menu]")!.click())
    expect(host.querySelector("[role=menu][aria-label=Views]")!.textContent).not.toContain("Version history")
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

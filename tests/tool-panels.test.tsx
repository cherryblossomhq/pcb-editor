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
import { Dock } from "../src/panels/Dock"
import { dockApi, groupOf, groups, useDock } from "../src/store/dock"
import { uiApi, useUi } from "../src/store/uiStore"
import { memoryStorage } from "./memoryStorage"

// The tool panels (Parts, Inspect, Checks, version history): tabs of the dock, each opened from the
// top bar's Views menu, a group's + menu or (version history) its own button beside Share.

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

describe("Sakura's composer", () => {
  it("takes the focus when Sakura is asked for, and not when its tab opens some other way", () => {
    uiApi().setCopilotOpen(true)
    expect(uiApi().copilotOpen).toBe(true)
    expect(uiApi().copilotFocus).toBe(true)
    // Closed by its tab's x: nothing is left asking.
    dockApi().close("sakura")
    expect(uiApi().copilotFocus).toBe(false)
    // Opened by the layout (a kept one, Reset layout, a tab moved): the keys stay where they are.
    dockApi().open("sakura")
    expect(uiApi().copilotOpen).toBe(true)
    expect(uiApi().copilotFocus).toBe(false)
    // ⌃L closes it, and opening it again asks for the composer.
    uiApi().toggleCopilot()
    expect(uiApi().copilotOpen).toBe(false)
    uiApi().toggleCopilot()
    expect(uiApi().copilotFocus).toBe(true)
    uiApi().setCopilotOpen(false)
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

  it("has a Version history button beside Share, opening it in the right panel, lit while it shows", () => {
    dockApi().setLayout({ kind: "split", id: "r", dir: "row", sizes: [0.4, 0.3, 0.3], children: [
      { kind: "group", id: "left", tabs: ["parts"], active: "parts" },
      { kind: "group", id: "views", tabs: ["schematic"], active: "schematic" },
      { kind: "group", id: "right", tabs: ["inspect"], active: "inspect" },
    ] })
    connectProjectStorage({ ...memoryStorage().storage, sharing: {} as SharingSource })
    act(() => root.render(<TopBar />))
    const history = button("Version history")!
    const order = [...host.querySelectorAll("header button[aria-label]")].map((b) => b.getAttribute("aria-label"))
    expect(order.indexOf("Version history") - order.indexOf("Share")).toBe(1)
    expect(history.getAttribute("aria-pressed")).toBe("false")
    act(() => history.click())
    expect(groupOf(useDock.getState().root, "history")!.id).toBe("right")
    expect(history.getAttribute("aria-pressed")).toBe("true")
    act(() => history.click())
    expect(uiApi().panels).toEqual(["inspect", "parts"])
    expect(history.getAttribute("aria-pressed")).toBe("false")
  })

  it("has no Share, and no Version history in Views, where this browser keeps the projects", () => {
    act(() => root.render(<TopBar />))
    expect(button("Share")).toBeNull()
    expect(button("Export")).not.toBeNull()
    act(() => host.querySelector<HTMLButtonElement>("button[aria-haspopup=menu]")!.click())
    expect(host.querySelector("[role=menu][aria-label=Views]")!.textContent).not.toContain("Version history")
    expect(button("Version history")).toBeNull()
  })
})

describe("a group's + menu", () => {
  let host: HTMLDivElement
  let root: Root
  beforeEach(() => {
    dockApi().setLayout({ kind: "split", id: "r", dir: "row", sizes: [0.7, 0.3], children: [
      { kind: "group", id: "views", tabs: ["schematic", "pcb"], active: "schematic" },
      { kind: "group", id: "tools", tabs: ["inspect"], active: "inspect" },
    ] })
    host = document.createElement("div")
    document.body.appendChild(host)
    root = createRoot(host)
    act(() => root.render(<Dock Body={() => null} available={(t) => t !== "history"} empty={null} />))
  })
  afterEach(() => {
    act(() => root.unmount())
    host.remove()
  })

  const plus = (group: number) => host.querySelectorAll<HTMLButtonElement>('button[aria-label="Add a tab"]')[group]
  const menu = () => document.querySelector("[role=menu][aria-label='Add a tab']")
  const item = (name: string) => [...menu()!.querySelectorAll<HTMLButtonElement>("[role=menuitemcheckbox]")].find((b) => b.textContent?.startsWith(name))!

  it("follows each group's tabs, lists the Views menu's tabs with this group's checked, and opens a pick here", () => {
    act(() => plus(1).click())
    expect([...menu()!.querySelectorAll("[role=menuitemcheckbox]")].map((b) => [b.textContent, b.getAttribute("aria-checked")])).toEqual([
      ["Schematic", "false"],
      ["PCB", "false"],
      ["3D", "false"],
      ["Sakura⌃L", "false"],
      ["InspectI", "true"],
      ["PartsP", "false"],
      ["Rule checks", "false"],
    ])
    // Not open anywhere: it opens here.
    act(() => item("Parts").click())
    expect(menu()).toBeNull()
    expect(groupOf(useDock.getState().root, "parts")).toMatchObject({ id: "tools", active: "parts" })
    // Open in another group: it comes here, and as a view it takes the keys.
    act(() => plus(1).click())
    act(() => item("PCB").click())
    expect(groupOf(useDock.getState().root, "pcb")).toMatchObject({ id: "tools", tabs: ["inspect", "parts", "pcb"], active: "pcb" })
    expect(uiApi().view).toBe("pcb")
    // Already here: it comes to the front, where it is.
    act(() => plus(1).click())
    act(() => item("Inspect").click())
    expect(groupOf(useDock.getState().root, "inspect")).toMatchObject({ tabs: ["inspect", "parts", "pcb"], active: "inspect" })
    expect(groups(useDock.getState().root).map((g) => g.id)).toEqual(["views", "tools"])
  })

  it("closes on Escape or a press outside it", () => {
    act(() => plus(0).click())
    expect(menu()).not.toBeNull()
    act(() => void window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })))
    expect(menu()).toBeNull()
    act(() => plus(0).click())
    act(() => void document.body.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true })))
    expect(menu()).toBeNull()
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

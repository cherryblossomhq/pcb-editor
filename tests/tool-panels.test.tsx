// @vitest-environment jsdom
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { drawToolForKey } from "../src/editor/pcb/shapeEditing"
import { ShortcutsDialog } from "../src/panels/ShortcutsDialog"
import { panelForKey, PanelsMenu } from "../src/panels/PanelsMenu"
import { TopBar } from "../src/panels/TopBar"
import { connectProjectStorage } from "../src/store/projectStore"
import type { SharingSource } from "../src/store/sharing"
import { Dock } from "../src/panels/Dock"
import { dockApi, groupOf, groups, useDock } from "../src/store/dock"
import { uiApi, useUi } from "../src/store/uiStore"
import { memoryStorage } from "./memoryStorage"

// The tool panels (Parts, Inspect, Checks, version history): tabs of the right panel's dock, each
// opened from the top bar's Panels menu, a group's + menu or (version history) its own button beside
// Share. Sakura is a panel of its own at the canvas's left, never in the dock.

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

// No tool open: the right panel is gone.
beforeEach(() => {
  dockApi().setLayout(null)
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

  it("open as tabs of one group, and a toggle brings one behind another to the front before closing it", () => {
    uiApi().openPanel("parts")
    uiApi().openPanel("inspect")
    const tools = groupOf(useDock.getState().root, "parts")!
    expect(tools.tabs).toEqual(["parts", "inspect"])
    expect(tools.active).toBe("inspect")
    expect(groups(useDock.getState().root)).toHaveLength(1)
    uiApi().togglePanel("parts")
    expect(uiApi().panels).toEqual(["inspect", "parts"])
    expect(groupOf(useDock.getState().root, "parts")!.active).toBe("parts")
    uiApi().togglePanel("parts")
    expect(uiApi().panels).toEqual(["inspect"])
  })

  it("open where they were last closed", () => {
    dockApi().setLayout({ kind: "split", id: "c", dir: "col", sizes: [0.5, 0.5], children: [
      { kind: "group", id: "top", tabs: ["inspect", "checks"], active: "inspect" },
      { kind: "group", id: "bottom", tabs: ["parts"], active: "parts" },
    ] })
    dockApi().moveTo("checks", "bottom")
    uiApi().closePanel("checks")
    uiApi().openPanel("checks")
    expect(groupOf(useDock.getState().root, "checks")).toMatchObject({ id: "bottom", active: "checks" })
  })
})

describe("Sakura", () => {
  it("opens and closes as a panel of its own, leaving the right panel as it is", () => {
    uiApi().openPanel("inspect")
    const before = useDock.getState().root
    uiApi().setCopilotOpen(true)
    expect(uiApi().copilotOpen).toBe(true)
    // ⌃L closes it, and opens it again.
    uiApi().toggleCopilot()
    expect(uiApi().copilotOpen).toBe(false)
    uiApi().toggleCopilot()
    expect(uiApi().copilotOpen).toBe(true)
    expect(useDock.getState().root).toBe(before)
    uiApi().setCopilotOpen(false)
  })
})

describe("the Panels menu", () => {
  let host: HTMLDivElement
  let root: Root
  beforeEach(() => {
    host = document.createElement("div")
    document.body.appendChild(host)
    root = createRoot(host)
    act(() => root.render(<PanelsMenu />))
  })
  afterEach(() => {
    act(() => root.unmount())
    host.remove()
  })

  const open = () => act(() => host.querySelector<HTMLButtonElement>("button[aria-haspopup=menu]")!.click())
  const items = () => [...host.querySelectorAll<HTMLButtonElement>("[role=menuitemcheckbox]")]
  const item = (name: string) => items().find((b) => b.textContent?.startsWith(name))!

  it("lists Sakura and the tool panels, checks the open ones, and shows or hides one per click", () => {
    open()
    // No version history here: this browser's storage keeps none.
    expect(items().map((b) => [b.textContent, b.getAttribute("aria-checked")])).toEqual([
      ["Sakura⌃L", "false"],
      ["InspectI", "false"],
      ["PartsP", "false"],
      ["Rule checks", "false"],
    ])
    act(() => item("Sakura").click())
    expect(uiApi().copilotOpen).toBe(true)
    expect(uiApi().panels).toEqual([])
    open()
    expect(item("Sakura").getAttribute("aria-checked")).toBe("true")
    act(() => item("Sakura").click())
    expect(uiApi().copilotOpen).toBe(false)
    open()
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

  it("ends with Reset layout, which puts the right panel back as it first opens", () => {
    open()
    const rows = [...host.querySelectorAll<HTMLButtonElement>("[role=menuitem]")]
    expect(rows.map((b) => b.textContent)).toEqual(["Reset layout"])
    expect(host.querySelector("[role=menu]")!.lastElementChild).toBe(rows[0])
    act(() => rows[0].click())
    expect(groups(useDock.getState().root).map((g) => g.tabs)).toEqual([["inspect", "parts", "checks"]])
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

  it("switches the canvas between Schematic, PCB and 3D", () => {
    act(() => root.render(<TopBar />))
    const tabs = [...host.querySelectorAll<HTMLButtonElement>("header [role=tab]")]
    expect(tabs.map((t) => [t.textContent, t.getAttribute("aria-selected")])).toEqual([
      ["Schematic", "true"],
      ["PCB", "false"],
      ["3D", "false"],
    ])
    act(() => tabs[1].click())
    expect(uiApi().view).toBe("pcb")
    expect(tabs[1].getAttribute("aria-selected")).toBe("true")
    act(() => tabs[0].click())
    expect(uiApi().view).toBe("schematic")
  })

  it("has Share and Export as buttons of their own, and Version history in Panels, where storage keeps a history and shares", () => {
    connectProjectStorage({ ...memoryStorage().storage, sharing: {} as SharingSource })
    act(() => root.render(<TopBar />))
    expect(button("Share")).not.toBeNull()
    expect(button("Export")).not.toBeNull()
    act(() => host.querySelector<HTMLButtonElement>("button[aria-haspopup=menu]")!.click())
    const history = [...host.querySelectorAll<HTMLButtonElement>("[role=menuitemcheckbox]")].find((b) => b.textContent === "Version history")!
    act(() => history.click())
    expect(uiApi().panels).toEqual(["history"])
    act(() => button("Settings")!.click())
    expect(host.querySelector("[role=menu][aria-label=Settings]")!.textContent).not.toContain("Share")
  })

  it("has a Version history button beside Share, opening it in the right panel, lit while it shows", () => {
    dockApi().setLayout({ kind: "split", id: "c", dir: "col", sizes: [0.5, 0.5], children: [
      { kind: "group", id: "top", tabs: ["inspect"], active: "inspect" },
      { kind: "group", id: "bottom", tabs: ["parts"], active: "parts" },
    ] })
    connectProjectStorage({ ...memoryStorage().storage, sharing: {} as SharingSource })
    act(() => root.render(<TopBar />))
    const history = button("Version history")!
    const order = [...host.querySelectorAll("header button[aria-label]")].map((b) => b.getAttribute("aria-label"))
    expect(order.indexOf("Version history") - order.indexOf("Share")).toBe(1)
    expect(history.getAttribute("aria-pressed")).toBe("false")
    act(() => history.click())
    expect(groupOf(useDock.getState().root, "history")!.id).toBe("top")
    expect(history.getAttribute("aria-pressed")).toBe("true")
    act(() => history.click())
    expect(uiApi().panels).toEqual(["inspect", "parts"])
    expect(history.getAttribute("aria-pressed")).toBe("false")
  })

  it("has no Share, and no Version history in Panels, where this browser keeps the projects", () => {
    act(() => root.render(<TopBar />))
    expect(button("Share")).toBeNull()
    expect(button("Export")).not.toBeNull()
    act(() => host.querySelector<HTMLButtonElement>("button[aria-haspopup=menu]")!.click())
    expect(host.querySelector("[role=menu][aria-label=Panels]")!.textContent).not.toContain("Version history")
    expect(button("Version history")).toBeNull()
  })
})

describe("a group's + menu", () => {
  let host: HTMLDivElement
  let root: Root
  beforeEach(() => {
    dockApi().setLayout({ kind: "split", id: "c", dir: "col", sizes: [0.5, 0.5], children: [
      { kind: "group", id: "top", tabs: ["checks", "parts"], active: "checks" },
      { kind: "group", id: "tools", tabs: ["inspect"], active: "inspect" },
    ] })
    host = document.createElement("div")
    document.body.appendChild(host)
    root = createRoot(host)
    act(() => root.render(<Dock Body={() => null} available={(t) => t !== "history"} />))
  })
  afterEach(() => {
    act(() => root.unmount())
    host.remove()
  })

  const plus = (group: number) => host.querySelectorAll<HTMLButtonElement>('button[aria-label="Add a tab"]')[group]
  const menu = () => document.querySelector("[role=menu][aria-label='Add a tab']")
  const item = (name: string) => [...menu()!.querySelectorAll<HTMLButtonElement>("[role=menuitemcheckbox]")].find((b) => b.textContent?.startsWith(name))!

  it("follows each group's tabs, lists the tool panels with this group's checked, and opens a pick here", () => {
    act(() => plus(1).click())
    expect([...menu()!.querySelectorAll("[role=menuitemcheckbox]")].map((b) => [b.textContent, b.getAttribute("aria-checked")])).toEqual([
      ["InspectI", "true"],
      ["PartsP", "false"],
      ["Rule checks", "false"],
    ])
    // Open in another group: it comes here, in front.
    act(() => item("Parts").click())
    expect(menu()).toBeNull()
    expect(groupOf(useDock.getState().root, "parts")).toMatchObject({ id: "tools", tabs: ["inspect", "parts"], active: "parts" })
    // Already here: it comes to the front, where it is.
    act(() => plus(1).click())
    act(() => item("Inspect").click())
    expect(groupOf(useDock.getState().root, "inspect")).toMatchObject({ tabs: ["inspect", "parts"], active: "inspect" })
    // The last tab of a group taken away: the group goes, and the other holds every tab.
    act(() => plus(0).click())
    act(() => item("Parts").click())
    act(() => plus(0).click())
    act(() => item("Inspect").click())
    expect(groups(useDock.getState().root).map((g) => [g.id, g.tabs])).toEqual([["top", ["checks", "parts", "inspect"]]])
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

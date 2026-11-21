// @vitest-environment jsdom
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { ToolsMenu } from "../src/panels/ToolsMenu"
import { MAX_OPEN_PANELS, uiApi, useUi } from "../src/store/uiStore"

// The tool panels at the right of the canvas (Parts, Inspect, Checks, version history): each opens
// on its own from the top bar's Tools menu, and opening one past the limit closes the oldest.

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

beforeEach(() => useUi.setState({ panels: [] }))

describe("tool panels", () => {
  it("open and close one at a time, each on its own", () => {
    uiApi().openPanel("inspect")
    uiApi().openPanel("checks")
    expect(uiApi().panels).toEqual(["inspect", "checks"])
    uiApi().closePanel("inspect")
    expect(uiApi().panels).toEqual(["checks"])
    uiApi().togglePanel("checks")
    expect(uiApi().panels).toEqual([])
  })

  it("keep at most two open, closing the one opened longest ago", () => {
    expect(MAX_OPEN_PANELS).toBe(2)
    uiApi().openPanel("parts")
    uiApi().openPanel("inspect")
    // Opening one already open changes nothing, so a double click on the canvas never shuffles them.
    uiApi().openPanel("parts")
    expect(uiApi().panels).toEqual(["parts", "inspect"])
    uiApi().openPanel("checks")
    expect(uiApi().panels).toEqual(["inspect", "checks"])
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
      ["Inspect]", "true"],
      ["Parts[", "false"],
      ["Checks", "false"],
    ])
    act(() => items()[2].click())
    expect(uiApi().panels).toEqual(["inspect", "checks"])
    expect(host.querySelector("[role=menu]")).toBeNull()
    open()
    act(() => items()[0].click())
    expect(uiApi().panels).toEqual(["checks"])
  })

  it("ends with Export, which opens the Export dialog rather than a panel", () => {
    open()
    const exportRow = host.querySelector<HTMLButtonElement>("[role=menuitem]")!
    expect(exportRow.textContent).toBe("Export")
    expect(host.querySelector("[role=menu]")!.lastElementChild).toBe(exportRow)
  })
})

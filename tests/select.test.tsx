// @vitest-environment jsdom
import { act, useState, type ReactElement } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { SchematicEditor } from "../src/editor/schematic/SchematicEditor"
import { customPartId } from "../src/model/customParts"
import { addComponent, createProject } from "../src/model/ops"
import type { CustomPartSpec } from "../src/model/types"
import { PartEditor } from "../src/panels/PartEditor"
import { projectApi } from "../src/store/projectStore"
import { uiApi } from "../src/store/uiStore"
import { dropdownOpen, isTyping } from "../src/ui/keys"
import { Select, type SelectGroup, type SelectOption } from "../src/ui/select"
import { choose, closeDropdown, dropdown, isOpen, openDropdown, optionLabels, optionValues, shownIn, valueOf } from "./dropdown"

// The editor's dropdown (`src/ui/select.tsx`), in place of the browser's `<select>`: what it shows, what a pick does, the
// "Mixed" of a selection that disagrees, the keyboard, and the keys it keeps from the canvas and the dialogs while it has them.

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: Root
let host: HTMLElement
const mount = (ui: ReactElement) => act(() => root.render(ui))

beforeEach(() => {
  host = document.createElement("div")
  document.body.appendChild(host)
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  projectApi().close()
  uiApi().clearSelection()
  uiApi().setSchTool("select")
  uiApi().openPartEditor(null)
})

const FRUIT: SelectOption[] = [
  { value: "apple", label: "Apple" },
  { value: "pear", label: "Pear", disabled: true, title: "Out of season" },
  { value: "plum", label: "Plum" },
]

/** A dropdown that keeps what is picked, as a panel does through its store. */
function Fruit({ start = "apple", onPick, placeholder, options = FRUIT }: { start?: string; onPick?: (v: string) => void; placeholder?: string; options?: (SelectOption | SelectGroup)[] }) {
  const [value, setValue] = useState(start)
  return (
    <Select
      aria-label="Fruit"
      value={value}
      placeholder={placeholder}
      options={options}
      onValueChange={(v) => {
        onPick?.(v)
        setValue(v)
      }}
    />
  )
}

/** A key pressed on `target`, bubbling to the window as a real one does. */
const key = (target: EventTarget, k: string) =>
  act(() => {
    target.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }))
  })

/** The open list's option with this value. */
const option = (value: string) => document.querySelector<HTMLElement>(`[role="option"][data-value="${value}"]`)!

describe("the dropdown", () => {
  it("is a button named by its label, showing the chosen option's label", () => {
    mount(<Fruit />)
    const b = dropdown("Fruit")!
    expect(b.tagName).toBe("BUTTON")
    expect(b.getAttribute("role")).toBe("combobox")
    expect(shownIn(b)).toBe("Apple")
    expect(valueOf(b)).toBe("apple")
    expect(isOpen(b)).toBe(false)
  })

  it("opens on a press, lists its options with the chosen one ticked, and a pick changes it and closes the list", () => {
    const picked = vi.fn()
    mount(<Fruit onPick={picked} />)
    openDropdown("Fruit")
    expect(optionLabels("Fruit")).toEqual(["Apple", "Pear", "Plum"])
    expect(option("apple").getAttribute("aria-selected")).toBe("true")
    expect(option("plum").getAttribute("aria-selected")).toBe("false")
    choose("Fruit", "plum")
    expect(picked.mock.calls).toEqual([["plum"]])
    expect(shownIn("Fruit")).toBe("Plum")
    expect(isOpen("Fruit")).toBe(false)
  })

  it("calls nothing when the option already chosen is picked again, as a native select doesn't", () => {
    const picked = vi.fn()
    mount(<Fruit onPick={picked} />)
    choose("Fruit", "apple")
    expect(picked).not.toHaveBeenCalled()
    expect(isOpen("Fruit")).toBe(false)
  })

  it("shows a disabled option, with its title, and won't take it", () => {
    const picked = vi.fn()
    mount(<Fruit onPick={picked} />)
    openDropdown("Fruit")
    expect(option("pear").getAttribute("aria-disabled")).toBe("true")
    expect(option("pear").title).toBe("Out of season")
    choose("Fruit", "pear")
    expect(picked).not.toHaveBeenCalled()
    expect(shownIn("Fruit")).toBe("Apple")
  })

  it("shows the Inspector's Mixed for a value none of its options has, ticks none, and any pick sets them all", () => {
    const picked = vi.fn()
    mount(<Fruit start={"\u0000mixed"} placeholder="Mixed" onPick={picked} />)
    expect(shownIn("Fruit")).toBe("Mixed")
    expect(valueOf("Fruit")).toBe("")
    openDropdown("Fruit")
    expect(optionValues("Fruit")).toEqual(["apple", "pear", "plum"])
    expect(document.querySelectorAll('[role="option"][aria-selected="true"]')).toHaveLength(0)
    choose("Fruit", "apple")
    expect(picked.mock.calls).toEqual([["apple"]])
    expect(shownIn("Fruit")).toBe("Apple")
  })

  it("shows an option whose value is empty (None, the board's default) as itself, not as no value", () => {
    mount(<Fruit start="" placeholder="Mixed" options={[{ value: "", label: "None" }, ...FRUIT]} />)
    expect(shownIn("Fruit")).toBe("None")
  })

  it("shows the first option it could pick for a value it doesn't have and no placeholder, as a native select does", () => {
    const picked = vi.fn()
    mount(<Fruit start="banana" onPick={picked} />)
    expect(shownIn("Fruit")).toBe("Apple")
    choose("Fruit", "apple")
    expect(picked).not.toHaveBeenCalled()
  })

  it("lists groups under their headings, as an optgroup does", () => {
    const groups: SelectGroup[] = [
      { label: "Copper", options: [{ value: "F.Cu", label: "Top" }] },
      { label: "Silkscreen", options: [{ value: "F.SilkS", label: "Top silk" }] },
    ]
    mount(<Fruit start="F.Cu" options={groups} />)
    openDropdown("Fruit")
    const headed = [...document.querySelectorAll('[role="group"]')].map((g) => [g.getAttribute("aria-labelledby") && document.getElementById(g.getAttribute("aria-labelledby")!)?.textContent, [...g.querySelectorAll('[role="option"]')].map((o) => o.textContent)])
    expect(headed).toEqual([
      ["Copper", ["Top"]],
      ["Silkscreen", ["Top silk"]],
    ])
  })

  it("is off when disabled, and doesn't open", () => {
    mount(<Select aria-label="Fruit" value="apple" options={FRUIT} disabled onValueChange={() => {}} />)
    expect(dropdown("Fruit")!.disabled).toBe(true)
    act(() => void dropdown("Fruit")!.dispatchEvent(new MouseEvent("click", { bubbles: true })))
    expect(isOpen("Fruit")).toBe(false)
  })

  it("sends its value with the form it sits in, by its name", () => {
    mount(
      <form>
        <Select aria-label="Fruit" name="fruit" value="plum" options={FRUIT} onValueChange={() => {}} />
      </form>,
    )
    expect(new FormData(host.querySelector("form")!).get("fruit")).toBe("plum")
  })

  it("takes the keyboard: ArrowDown on the button opens it at the chosen option, the arrows move, Enter picks and Escape closes", async () => {
    const picked = vi.fn()
    mount(<Fruit onPick={picked} />)
    const b = dropdown("Fruit")!
    // Focus moves into the list a moment after it opens.
    const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 30))))
    const focused = () => document.activeElement as HTMLElement
    act(() => b.focus())
    key(b, "ArrowDown")
    await settle()
    expect(isOpen(b)).toBe(true)
    expect(focused().dataset.value).toBe("apple")
    key(focused(), "Escape")
    expect(isOpen(b)).toBe(false)
    key(b, "ArrowDown")
    await settle()
    key(focused(), "ArrowDown")
    key(focused(), "ArrowDown")
    await settle()
    expect(focused().dataset.value).toBe("plum")
    key(focused(), "Enter")
    expect(picked.mock.calls).toEqual([["plum"]])
    expect(isOpen(b)).toBe(false)
    expect(shownIn(b)).toBe("Plum")
  })
})

describe("the keys a dropdown keeps from the canvas", () => {
  beforeEach(() => {
    ;(globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  })

  /** A schematic with a part selected, and a dropdown in a panel beside it. */
  function open() {
    const made = addComponent(createProject("keys"), "resistor", { sch: { x: 0, y: 0 } })
    projectApi().open(made.project)
    mount(
      <>
        <SchematicEditor />
        <Fruit />
      </>,
    )
    act(() => uiApi().select([`c:${made.component.id}`]))
    return made.component.id
  }
  const parts = () => projectApi().project!.components.length

  it("counts its button and its open list as typing, and nothing else", () => {
    mount(<Fruit />)
    const b = dropdown("Fruit")!
    const at = (target: EventTarget) => ({ target }) as unknown as KeyboardEvent
    expect(isTyping(at(b))).toBe(true)
    expect(isTyping(at(document.body))).toBe(false)
    expect(dropdownOpen()).toBe(false)
    openDropdown(b)
    expect(dropdownOpen()).toBe(true)
    expect(isTyping(at(option("plum")))).toBe(true)
    // While the list is open, a key is its own wherever focus is.
    expect(isTyping(at(document.body))).toBe(true)
    closeDropdown(b)
    expect(dropdownOpen()).toBe(false)
  })

  it("Delete on the focused button deletes nothing on the canvas", () => {
    const id = open()
    const b = dropdown("Fruit")!
    act(() => b.focus())
    key(b, "Delete")
    expect(parts()).toBe(1)
    expect(uiApi().selection).toEqual([`c:${id}`])
    // The same key on the canvas does delete: the check is the dropdown's, not a deaf editor.
    key(window, "Delete")
    expect(parts()).toBe(0)
  })

  it("a tool's letter and the arrows go to the open list, not the canvas", () => {
    open()
    openDropdown("Fruit")
    key(option("apple"), "w")
    key(option("apple"), "ArrowDown")
    key(document.body, "Delete")
    expect(uiApi().schTool).toBe("select")
    expect(parts()).toBe(1)
    expect(isOpen("Fruit")).toBe(true)
  })

  it("Escape closes the open list alone: the tool and the selection stay", () => {
    const id = open()
    act(() => uiApi().setSchTool("wire"))
    openDropdown("Fruit")
    key(option("apple"), "Escape")
    expect(isOpen("Fruit")).toBe(false)
    expect(uiApi().schTool).toBe("wire")
    expect(uiApi().selection).toEqual([`c:${id}`])
    // The next Escape, on the canvas, is the canvas's.
    key(window, "Escape")
    expect(uiApi().schTool).toBe("select")
  })

  it("Escape in a dialog's dropdown closes the list, not the dialog", () => {
    const spec: Omit<CustomPartSpec, "id"> = { name: "LDO", description: "", category: "Power", refPrefix: "U", footprint: "sot23_5", pins: [{ number: "1", name: "IN" }], props: {} }
    const part: CustomPartSpec = { id: customPartId(spec), ...spec }
    projectApi().open({ ...createProject("dialog"), parts: [part] })
    act(() => uiApi().openPartEditor(part.id))
    mount(<PartEditor />)
    expect(document.querySelector('[role="dialog"]')).toBeTruthy()
    // The list is in a portal at the end of the page, above the dialog (z-50) it was opened from.
    openDropdown("Category")
    const list = document.getElementById(dropdown("Category")!.getAttribute("aria-controls")!)!
    expect(list.closest('[data-base-ui-portal]')?.className).toMatch(/z-\[60\]/)
    expect(document.querySelector('[role="dialog"]')!.contains(list)).toBe(false)
    key(list.querySelector('[role="option"]')!, "Escape")
    expect(isOpen("Category")).toBe(false)
    expect(document.querySelector('[role="dialog"]')).toBeTruthy()
    key(dropdown("Category")!, "Escape")
    expect(document.querySelector('[role="dialog"]')).toBeNull()
  })
})

// @vitest-environment jsdom
import type { MeResponse } from "@cherryblossom/api-contract"
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { clearHistory } from "../src/ai/copilot"
import { connectManagedAi } from "../src/ai/managedAi"
import { createProject } from "../src/model/ops"
import { CopilotPanel } from "../src/panels/CopilotPanel"
import { useAccount } from "../src/store/accountStore"
import { chatSaves, useCopilot, type Entry } from "../src/store/copilotStore"
import { useProjectStore } from "../src/store/projectStore"
import { DEFAULT_SETTINGS } from "../src/store/settings"
import { useUi } from "../src/store/uiStore"

// What the panel shows while Sakura works, driven by a model scripted a chunk at a time: the clock over the request, the
// live line (what she is thinking, the tool she is writing, the tool that runs), and how long it took once it is over.

const account: MeResponse = {
  user: { id: "user_1", email: "a@b.c", name: "A" },
  plan: { tier: "pro", name: "Pro", managedAi: true, allowedModels: ["vendor/small"] },
  limits: { maxTokensPerRequest: 64000, monthlyTokens: 4_000_000 },
  usage: { monthlyTokens: 0, monthResetsAt: null },
  credits: { available: true, balance: 0, balanceCents: 0, autoRefill: false, refilling: false },
}

/** The model's turns under way, oldest first: each is written to a chunk at a time, and ended. */
let turns: { say: (chunk: object) => Promise<void>; end: (finish: string) => Promise<void> }[] = []
let host: HTMLDivElement
let root: Root
let projectId: string

const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 0))))
const thinks = (text: string, index = 0) => ({ choices: [{ delta: { reasoning_details: [{ type: "reasoning.text", index, text }] } }] })
const writes = (name: string | undefined, args: string) => ({ choices: [{ delta: { tool_calls: [{ index: 0, ...(name && { id: "c1" }), function: { ...(name && { name }), arguments: args } }] } }] })
const says = (content: string) => ({ choices: [{ delta: { content } }] })

const store = () => useCopilot.getState()
/** The live line's words, as the page shows them; null when there is none. */
const live = () => host.querySelector(".live-sweep")?.parentElement?.textContent ?? null
const clock = () => [...host.querySelectorAll("div")].find((el) => /^Working for \d/.test(el.textContent ?? "") && !el.querySelector("div"))?.textContent ?? null

beforeEach(async () => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  turns = []
  connectManagedAi({ getAccessToken: async () => "token-1" })
  useAccount.setState({ status: "idle", account: null, error: null })
  useUi.setState({ settings: { ...DEFAULT_SETTINGS } })
  vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
    if (String(url).endsWith("/api/v1/me")) return Response.json(account)
    let out!: ReadableStreamDefaultController<Uint8Array>
    const body = new ReadableStream<Uint8Array>({ start: (c) => void (out = c) })
    init.signal?.addEventListener("abort", () => out.error(new DOMException("Aborted", "AbortError")))
    const send = async (text: string) => {
      out.enqueue(new TextEncoder().encode(text))
      await settle()
    }
    turns.push({
      say: (chunk) => send(`data: ${JSON.stringify(chunk)}\n\n`),
      end: (finish) => send(`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: finish }] })}\n\ndata: [DONE]\n\n`),
    })
    return new Response(body, { status: 200, headers: { "content-type": "text/event-stream" } })
  })
  const project = createProject("live")
  projectId = project.id
  useProjectStore.getState().open(project)
  clearHistory(projectId)
  useCopilot.setState({ threads: {}, active: {} })
  host = document.createElement("div")
  document.body.append(host)
  root = createRoot(host)
  await act(async () => root.render(<CopilotPanel />))
  await settle()
})

afterEach(async () => {
  store().stop()
  await settle()
  await chatSaves()
  act(() => root.unmount())
  host.remove()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  connectManagedAi(null)
})

const ask = async (text: string) => {
  act(() => store().send(projectId, text))
  await vi.waitFor(() => expect(turns).toHaveLength(1))
  await settle()
}

describe("the panel while Sakura works", () => {
  it("says what she is thinking, the tool she is writing and the reply, one live line at a time", async () => {
    await ask("add an LED")
    expect(live()).toBe("Thinking")
    expect(clock()).toBe("Working for 0s")

    await turns[0].say(thinks("The user wants an LED. It needs"))
    expect(live()).toBe("The user wants an LED.")
    // Another block of thinking is another paragraph.
    await turns[0].say(thinks("The rail is 5 V here. So", 1))
    expect(live()).toBe("The rail is 5 V here.")

    // Said first, then a tool whose input is still being written: the reply alone would look finished.
    await turns[0].say(says("Adding it now."))
    expect(live()).toBeNull()
    await turns[0].say(writes("add_component", '{"part_id":'))
    expect(live()).toBe("Editing parts")
    await turns[0].say(writes(undefined, '"led","x":1,"y":0}'))
    await turns[0].end("tool_calls")
    await vi.waitFor(() => expect(turns).toHaveLength(2))
    await settle()
    expect(useProjectStore.getState().project!.components.map((c) => c.ref)).toEqual(["D1"])
    expect(live()).toBe("Thinking")

    await turns[1].say(says("Added D1."))
    expect(live()).toBeNull()
    expect(host.querySelectorAll("[data-streaming]").length).toBeGreaterThan(0)
    await turns[1].end("stop")
    expect(store().runningProject).toBeNull()
    expect(clock()).toBeNull()
    expect(host.querySelector("[data-streaming]")).toBeNull()
  })

  it("keeps a list a list while its next item is only a marker", async () => {
    await ask("what did you do?")
    const blocks = () => [...host.querySelectorAll(".rich-text > *")].map((el) => `${el.tagName} ${el.textContent}`)
    await turns[0].say(says("Done:\n\n- Added D1"))
    const list = host.querySelector(".rich-text ul")
    expect(blocks()).toEqual(["P Done:", "UL Added D1"])
    await turns[0].say(says("\n-"))
    expect(blocks()).toEqual(["P Done:", "UL Added D1"])
    await turns[0].say(says(" Wired it"))
    expect(blocks()).toEqual(["P Done:", "UL Added D1Wired it"])
    // The same element throughout: a new one would fade in again.
    expect(host.querySelector(".rich-text ul")).toBe(list)
    // Once it is over, the text is shown as it is.
    await turns[0].say(says("\n\nPins used: 2\n3"))
    await turns[0].end("stop")
    expect(blocks().at(-1)).toBe("P Pins used: 23")
  })

  it("shows a tool that runs as the live line, and no other beside it", async () => {
    await ask("route it")
    const chat = store().active[projectId]
    const tool: Entry = { kind: "tool", id: 1_000_000, toolId: "c9", name: "route_pcb", label: "Routing 14 nets", status: "running", changed: false }
    act(() => useCopilot.setState((s) => ({ threads: { ...s.threads, [chat]: { ...s.threads[chat], entries: [...s.threads[chat].entries, tool] } } })))
    expect(host.querySelectorAll(".live-sweep")).toHaveLength(1)
    // In the page once: the light's copy of the words is drawn from an attribute.
    expect(live()).toBe("Routing 14 nets")
    expect(host.querySelector(".live-sweep [data-label]")?.getAttribute("data-label")).toBe("Routing 14 nets")
  })

  it("counts up while it runs, and keeps how long it took with the message, stopped or not", async () => {
    vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] })
    await ask("add an LED")
    act(() => void vi.advanceTimersByTime(65_000))
    expect(clock()).toBe("Working for 1m 5s")
    await turns[0].say(says("Done."))
    await turns[0].end("stop")
    const entries = () => store().threads[store().active[projectId]].entries
    // Whole seconds: `waitFor` moves the faked clock on a little.
    const seconds = (entry: Entry) => (entry.kind === "user" && entry.took ? Math.floor(entry.took / 1000) : null)
    expect(seconds(entries()[0])).toBe(65)
    expect(entries()[0]).not.toHaveProperty("stopped")

    act(() => store().send(projectId, "and a resistor"))
    await vi.waitFor(() => expect(turns).toHaveLength(2))
    act(() => void vi.advanceTimersByTime(12_000))
    act(() => store().stop())
    await vi.waitFor(() => expect(store().runningProject).toBeNull())
    expect(seconds(entries()[2])).toBe(12)
    expect(entries()[2]).toMatchObject({ stopped: true })
    expect(seconds(entries()[0])).toBe(65)
  })
})

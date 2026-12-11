import type { MeResponse } from "@cherryblossom/api-contract"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { clearHistory, MAX_ITERATIONS, runCopilot } from "../src/ai/copilot"
import { connectManagedAi } from "../src/ai/managedAi"
import { addComponent, createProject } from "../src/model/ops"
import { useAccount } from "../src/store/accountStore"
import { connectProjectStorage, settleSaves, useProjectStore } from "../src/store/projectStore"
import { DEFAULT_SETTINGS } from "../src/store/settings"
import { openStoredProject, projectRecord } from "../src/store/storage"
import { useUi } from "../src/store/uiStore"
import { memoryStorage } from "./memoryStorage"

/**
 * How a request's changes and its end are reported to the model.
 *
 * The store finishes every commit with `settleEdit` (a part's clearance rule follows the part, a made-up net name takes the
 * name it was joined to, a KiCad sheet's T's are cut...), so the project it keeps is not the very object the tool made. The
 * copilot used to take that for someone else's edit and tell the model "The project changed while this ran, so the change
 * was not applied. Call the tool again." for a change that had landed: 101 such results in a week of production, 68 in one
 * chat on an imported KiCad board, each followed by a repeat that then failed or doubled the work.
 */

const account: MeResponse = {
  user: { id: "user_1", email: "a@b.c", name: "A" },
  plan: { tier: "pro", name: "Pro", managedAi: true, allowedModels: ["vendor/large"] },
  limits: { maxTokensPerRequest: 64000, monthlyTokens: 4_000_000 },
  usage: { monthlyTokens: 0, monthResetsAt: null },
  credits: { available: true, balance: 0, balanceCents: 0, autoRefill: false, refilling: false },
}

const sse = (...chunks: object[]) =>
  new Response([...chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`), "data: [DONE]\n\n"].join(""), { status: 200, headers: { "content-type": "text/event-stream" } })

let callId = 0
const turn =
  (...list: [string, object][]) =>
  () =>
    sse(
      ...list.map(([name, args], index) => ({ choices: [{ delta: { tool_calls: [{ index, id: `call_${callId++}`, function: { name, arguments: JSON.stringify(args) } }] } }] })),
      { choices: [{ delta: {}, finish_reason: "tool_calls" }] },
    )
const done = () => sse({ choices: [{ delta: { content: "Done." } }] }, { choices: [{ delta: {}, finish_reason: "stop" }] })

let replies: (() => Response)[] = []
let requests: { messages: { role: string; content: unknown }[]; tool_choice?: string }[] = []
const api = () => useProjectStore.getState()
const toolResults = () => requests.at(-1)!.messages.filter((m) => m.role === "tool").map((m) => String(m.content))

beforeEach(() => {
  replies = []
  requests = []
  connectManagedAi({ getAccessToken: async () => "token-1", getDistinctId: () => "distinct-1" })
  useAccount.setState({ status: "idle", account: null, error: null })
  useUi.setState({ settings: { ...DEFAULT_SETTINGS } })
  vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
    if (String(url).endsWith("/api/v1/me")) return Response.json(account)
    requests.push(JSON.parse(String(init.body)))
    const next = replies.shift()
    if (!next) throw new Error("unexpected request")
    return next()
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
  connectManagedAi(null)
  api().close()
  connectProjectStorage(null)
})

describe("a change the store settles", () => {
  it("is reported as made, not as overtaken", async () => {
    const memory = memoryStorage()
    connectProjectStorage(memory.storage)
    let project = addComponent(addComponent(createProject("Settled"), "resistor").project, "resistor").project
    const r1 = project.components.find((c) => c.ref === "R1")!
    // A clearance rule of R1's own, which the store drops with R1 (`followRemovedParts`).
    project = { ...project, rules: { ...project.rules, clearanceRules: [{ component: r1.id, clearance: 0.5 }] } }
    const { id } = await memory.storage.create(projectRecord(project))
    const stored = (await memory.storage.load(id))!
    api().open(openStoredProject(stored), stored)
    clearHistory(id)

    replies = [turn(["remove_component", { ref: "R1" }], ["add_component", { part_id: "led", ref: "D1" }]), done]
    await runCopilot("remove R1, add an LED", { onEvent: () => {} })
    await settleSaves()

    const results = toolResults()
    expect(results[0]).not.toMatch(/^Error/)
    expect(results[1]).not.toMatch(/^Error/)
    expect(api().project!.components.map((c) => c.ref)).toEqual(["R2", "D1"])
    expect(api().project!.rules.clearanceRules ?? []).toEqual([])
    expect(api().past.map((s) => s.by)).toEqual(["sakura", "sakura"])
  })
})

describe("a request that uses all its rounds", () => {
  it("gets one more round, with no tools, to report", async () => {
    const memory = memoryStorage()
    connectProjectStorage(memory.storage)
    const { id } = await memory.storage.create(projectRecord(createProject("Long")))
    const stored = (await memory.storage.load(id))!
    api().open(openStoredProject(stored), stored)
    clearHistory(id)

    replies = [...Array.from({ length: MAX_ITERATIONS }, (_, i) => turn(["add_component", { part_id: "resistor", ref: `R${i + 1}` }])), done]
    const events: { type: string; message?: string; delta?: string }[] = []
    await runCopilot("add a lot of resistors", { onEvent: (e) => events.push(e as never) })
    await settleSaves()

    expect(requests).toHaveLength(MAX_ITERATIONS + 1)
    const last = requests.at(-1)!
    expect(last.tool_choice).toBe("none")
    expect(String(last.messages.at(-1)!.content)).toMatch(new RegExp(`^Editor note, not from the user: this request has used all ${MAX_ITERATIONS} of its rounds`))
    // Every round's work is kept, the report is shown, and the user is still told the request stopped.
    expect(api().project!.components).toHaveLength(MAX_ITERATIONS)
    expect(events.filter((e) => e.type === "text").map((e) => e.delta).join("")).toBe("Done.")
    expect(events.some((e) => e.type === "error" && e.message === `Stopped after ${MAX_ITERATIONS} steps. Send a message to continue.`)).toBe(true)
  })
})

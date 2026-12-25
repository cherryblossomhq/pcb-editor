import type { MeResponse } from "@cherryblossom/api-contract"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { clearHistory, runCopilot, type CopilotEvent } from "../src/ai/copilot"
import { connectManagedAi } from "../src/ai/managedAi"
import { setLookRenderer, type LookRenderer } from "../src/ai/vision/encode"
import { KEEP_IMAGES, MAX_IMAGE_BYTES, PROXY_MAX_IMAGES } from "../src/ai/vision/limits"
import { OMITTED } from "../src/ai/vision/messages"
// The proxy's own rules: what the editor sends is checked against the real thing.
import { imagePolicyError } from "./fixtures/imagePolicy"
import { fakePicture } from "./fixtures/pictures"
import { createProject } from "../src/model/ops"
import { useAccount } from "../src/store/accountStore"
import { useProjectStore } from "../src/store/projectStore"
import { DEFAULT_SETTINGS } from "../src/store/settings"
import { useUi } from "../src/store/uiStore"

// The whole loop with a scripted model (no model is called): build a circuit, look, fix what the
// numbers name, look again, as often as it wants. What the proxy would be
// sent is checked on the way out.

const account: MeResponse = {
  user: { id: "user_1", email: "a@b.c", name: "A" },
  plan: { tier: "pro", name: "Pro", managedAi: true, allowedModels: ["vendor/large"] },
  limits: { maxTokensPerRequest: 64000, monthlyTokens: 4_000_000 },
  usage: { monthlyTokens: 0, monthResetsAt: null },
  credits: { available: true, balance: 0, balanceCents: 0, autoRefill: false, refilling: false },
}

const sse = (...chunks: object[]) =>
  new Response([...chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`), "data: [DONE]\n\n"].join(""), { status: 200, headers: { "content-type": "text/event-stream" } })

/** One model turn that calls these tools, in order. */
const calls = (...tools: [name: string, input: object][]) => () =>
  sse(
    ...tools.map(([name, input], index) => ({ choices: [{ delta: { tool_calls: [{ index, id: `call_${name}_${index}`, function: { name, arguments: JSON.stringify(input) } }] } }] })),
    { choices: [{ delta: {}, finish_reason: "tool_calls" }] },
  )

const says = (text: string) => () => sse({ choices: [{ delta: { content: text } }] }, { choices: [{ delta: {}, finish_reason: "stop" }] })

type Part = { type: string; text?: string; image_url?: { url: string } }
type Wire = { role: string; content: string | Part[] | null; tool_call_id?: string }

/** The same shape the proxy lets through (see `fixtures/imagePolicy.ts`). */
const IMAGE_DATA_URL = /^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/
const imagesIn = (messages: Wire[]) => messages.flatMap((m) => (m.role === "user" && Array.isArray(m.content) ? m.content.filter((p) => p.type === "image_url") : []))
const lastToolResult = (messages: Wire[]) => String(messages.filter((m) => m.role === "tool").at(-1)!.content)

let replies: (() => Response)[] = []
let sent: { messages: Wire[] }[] = []
let drawn: string[] = []

const renderer: LookRenderer = {
  async svg(svg, size) {
    drawn.push(svg)
    return { mediaType: "image/png", base64: Buffer.from(`picture ${drawn.length}`).toString("base64"), ...size, bytes: 9 }
  },
  async board3d() {
    throw new Error("not used")
  },
}

async function run(prompt: string, signal?: AbortSignal) {
  const events: CopilotEvent[] = []
  await runCopilot(prompt, { signal, onEvent: (e) => events.push(e) })
  return events
}

const lookEnds = (events: CopilotEvent[]) => events.flatMap((e) => (e.type === "tool_end" && e.name === "look" ? [e] : []))

beforeEach(() => {
  replies = []
  sent = []
  drawn = []
  connectManagedAi({ getAccessToken: async () => "token-1", getDistinctId: () => "distinct-1" })
  useAccount.setState({ status: "idle", account: null, error: null })
  useUi.setState({ settings: { ...DEFAULT_SETTINGS } })
  setLookRenderer(renderer)
  vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
    if (String(url).endsWith("/api/v1/me")) return Response.json(account)
    sent.push(JSON.parse(String(init.body)) as { messages: Wire[] })
    const next = replies.shift()
    if (!next) throw new Error("the model was asked more than the script expected")
    return next()
  })
  const project = createProject("look loop")
  useProjectStore.getState().open(project)
  clearHistory(project.id)
})

afterEach(() => {
  vi.unstubAllGlobals()
  setLookRenderer(undefined)
  connectManagedAi(null)
})

const placed = () => useProjectStore.getState().project!.components.map((c) => `${c.ref}@${c.sch.x}`)

describe("a request that looks at its own work", () => {
  it("builds, looks, fixes what the numbers name, looks again, and reports", async () => {
    replies = [
      // Two parts dropped on top of each other.
      calls(["add_component", { part_id: "resistor", x: 0, y: 0 }], ["add_component", { part_id: "led", x: 0.1, y: 0 }]),
      calls(["look", { target: "schematic" }]),
      calls(["update_component", { ref: "D1", x: 6, y: 0 }], ["look", { target: "schematic" }]),
      says("D1 sat on top of R1, so I moved it right. Nothing overlaps now."),
    ]
    const events = await run("build an LED with a resistor and check it")

    const looks = lookEnds(events)
    expect(looks).toHaveLength(2)
    expect(looks.map((e) => e.isError)).toEqual([false, false])
    expect(looks[0].summary).toMatch(/Looked at the schematic.*problem\(s\)/)
    // The overlap is what went away: the unconnected pins are still there, so not all problems are.
    const problems = looks.map((e) => Number(/(\d+) problem/.exec(e.summary)?.[1]))
    expect(problems[1]).toBeGreaterThan(0)
    expect(problems[1]).toBeLessThan(problems[0])
    expect(events.at(-2)).toMatchObject({ type: "text" })
    expect(events.at(-1)).toMatchObject({ type: "done" })

    // The fix was made with the normal tools, and only off-screen pictures were drawn.
    expect(placed()).toEqual(["R1@0", "D1@6"])
    expect(drawn).toHaveLength(2)
    expect(drawn[0]).not.toBe(drawn[1])

    // Request 3 follows the first look. Its tool result is text with the numbers in it, and the
    // picture comes right after as a user message: an image_url data URL.
    expect(sent).toHaveLength(4)
    const afterFirst = sent[2].messages
    const toolResult = afterFirst.at(-2)!
    expect(toolResult.role).toBe("tool")
    expect(typeof toolResult.content).toBe("string")
    expect(String(toolResult.content)).toMatch(/symbol overlap\(s\): .*(D1\/R1|R1\/D1)/)
    expect(String(toolResult.content)).toContain("is in the next message")
    const picture = afterFirst.at(-1)!
    expect(picture.role).toBe("user")
    const parts = picture.content as Part[]
    expect(parts.map((p) => p.type)).toEqual(["text", "image_url"])
    expect(parts[0].text).toContain("not a message from the user")
    expect(parts[1].image_url!.url).toBe(`data:image/png;base64,${Buffer.from("picture 1").toString("base64")}`)

    // After the fix the overlap is no longer in the numbers.
    expect(lastToolResult(sent[3].messages)).not.toContain("symbol overlap")

    // Everything sent is a shape the proxy accepts, and no picture is over its cap.
    for (const body of sent) {
      for (const part of imagesIn(body.messages)) {
        expect(part.image_url!.url).toMatch(IMAGE_DATA_URL)
        expect(part.image_url!.url.length).toBeLessThanOrEqual((MAX_IMAGE_BYTES * 4) / 3 + 64)
      }
      expect(body.messages.filter((m) => m.role === "tool").every((m) => typeof m.content === "string")).toBe(true)
    }
  })

  it("looks as often as it wants: no look in a long request is refused", async () => {
    const LOOKS = 20
    replies = [
      calls(["add_component", { part_id: "resistor", x: 0, y: 0 }]),
      ...Array.from({ length: LOOKS }, () => calls(["look", { target: "schematic" }])),
      says("Nothing left to fix."),
    ]
    const events = await run("check it over and over")
    expect(lookEnds(events).map((e) => e.isError)).toEqual(Array(LOOKS).fill(false))
    expect(drawn).toHaveLength(LOOKS)
    for (const body of sent) expect(imagePolicyError({ model: "vendor/large", ...body })).toBeNull()
    // The picture just taken is always in what is sent next.
    sent.slice(2).forEach((body, i) => {
      expect(imagesIn(body.messages).at(-1)!.image_url!.url).toContain(Buffer.from(`picture ${i + 1}`).toString("base64"))
    })
  })

  it("lets the guard stop an identical look that keeps failing, and not a different one", async () => {
    // An empty PCB has nothing to show in 3D, so this look fails each time.
    const failing: [string, object] = ["look", { target: "3d" }]
    replies = [
      calls(failing),
      calls(failing),
      calls(failing),
      calls(["look", { target: "schematic" }]),
      says("The 3D board was empty; here is the schematic."),
    ]
    const events = await run("show me the 3d board")

    const looks = lookEnds(events)
    expect(looks.map((e) => e.isError)).toEqual([true, true, true, false])
    const guarded = sent[3].messages.filter((m) => m.role === "tool").at(-1)!
    expect(String(guarded.content)).toContain("already failed 2 times")
    expect(drawn).toHaveLength(1)
  })

  it("keeps every picture a request may carry, then the newest few at once, and says an old one was left out", async () => {
    const one = calls(["look", { target: "schematic" }])
    replies = [calls(["add_component", { part_id: "resistor", x: 0, y: 0 }]), ...Array(PROXY_MAX_IMAGES + 2).fill(one), says("Done.")]
    await run("look and look")
    // Up to what the proxy takes nothing sent before changes, so its cache holds; past it, several go together.
    expect(sent.map((b) => imagesIn(b.messages).length)).toEqual([0, 0, 1, 2, 3, 4, 5, 6, 7, 8, KEEP_IMAGES, KEEP_IMAGES + 1])
    expect(JSON.stringify(sent[9].messages)).not.toContain(OMITTED)
    const last = sent.at(-1)!.messages
    expect(JSON.stringify(last)).toContain(OMITTED)
    // Every look still has its own tool result, so no call is left without an answer.
    expect(last.filter((m) => m.role === "tool")).toHaveLength(PROXY_MAX_IMAGES + 3)
  })

  it("still answers when the editor has nowhere to draw: the model gets the numbers", async () => {
    setLookRenderer(null)
    replies = [calls(["add_component", { part_id: "resistor", x: 0, y: 0 }]), calls(["look", { target: "schematic" }]), says("Checked the numbers only.")]
    const events = await run("look")
    expect(events.at(-1)).toMatchObject({ type: "done" })
    const last = sent.at(-1)!.messages
    expect(imagesIn(last)).toHaveLength(0)
    expect(lastToolResult(last)).toContain("nowhere to draw one")
  })
})

describe("pictures over many requests", () => {
  /** A renderer that makes pictures at the byte cap, one distinct picture per look, and keeps them. */
  const bigPictures = (bytes = MAX_IMAGE_BYTES - 10_000) => {
    const made: string[] = []
    setLookRenderer({
      async svg(_svg, size) {
        const picture = fakePicture(String.fromCharCode(97 + made.length), bytes)
        made.push(dataUrl(picture))
        return { ...picture, ...size }
      },
      async board3d() {
        throw new Error("not used")
      },
    })
    return made
  }
  const dataUrl = (i: { mediaType: string; base64: string }) => `data:${i.mediaType};base64,${i.base64}`
  const threeLooks = calls(["look", { target: "schematic" }], ["look", { target: "schematic" }], ["look", { target: "schematic" }])
  const wirePictures = (messages: Wire[]) => imagesIn(messages).map((p) => p.image_url!.url)
  const proxyAccepts = (body: { messages: Wire[] }) => imagePolicyError({ model: "vendor/large", ...body })

  it("never sends a request the proxy would refuse, with three 440 KB looks in each of three requests", async () => {
    const made = bigPictures()
    replies = [
      calls(["add_component", { part_id: "resistor", x: 0, y: 0 }]),
      threeLooks,
      says("Looked."),
      threeLooks,
      says("Looked again."),
      threeLooks,
      says("And again."),
    ]
    await run("first")
    await run("second")
    await run("third")

    expect(made).toHaveLength(9)
    expect(sent).toHaveLength(7)
    for (const body of sent) expect(proxyAccepts(body)).toBeNull()
    // The request after each batch holds all three of its pictures, in order, and the newest of the older ones.
    expect(wirePictures(sent[2].messages)).toEqual(made.slice(0, 3))
    expect(wirePictures(sent[4].messages)).toEqual(made.slice(6 - KEEP_IMAGES, 6))
    expect(wirePictures(sent[6].messages)).toEqual(made.slice(9 - KEEP_IMAGES, 9))
    // What the older ones were is still said, where each stood.
    expect(JSON.stringify(sent[6].messages)).toContain(OMITTED)
  })

  it("keeps the whole of a batch bigger than it usually keeps, and no older picture", async () => {
    const made = bigPictures(100_000)
    const one = calls(["look", { target: "schematic" }])
    const batch = PROXY_MAX_IMAGES - 1
    const many = calls(...Array.from({ length: batch }, () => ["look", { target: "schematic" }] as [name: string, input: object]))
    replies = [calls(["add_component", { part_id: "resistor", x: 0, y: 0 }]), one, one, says("Done."), many, says("Done.")]
    await run("one at a time")
    expect(wirePictures(sent.at(-1)!.messages)).toEqual(made.slice(0, 2))
    await run("many at once")
    expect(wirePictures(sent.at(-1)!.messages)).toEqual(made.slice(2, 2 + batch))
    for (const body of sent) expect(proxyAccepts(body)).toBeNull()
  })

  it("leaves a picture out instead of sending one the proxy would refuse, and the conversation goes on", async () => {
    // A renderer that breaks its own cap: 700 KB is over the proxy's limit for one picture.
    const made = bigPictures(700_000)
    replies = [calls(["add_component", { part_id: "resistor", x: 0, y: 0 }]), threeLooks, says("Numbers only, then."), says("Still here.")]
    await run("too big")
    await run("and the next message")
    expect(made).toHaveLength(3)
    for (const body of sent) {
      expect(proxyAccepts(body)).toBeNull()
      expect(imagesIn(body.messages)).toHaveLength(0)
    }
    expect(JSON.stringify(sent[2].messages)).toContain(OMITTED)
    expect(sent).toHaveLength(4)
  })

  it("after a stop mid-batch, a look that made its picture has it in the next message, and one that did not says nothing of one", async () => {
    const controller = new AbortController()
    const made: string[] = []
    setLookRenderer({
      async svg(_svg, size) {
        if (made.length === 1) {
          // The user presses stop while the second picture is being drawn.
          controller.abort()
          throw new Error("drawing was stopped")
        }
        const picture = fakePicture("a", 20_000)
        made.push(dataUrl(picture))
        return { ...picture, ...size }
      },
      async board3d() {
        throw new Error("not used")
      },
    })
    replies = [calls(["add_component", { part_id: "resistor", x: 0, y: 0 }]), threeLooks]
    const events = await run("look three times", controller.signal)
    expect(events.at(-1)).toMatchObject({ type: "done", stopReason: "aborted" })

    replies = [says("Carrying on.")]
    await run("go on")
    const messages = sent.at(-1)!.messages
    const results = messages.filter((m) => m.role === "tool").slice(-3)
    expect(results).toHaveLength(3)
    // The first look made its picture and the model has it, straight after the tool results.
    expect(String(results[0].content)).toContain("is in the next message")
    expect(wirePictures(messages)).toEqual(made)
    const afterResults = messages[messages.lastIndexOf(results[2]) + 1]
    expect(afterResults.role).toBe("user")
    expect(JSON.stringify(afterResults.content)).toContain("image_url")
    // The others made none and promise none.
    for (const result of results.slice(1)) {
      expect(String(result.content)).not.toContain("next message")
      expect(String(result.content)).not.toContain("picture (")
    }
    for (const body of sent) expect(proxyAccepts(body)).toBeNull()
  })
})

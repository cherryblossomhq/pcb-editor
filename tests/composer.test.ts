// @vitest-environment jsdom
import { describe, expect, it } from "vitest"
import { attachmentKind, attachmentMessage, cutText, joinPages, MAX_FILE_CHARS, type Attachment } from "../src/ai/attachments"
import { chatTitle, parseChat, serializeChat } from "../src/ai/chatFile"
import { compactHistory } from "../src/ai/compact"
import type { ChatMessage } from "../src/ai/managedAi"
import { autoChoice, chooseModel, maxTokensFor, requestWeight, type AutoRequest } from "../src/ai/modelChoice"
import { OMITTED, pictureMessage, pruneImages } from "../src/ai/vision/messages"
import { AUTO_MODEL, DEFAULT_SETTINGS, loadSettings } from "../src/store/settings"
import type { Entry } from "../src/store/copilotStore"

// The composer's parts that aren't drawing: Auto's pick, the files attached to a message, and how a chat keeps them.

const MODELS = ["anthropic/claude-sonnet-5.5", "anthropic/claude-opus-5.5"]
const ask = (prompt: string, more: Partial<AutoRequest> = {}): AutoRequest => ({ mode: "agent", prompt, pictures: 0, files: 0, parts: 12, warm: null, ...more })

describe("Auto", () => {
  it("weighs a request by what it asks for", () => {
    for (const prompt of [
      "route the board",
      "Lay out the PCB and pour GND",
      "design a USB-C charger for a single LiPo cell",
      "build a 3.3 V power supply from 12 V",
      "make a board that blinks an LED",
      "review the schematic before I order it",
      "Is this ready for production?\nFix all the warnings",
      "- add a regulator\n- add a LED\n- add a button",
    ]) {
      expect(requestWeight(ask(prompt)), prompt).toBe("heavy")
    }
    for (const prompt of ["change R1 to 10k", "add a 100 nF cap to U1's VCC", "make R1 a 10k resistor on the board", "why is C3 there?", "rename NET3 to LED_EN"]) {
      expect(requestWeight(ask(prompt)), prompt).toBe("standard")
    }
    // A sketch or a datasheet to build from, a long spec, an empty project told to build.
    expect(requestWeight(ask("this one", { pictures: 1 }))).toBe("heavy")
    expect(requestWeight(ask("use this part", { files: 1 }))).toBe("heavy")
    expect(requestWeight(ask("x".repeat(600)))).toBe("heavy")
    expect(requestWeight(ask("an ESP32 with a USB port", { parts: 0 }))).toBe("heavy")
    expect(requestWeight(ask("what can you do?", { parts: 0 }))).toBe("standard")
  })

  it("in Ask, answers a quick question briefly and gives a review the strongest model", () => {
    expect(requestWeight(ask("where do I get the Gerbers?", { mode: "ask" }))).toBe("light")
    expect(requestWeight(ask("what does this part do?", { mode: "ask", pictures: 1 }))).toBe("standard")
    expect(requestWeight(ask("review the power section for mistakes", { mode: "ask" }))).toBe("heavy")
    // Ask never builds, whatever the words.
    expect(requestWeight(ask("how would you route the USB pair?", { mode: "ask" }))).toBe("light")
  })

  it("picks the everyday model for everyday work and the strongest, thinking longest, for heavy work", () => {
    expect(autoChoice(MODELS, ask("change R1 to 10k"))).toEqual({ model: MODELS[0], effort: "medium", auto: true })
    expect(autoChoice(MODELS, ask("route the board"))).toEqual({ model: MODELS[1], effort: "high", auto: true })
    expect(autoChoice(MODELS, ask("what is this?", { mode: "ask" }))).toEqual({ model: MODELS[0], effort: "low", auto: true })
    // One model: only the effort changes.
    expect(autoChoice(MODELS.slice(0, 1), ask("route the board"))).toEqual({ model: MODELS[0], effort: "high", auto: true })
    // A request that isn't typed (Clean up with AI) is everyday work.
    expect(autoChoice(MODELS, null)).toEqual({ model: MODELS[0], effort: "medium", auto: true })
    expect(autoChoice([], ask("hi"))).toBeNull()
  })

  it("keeps a warm chat on what it ran on when the next request is lighter, and moves up when it is heavier", () => {
    const strong = { model: MODELS[1], effort: "high" as const, auto: true }
    const everyday = { model: MODELS[0], effort: "medium" as const, auto: true }
    expect(autoChoice(MODELS, ask("thanks", { warm: strong }))).toEqual(strong)
    expect(autoChoice(MODELS, ask("route it now", { warm: everyday }))).toEqual(strong)
    // A model the plan no longer has, or one the user picked, isn't Auto's to keep.
    expect(autoChoice(MODELS.slice(0, 1), ask("thanks", { warm: strong }))).toEqual({ ...everyday })
    expect(autoChoice(MODELS, ask("thanks", { warm: { ...strong, auto: false } }))).toEqual(everyday)
  })

  it("runs the user's pick at its effort while the plan has it, and Auto otherwise", () => {
    expect(chooseModel(MODELS, { model: MODELS[1], efforts: {} }, ask("hi"))).toEqual({ model: MODELS[1], effort: "high", auto: false })
    expect(chooseModel(MODELS, { model: MODELS[0], efforts: {} }, ask("hi"))).toEqual({ model: MODELS[0], effort: "medium", auto: false })
    expect(chooseModel(MODELS, { model: MODELS[1], efforts: { [MODELS[1]]: "low" } }, ask("hi"))).toEqual({ model: MODELS[1], effort: "low", auto: false })
    expect(chooseModel(MODELS.slice(0, 1), { model: MODELS[1], efforts: {} }, ask("hi"))).toMatchObject({ model: MODELS[0], auto: true })
    expect(chooseModel(MODELS, { model: AUTO_MODEL, efforts: {} }, ask("route it"))).toMatchObject({ model: MODELS[1], auto: true })
    expect(maxTokensFor("high")).toBeGreaterThan(maxTokensFor("medium"))
    expect(maxTokensFor("high")).toBeLessThanOrEqual(64_000)
  })

  it("is the default, and a model picked before Auto stays picked", () => {
    expect(DEFAULT_SETTINGS).toMatchObject({ model: AUTO_MODEL, mode: "agent", efforts: {} })
    const stored = (value: object) => {
      localStorage.setItem("cherryblossom:editor:settings", JSON.stringify(value))
      return loadSettings()
    }
    expect(stored({ model: null })).toMatchObject({ model: AUTO_MODEL, mode: "agent" })
    expect(stored({ model: MODELS[0], mode: "ask", efforts: { [MODELS[1]]: "low", x: "turbo" } })).toMatchObject({ model: MODELS[0], mode: "ask", efforts: { [MODELS[1]]: "low" } })
    expect(stored({ mode: "yolo" }).mode).toBe("agent")
    localStorage.removeItem("cherryblossom:editor:settings")
  })
})

describe("attachments", () => {
  const picture = (n: number) => ({ mediaType: "image/png" as const, base64: `iVBORw0KGgo${"A".repeat(n)}`, width: 10, height: 10, bytes: n })

  it("knows a picture, a PDF and a text file, and nothing else", () => {
    expect(attachmentKind({ name: "a.png", type: "image/png" })).toBe("image")
    expect(attachmentKind({ name: "shot", type: "image/webp" })).toBe("image")
    expect(attachmentKind({ name: "logo.svg", type: "image/svg+xml" })).toBeNull()
    expect(attachmentKind({ name: "TPS61023.PDF", type: "" })).toBe("pdf")
    expect(attachmentKind({ name: "bom.csv", type: "text/csv" })).toBe("text")
    expect(attachmentKind({ name: "board.kicad_pcb", type: "" })).toBe("text")
    expect(attachmentKind({ name: "firmware.bin", type: "application/octet-stream" })).toBeNull()
  })

  it("cuts a long file and says what it kept", () => {
    expect(cutText("short")).toEqual({ text: "short" })
    const long = Array.from({ length: 20_000 }, (_, i) => `line ${i}`).join("\n")
    const cut = cutText(long)
    expect(cut.text.length).toBeLessThanOrEqual(MAX_FILE_CHARS)
    expect(cut.text.endsWith("\n")).toBe(false)
    expect(cut.note).toMatch(/^the first [\d,]+ of [\d,]+ characters$/)
    expect(joinPages(["one", "two"], 2)).toEqual({ text: "[Page 1]\none\n\n[Page 2]\ntwo" })
    expect(joinPages(["a".repeat(40_000), "b".repeat(40_000)], 9)).toMatchObject({ note: "pages 1 to 1 of 9" })
  })

  it("keeps the pictures attached to the request under way, whatever look takes after them", () => {
    const attached = attachmentMessage([1, 2, 3].map((i): Attachment => ({ name: `p${i}.png`, kind: "image", image: picture(100) })))
    const history: ChatMessage[] = [{ role: "user", content: "build this" }, attached, pictureMessage([picture(100)]), pictureMessage([picture(100)]), pictureMessage([picture(100)])]
    pruneImages(history, 2, undefined, attached)
    const images = (m: ChatMessage) => (Array.isArray(m.content) ? m.content.filter((p) => p.type === "image_url").length : 0)
    expect(history.map(images)).toEqual([0, 3, 0, 1, 1])
    // Without the pin, the oldest go first, the user's among them.
    const unpinned: ChatMessage[] = [{ role: "user", content: "build this" }, attachmentMessage([{ name: "p.png", kind: "image", image: picture(100) }]), pictureMessage([picture(100)]), pictureMessage([picture(100)])]
    pruneImages(unpinned, 2)
    expect(unpinned.map(images)).toEqual([0, 0, 1, 1])
  })

  it("leaves an older request's file text out once the chat is compacted", () => {
    const file = attachmentMessage([{ name: "spec.txt", kind: "text", text: "x".repeat(5_000) }])
    const history: ChatMessage[] = [
      { role: "user", content: "use this spec" },
      file,
      { role: "assistant", content: "Done." },
      { role: "user", content: "next" },
      { role: "assistant", content: "Ok." },
      { role: "user", content: "and next" },
      { role: "assistant", content: "Ok." },
    ]
    const { messages } = compactHistory(history)
    const parts = messages[1].content as { type: string; text: string }[]
    expect(parts[1].text).toBe("[The file spec.txt the user attached earlier, left out to keep the chat small. Ask the user to attach it again if you need it.]")
    // The latest requests keep theirs.
    const recent: ChatMessage[] = [{ role: "user", content: "use this spec" }, file, { role: "assistant", content: "Done." }]
    expect(compactHistory(recent).messages).toBe(recent)
  })

  it("is stored by name, without its picture, in the request it came with", () => {
    const entries: Entry[] = [
      { kind: "user", id: 1, text: "", attachments: [{ name: "sketch.png", kind: "image", preview: "data:image/jpeg;base64,AAAA" }, { name: "TPS61023.pdf", kind: "pdf", note: "pages 1 to 3 of 30" }] },
      { kind: "assistant", id: 2, text: "A boost converter." },
    ]
    const conversation = {
      id: "conv",
      messages: [
        { role: "user", content: "Look at the attached files." },
        attachmentMessage([
          { name: "sketch.png", kind: "image", image: picture(100) },
          { name: "TPS61023.pdf", kind: "pdf", text: "Boost converter", note: "pages 1 to 3 of 30" },
        ]),
        { role: "assistant", content: "A boost converter." },
      ] satisfies ChatMessage[],
    }
    const parts = serializeChat(entries, conversation)
    // A header and one request: the files' message stays with the message it came with.
    expect(parts).toHaveLength(2)
    expect(parts[1]).not.toContain("base64")
    const read = parseChat(parts)!
    expect(read.entries[0]).toEqual({ kind: "user", id: 1, text: "", attachments: [{ name: "sketch.png", kind: "image" }, { name: "TPS61023.pdf", kind: "pdf", note: "pages 1 to 3 of 30" }] })
    const files = read.conversation.messages[1].content as { type: string; text: string }[]
    expect(files.map((p) => p.type)).toEqual(["text", "text", "text", "text"])
    expect(files[2].text).toBe(OMITTED)
    expect(chatTitle(entries)).toBe("sketch.png")
  })
})

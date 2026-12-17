import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import type { ChatSummary, ChatWrite } from "../../src/store/chats"
import { ChatStore } from "../main/chats"
import { desktopChats } from "../renderer/storage"
import type { DesktopChats } from "../shared/api"

let root: string
let dir: string
const changed: string[] = []
const open = () => new ChatStore(dir, { changed: (project) => changed.push(project) })

const whole = (id: string, parts: string[], title = "add an LED"): ChatWrite => ({ id, title, createdAt: 1000, base: null, count: parts.length, parts: parts.map((content, index) => ({ index, content })) })

beforeEach(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), "cb-chats-"))
  dir = path.join(root, "chats")
  changed.length = 0
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

describe("the chats on this computer's projects", () => {
  test("are there when the app opens again, newest first, each on its own project", async () => {
    const chats = open()
    const first = await chats.save("p1", whole("chat-1", ["head", "first request"]))
    const second = await chats.save("p1", whole("chat-2", ["head", "say hi"], "say hi"))
    await chats.save("p2", whole("chat-3", ["head", "other"], "other"))
    expect(first.ok && second.ok).toBe(true)
    expect(changed).toEqual(["p1", "p1", "p2"])

    const again = open()
    expect((await again.list("p1")).map((c) => c.title)).toEqual(["say hi", "add an LED"])
    expect((await again.list("p2")).map((c) => c.id)).toEqual(["chat-3"])
    expect(await again.load("p1", "chat-1")).toMatchObject({ id: "chat-1", title: "add an LED", createdAt: 1000, parts: ["head", "first request"] })
    // Another project's chat isn't this one's.
    expect(await again.load("p2", "chat-1")).toBeNull()
  })

  test("takes a save of the parts that changed on top of what it has, and turns one that is behind away", async () => {
    const chats = open()
    const saved = await chats.save("p1", whole("chat-1", ["head", "first"]))
    if (!saved.ok) throw new Error("not saved")
    const next = await chats.save("p1", { id: "chat-1", title: "add an LED", createdAt: 1000, base: saved.updatedAt, count: 3, parts: [{ index: 1, content: "first, answered" }, { index: 2, content: "second" }] })
    if (!next.ok) throw new Error("not saved")
    expect(next.updatedAt).toBeGreaterThan(saved.updatedAt)
    expect((await chats.load("p1", "chat-1"))!.parts).toEqual(["head", "first, answered", "second"])

    // Saved from where another window no longer is: that window writes the chat whole.
    expect(await chats.save("p1", { ...whole("chat-1", ["x"]), base: saved.updatedAt, parts: [] })).toEqual({ ok: false, reason: "stale" })
    expect(await chats.save("p1", { ...whole("chat-1", ["x"]), base: 1 })).toEqual({ ok: false, reason: "stale" })
    // Parts numbered wrong, a chat id that is no file name, a chat of another project.
    expect(await chats.save("p1", { ...whole("chat-9", ["head"]), count: 2 })).toEqual({ ok: false, reason: "invalid" })
    expect(await chats.save("p1", whole("../away", ["head"]))).toEqual({ ok: false, reason: "invalid" })
    expect(await chats.save("p2", whole("chat-1", ["head"]))).toEqual({ ok: false, reason: "not_found" })
    expect(await chats.save("p1", whole("chat-big", ["x".repeat(8_000_001)]))).toEqual({ ok: false, reason: "too_large" })
    expect((await readdir(dir)).sort()).toEqual([".index.json", "chat-1.json"])
  })

  test("deletes a chat, and all of a project's with it", async () => {
    const chats = open()
    await chats.save("p1", whole("chat-1", ["head"]))
    await chats.save("p1", whole("chat-2", ["head"]))
    await chats.save("p2", whole("chat-3", ["head"]))
    await chats.remove("p2", "chat-1")
    expect(await chats.list("p1")).toHaveLength(2)

    changed.length = 0
    await chats.remove("p1", "chat-1")
    expect((await chats.list("p1")).map((c) => c.id)).toEqual(["chat-2"])
    await chats.removeProject("p1")
    expect(await chats.list("p1")).toEqual([])
    expect(changed).toEqual(["p1", "p1"])
    expect((await readdir(dir)).sort()).toEqual([".index.json", "chat-3.json"])
    expect((await open().list("p2")).map((c) => c.id)).toEqual(["chat-3"])
  })

  test("lists its files again when the index is gone or behind them, and lets a chat deleted by another program go", async () => {
    const chats = open()
    await chats.save("p1", whole("chat-1", ["head"]))
    await chats.save("p1", whole("chat-2", ["head"], "say hi"))
    await rm(path.join(dir, ".index.json"))
    await writeFile(path.join(dir, "notes.txt"), "not a chat")
    await writeFile(path.join(dir, "broken.json"), "{")
    expect((await open().list("p1")).map((c) => c.title)).toEqual(["say hi", "add an LED"])
    expect(JSON.parse(await readFile(path.join(dir, ".index.json"), "utf8")).chats).toHaveLength(2)

    const again = open()
    await again.list("p1")
    await rm(path.join(dir, "chat-1.json"))
    expect(await again.load("p1", "chat-1")).toBeNull()
    expect((await again.list("p1")).map((c) => c.id)).toEqual(["chat-2"])
    expect((await open().list("p1")).map((c) => c.id)).toEqual(["chat-2"])
  })
})

describe("the panel's chats in a window of the app", () => {
  test("follow every window's saves, the last list asked for being the one shown", async () => {
    let onChanged: () => void = () => {}
    const answers: ((list: ChatSummary[]) => void)[] = []
    const api: DesktopChats = {
      list: () => new Promise((resolve) => answers.push(resolve)),
      load: async () => null,
      save: async () => ({ ok: true, updatedAt: 1 }),
      remove: async () => {},
      onChanged: (_project, listener) => {
        onChanged = listener
        return () => (onChanged = () => {})
      },
    }
    const shown: string[][] = []
    const stop = desktopChats(api).watch("p1", (list) => shown.push((list ?? []).map((c) => c.id)), () => {})
    const chat = (id: string): ChatSummary => ({ id, title: id, createdAt: 1, updatedAt: 1 })
    answers[0]([chat("a")])
    await vi.waitFor(() => expect(shown).toEqual([["a"]]))

    // Two saves in quick succession: the first list comes back last, and is behind.
    onChanged()
    onChanged()
    answers[2]([chat("c"), chat("b"), chat("a")])
    answers[1]([chat("b"), chat("a")])
    await vi.waitFor(() => expect(shown).toEqual([["a"], ["c", "b", "a"]]))

    stop()
    onChanged()
    expect(answers).toHaveLength(3)
  })
})

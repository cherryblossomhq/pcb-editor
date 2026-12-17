import { mkdir, readFile, readdir, rename, rm, writeFile } from "node:fs/promises"
import path from "node:path"
import { applyChatWrite, type ChatSaveOutcome, type ChatSummary, type ChatWrite, type StoredChat } from "../../src/store/chats"

// The chats on this computer's projects, Sakura's and the user's own agents' alike, so the AI panel's history is there
// when the app opens again (`ChatSource` in `src/store/chats.ts`). Each chat is one file in the app's user data,
// `chats/<chat id>.json`: its project, title, dates and the chat file's parts (`src/ai/chatFile.ts`), which are kept
// as they come and never read here. `.index.json` beside them lists them without reading each, and is made again from
// the files when it is missing or behind. The main process is the only writer, one change at a time, so the app's
// windows never write over each other. Carrying an agent's chat on also needs that agent's session with it, which the
// agents keep (`sessions.json`, `agents/manager.ts`).

const EXT = ".json"
const INDEX = ".index.json"
const VERSION = 1
/** Past what the editor ever writes (`MAX_CHAT_FILE_BYTES`, 2 MB), with room: anything bigger isn't a chat. */
const MAX_BYTES = 8_000_000
const MAX_TITLE = 200

interface Indexed extends ChatSummary {
  project: string
}

type ChatFile = Indexed & { parts: string[] }

export interface ChatStoreOptions {
  /** A project's chats changed: one was saved or deleted. */
  changed?(project: string): void
}

const isChatId = (id: unknown): id is string => typeof id === "string" && /^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/.test(id)
const isProjectId = (id: unknown): id is string => typeof id === "string" && id.length > 0 && id.length <= 1000
const isChatFile = (name: string) => name.endsWith(EXT) && isChatId(name.slice(0, -EXT.length))
const summaryOf = ({ id, title, createdAt, updatedAt }: Indexed): ChatSummary => ({ id, title, createdAt, updatedAt })
const byNewest = (a: ChatSummary, b: ChatSummary) => b.updatedAt - a.updatedAt

/** A chat's listing as a file or the index has it, or null when it isn't one. */
function indexedOf(value: unknown): Indexed | null {
  if (!value || typeof value !== "object") return null
  const v = value as Record<string, unknown>
  if (!isChatId(v.id) || !isProjectId(v.project) || typeof v.title !== "string") return null
  if (typeof v.createdAt !== "number" || typeof v.updatedAt !== "number") return null
  return { id: v.id, project: v.project, title: v.title, createdAt: v.createdAt, updatedAt: v.updatedAt }
}

export class ChatStore {
  /** Every chat's listing, by chat id: read on first use. */
  private index: Map<string, Indexed> | null = null
  private queue: Promise<unknown> = Promise.resolve()

  constructor(
    readonly dir: string,
    private readonly options: ChatStoreOptions = {},
  ) {}

  /** A project's chats, newest first. */
  list(project: string): Promise<ChatSummary[]> {
    return this.serial(async () => {
      const index = await this.opened()
      return [...index.values()].filter((c) => c.project === project).map(summaryOf).sort(byNewest)
    })
  }

  /** One chat, or null when it is gone (or on another project). */
  load(project: string, chat: string): Promise<StoredChat | null> {
    return this.serial(async () => {
      const index = await this.opened()
      const entry = index.get(chat)
      if (!entry || entry.project !== project) return null
      const file = await this.read(chat)
      if (!file || file.project !== project) {
        // Deleted by another program: it goes from the list too.
        index.delete(chat)
        await this.saveIndex()
        this.options.changed?.(project)
        return null
      }
      // The file is the truth: an index written before a crash may be one save behind it.
      if (file.updatedAt !== entry.updatedAt || file.title !== entry.title) {
        const { parts: _, ...listing } = file
        index.set(chat, listing)
        await this.saveIndex()
      }
      return { id: file.id, title: file.title, createdAt: file.createdAt, updatedAt: file.updatedAt, parts: file.parts }
    })
  }

  /** A save, on top of what is stored at `write.base`, as `ChatSource.save` says. */
  save(project: string, write: ChatWrite): Promise<ChatSaveOutcome> {
    return this.serial(async (): Promise<ChatSaveOutcome> => {
      if (!isProjectId(project) || !write || !isChatId(write.id) || typeof write.title !== "string" || typeof write.createdAt !== "number" || !Array.isArray(write.parts)) {
        return { ok: false, reason: "invalid" }
      }
      const index = await this.opened()
      const previous = index.get(write.id)
      if (previous && previous.project !== project) return { ok: false, reason: "not_found" }
      if (write.base !== null && previous?.updatedAt !== write.base) return { ok: false, reason: "stale" }
      const stored = write.base !== null ? ((await this.read(write.id))?.parts ?? null) : null
      // What the parts go on top of is gone: the tab writes the chat whole.
      if (write.base !== null && !stored) return { ok: false, reason: "stale" }
      const parts = applyChatWrite(stored, write)
      if (!parts) return { ok: false, reason: "invalid" }
      if (parts.reduce((n, part) => n + Buffer.byteLength(part), 0) > MAX_BYTES) return { ok: false, reason: "too_large" }
      // After every other save, so the newest chat is first even within one millisecond.
      let updatedAt = Date.now()
      for (const c of index.values()) updatedAt = Math.max(updatedAt, c.updatedAt + 1)
      const listing: Indexed = { id: write.id, project, title: write.title.slice(0, MAX_TITLE), createdAt: previous?.createdAt ?? write.createdAt, updatedAt }
      await this.write({ ...listing, parts })
      index.set(write.id, listing)
      await this.saveIndex()
      this.options.changed?.(project)
      return { ok: true, updatedAt }
    })
  }

  remove(project: string, chat: string): Promise<void> {
    return this.serial(async () => {
      const index = await this.opened()
      if (index.get(chat)?.project !== project) return
      await rm(this.fileOf(chat), { force: true })
      index.delete(chat)
      await this.saveIndex()
      this.options.changed?.(project)
    })
  }

  /** A project was deleted: its chats go with it. */
  removeProject(project: string): Promise<void> {
    return this.serial(async () => {
      const index = await this.opened()
      const chats = [...index.values()].filter((c) => c.project === project)
      if (!chats.length) return
      for (const { id } of chats) {
        await rm(this.fileOf(id), { force: true })
        index.delete(id)
      }
      await this.saveIndex()
      this.options.changed?.(project)
    })
  }

  private fileOf(chat: string) {
    return path.join(this.dir, `${chat}${EXT}`)
  }

  /** The index, read and brought in line with the files the first time: a chat's file it misses is read, a listing whose file is gone dropped. */
  private async opened(): Promise<Map<string, Indexed>> {
    if (this.index) return this.index
    const kept = new Map<string, Indexed>()
    try {
      const raw = JSON.parse(await readFile(path.join(this.dir, INDEX), "utf8")) as { chats?: unknown }
      if (Array.isArray(raw.chats)) for (const value of raw.chats) {
        const listing = indexedOf(value)
        if (listing) kept.set(listing.id, listing)
      }
    } catch {
      // No index yet, or one that can't be read: the files are listed afresh.
    }
    let names: string[] = []
    try {
      names = (await readdir(this.dir)).filter(isChatFile)
    } catch {
      // No chats yet.
    }
    const index = new Map<string, Indexed>()
    let behind = false
    for (const name of names) {
      const id = name.slice(0, -EXT.length)
      let listing = kept.get(id) ?? null
      if (!listing) {
        behind = true
        const file = await this.read(id)
        if (!file) continue
        const { parts: _, ...rest } = file
        listing = rest
      }
      index.set(id, listing)
    }
    if (index.size !== kept.size) behind = true
    this.index = index
    if (behind) await this.saveIndex()
    return index
  }

  private async read(chat: string): Promise<ChatFile | null> {
    try {
      const raw = JSON.parse(await readFile(this.fileOf(chat), "utf8")) as { parts?: unknown }
      const listing = indexedOf(raw)
      if (!listing || listing.id !== chat || !Array.isArray(raw.parts) || !raw.parts.every((p) => typeof p === "string")) return null
      return { ...listing, parts: raw.parts as string[] }
    } catch {
      return null
    }
  }

  /** Write a file whole, through a temporary one, so a crash never leaves half of it. */
  private async writeWhole(file: string, body: string) {
    await mkdir(this.dir, { recursive: true })
    const temp = path.join(this.dir, `.${path.basename(file)}.${process.pid}.tmp`)
    await writeFile(temp, body, "utf8")
    await rename(temp, file)
  }

  private write(chat: ChatFile) {
    return this.writeWhole(this.fileOf(chat.id), JSON.stringify({ version: VERSION, ...chat }))
  }

  private saveIndex() {
    return this.writeWhole(path.join(this.dir, INDEX), JSON.stringify({ version: VERSION, chats: [...(this.index?.values() ?? [])] }))
  }

  private serial<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.queue.then(fn, fn)
    this.queue = run.catch(() => {})
    return run
  }
}

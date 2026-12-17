import { existsSync } from "node:fs"
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js"
import { afterAll, beforeAll, describe, expect, test } from "vitest"
import type { AgentAccess, AgentAnswer, AgentAsk, AgentEvent, AgentModel, AgentRequest } from "../../src/ai/agents"
import { acpAgents, acpAsk, openCodeModels, sessionModels } from "../main/agents/acp"
import { AgentBridge } from "../main/agents/bridge"
import { claudeAsk, claudeCode, listedModels } from "../main/agents/claudeCode"
import { codex, codexAnswer, codexModel, shownCommand, threadSettings } from "../main/agents/codex"
import { findCommand } from "../main/agents/env"
import { AgentManager, chatFolderName, checkRequest, folderWords } from "../main/agents/manager"
import type { AgentDriver, AgentRun } from "../main/agents/types"

// The agents the app runs, against stand-ins for their commands that speak each one's protocol as
// the real ones do (checked by hand against Claude Code 2.1, Codex 0.172 and OpenCode 1.18), and the
// MCP server they reach Sakura's tools through.

const request: AgentRequest = {
  agent: "claude-code",
  chat: "chat-1",
  project: "p1",
  content: [{ type: "text", text: "Count the parts." }],
  instructions: "You work in Cherry Blossom.",
  tools: [{ name: "get_design", description: "Read the design.", inputSchema: { type: "object", properties: {} } }],
}

describe("the agents' MCP server", () => {
  const bridge = new AgentBridge()
  afterAll(() => bridge.close())

  test("gives a session's tools to its own address only, and runs its calls", async () => {
    const calls: string[] = []
    const opened = await bridge.open({
      tools: () => request.tools,
      call: async (name) => {
        calls.push(name)
        return { content: [{ type: "text", text: "3 parts" }, { type: "image", mediaType: "image/png", base64: "iVBORw0KGgo=" }], isError: false }
      },
    })
    const client = new Client({ name: "test", version: "1" })
    await client.connect(new StreamableHTTPClientTransport(new URL(opened.url)))
    expect((await client.listTools()).tools.map((t) => t.name)).toEqual(["get_design"])
    const result = await client.callTool({ name: "get_design", arguments: {} })
    expect(result.content).toEqual([
      { type: "text", text: "3 parts" },
      { type: "image", data: "iVBORw0KGgo=", mimeType: "image/png" },
    ])
    expect(calls).toEqual(["get_design"])
    await client.close()

    const other = new URL(opened.url)
    other.pathname = "/s/not-a-session"
    expect((await fetch(other, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" })).status).toBe(404)
    // A web page can't reach it.
    expect((await fetch(opened.url, { method: "POST", headers: { "content-type": "application/json", origin: "https://example.com" }, body: "{}" })).status).toBe(403)
    opened.close()
    expect((await fetch(opened.url, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" })).status).toBe(404)
  })
})

describe("a request from a window", () => {
  test("is checked before it runs", () => {
    expect(checkRequest(request)).toBe(request)
    expect(checkRequest({ ...request, agent: "rm -rf" })).toBe("Unknown agent.")
    expect(checkRequest({ ...request, chat: "" })).toBe("No chat.")
    expect(checkRequest({ ...request, project: undefined })).toBe("No project.")
    expect(checkRequest({ ...request, content: [{ type: "image", mediaType: "image/gif", base64: "" }] })).toBe("Bad message.")
    expect(checkRequest({ ...request, tools: [{ name: "x" }] })).toBe("Bad tools.")
    expect(checkRequest({ ...request, effort: "high", fast: true })).toEqual({ ...request, effort: "high", fast: true })
    expect(checkRequest({ ...request, effort: 3 })).toBe("Bad effort.")
    expect(checkRequest({ ...request, fast: "yes" })).toBe("Bad fast mode.")
    expect(checkRequest({ ...request, access: "full" })).toEqual({ ...request, access: "full" })
    expect(checkRequest({ ...request, access: "bypass" })).toBe("Bad access.")
    expect(checkRequest(null)).toBe("No request.")
  })
})

describe("a chat's folder", () => {
  test("is named for the day, the first message's words and the chat", () => {
    const day = new Date(2026, 11, 6, 23, 30)
    expect(folderWords("Make me a blinky board, with 3 LEDs!")).toBe("make-me-a-blinky-board")
    expect(folderWords("Câblage d'un régulateur")).toBe("cablage-d-un-regulateur")
    expect(folderWords("回路を作って")).toBe("")
    expect(folderWords("a".repeat(60))).toBe("a".repeat(40))
    expect(folderWords("supercalifragilistic expialidocious sounds atrocious")).toBe("supercalifragilistic-expialidocious")
    expect(chatFolderName("1F3A9C2E-0000-4000-8000-00009C2E77AB", "A blinky board", day)).toBe("2026-12-06-a-blinky-board-9c2e77ab")
    expect(chatFolderName("ab-12", "回路を作って", day)).toBe("2026-12-06-ab12")
  })

  test("is made once per chat, never takes a folder already there, is kept, and stays when the chat is forgotten", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "cb-chats-"))
    try {
      const options = { userData: path.join(dir, "data"), folder: path.join(dir, ".cherryblossom", "chats"), trash: async () => {}, appVersion: "0", stdioScript: "", electron: "" }
      const day = new Date(2026, 11, 16)
      const agents = new AgentManager(options)
      const taken = path.join(options.folder, "2026-12-16-a-blinky-board-00000001")
      await mkdir(taken, { recursive: true })
      const both = await Promise.all([agents.chatFolder("chat-00000001", "p1", "A blinky board", day), agents.chatFolder("chat-00000001", "p1", "Something else", day)])
      expect(both).toEqual([`${taken}-2`, `${taken}-2`])
      expect(await agents.chatFolder("chat-00000001", "p1", "Later", new Date(2027, 0, 1))).toBe(`${taken}-2`)
      const other = await agents.chatFolder("chat-00000002", "p1", "", day)
      expect(other).toBe(path.join(options.folder, "2026-12-16-00000002"))
      // Kept for the next time the app opens, and made again if the user moved it away.
      await expect.poll(async () => JSON.parse(await readFile(path.join(options.userData, "agents", "folders.json"), "utf8"))).toEqual({ "chat-00000001": { name: "2026-12-16-a-blinky-board-00000001-2", project: "p1" }, "chat-00000002": { name: "2026-12-16-00000002", project: "p1" } })
      await rm(other, { recursive: true })
      expect(await new AgentManager(options).chatFolder("chat-00000002", "p1", "Again", new Date(2027, 0, 1))).toBe(other)
      await writeFile(path.join(other, "notes.txt"), "mine")
      // Forgotten: the folder and what's in it stay; the chat would get a new one.
      agents.forget("chat-00000002")
      expect(await readFile(path.join(other, "notes.txt"), "utf8")).toBe("mine")
      expect(await agents.chatFolder("chat-00000002", "p1", "Again", day)).toBe(path.join(options.folder, "2026-12-16-again-00000002"))
      await agents.saved()
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  test("goes to the Trash with its chat when the user says so, and simply goes when nothing is in it", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "cb-chats-"))
    try {
      const trashed: string[] = []
      const options = { userData: path.join(dir, "data"), folder: path.join(dir, ".cherryblossom", "chats"), trash: async (file: string) => void trashed.push(file), appVersion: "0", stdioScript: "", electron: "" }
      const day = new Date(2026, 11, 16)
      const agents = new AgentManager(options)
      const [made, empty, kept, gone] = await Promise.all(["chat-0000000a", "chat-0000000b", "chat-0000000c", "chat-0000000d"].map((chat) => agents.chatFolder(chat, "p1", "", day)))
      await writeFile(path.join(made, "notes.txt"), "made")
      await writeFile(path.join(made, ".DS_Store"), "")
      await writeFile(path.join(empty, ".DS_Store"), "")
      await writeFile(path.join(kept, "notes.txt"), "mine")
      await rm(gone, { recursive: true })
      // What is in it, Finder's own file aside; nothing for a chat with no folder, or whose folder was moved away.
      expect(await agents.folderOf("chat-0000000a")).toEqual({ path: made, items: 1 })
      expect(await agents.folderOf("chat-0000000b")).toEqual({ path: empty, items: 0 })
      expect(await agents.folderOf("chat-0000000d")).toBeNull()
      expect(await agents.folderOf("chat-0000000e")).toBeNull()

      agents.forget("chat-0000000a", { folder: true })
      agents.forget("chat-0000000b")
      agents.forget("chat-0000000c", { folder: false })
      agents.forget("chat-0000000d", { folder: true })
      await agents.cleared()
      expect(trashed).toEqual([made])
      expect(existsSync(empty)).toBe(false)
      expect(await readFile(path.join(kept, "notes.txt"), "utf8")).toBe("mine")
      expect(await agents.folderOf("chat-0000000a")).toBeNull()
      await agents.saved()
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  test("goes with its project when the user says so, a chat kept before its project was takes it at its next message", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "cb-chats-"))
    try {
      const trashed: string[] = []
      const options = { userData: path.join(dir, "data"), folder: path.join(dir, ".cherryblossom", "chats"), trash: async (file: string) => void trashed.push(file), appVersion: "0", stdioScript: "", electron: "" }
      const day = new Date(2026, 11, 16)
      // Kept with its name alone, as before chats were kept with their project.
      await mkdir(path.join(options.userData, "agents"), { recursive: true })
      await writeFile(path.join(options.userData, "agents", "folders.json"), JSON.stringify({ "chat-0000000a": "2026-12-15-old-0000000a" }))
      const agents = new AgentManager(options)
      const old = await agents.chatFolder("chat-0000000a", "p1", "", day)
      expect(old).toBe(path.join(options.folder, "2026-12-15-old-0000000a"))
      const [made, empty, other] = await Promise.all([agents.chatFolder("chat-0000000b", "p1", "", day), agents.chatFolder("chat-0000000c", "p1", "", day), agents.chatFolder("chat-0000000d", "p2", "", day)])
      for (const folder of [old, made, other]) await writeFile(path.join(folder, "notes.txt"), "made")
      expect(await agents.projectFolders("p1")).toEqual([
        { path: old, items: 1 },
        { path: made, items: 1 },
      ])
      expect(await agents.projectFolders("p3")).toEqual([])

      agents.forgetProject("p1", { folders: true })
      await agents.cleared()
      expect(trashed).toEqual([old, made])
      expect(existsSync(empty)).toBe(false)
      expect(await agents.projectFolders("p1")).toEqual([])
      expect(await agents.projectFolders("p2")).toEqual([{ path: other, items: 1 }])
      // Kept when the user says not to.
      agents.forgetProject("p2")
      await agents.cleared()
      expect(trashed).toHaveLength(2)
      expect(await readFile(path.join(other, "notes.txt"), "utf8")).toBe("made")
      await agents.saved()
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  test("is never a folder outside the agents' one, whatever was kept for it", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "cb-chats-"))
    try {
      const options = { userData: path.join(dir, "data"), folder: path.join(dir, ".cherryblossom", "chats"), trash: async () => {}, appVersion: "0", stdioScript: "", electron: "" }
      await mkdir(path.join(options.userData, "agents"), { recursive: true })
      await writeFile(path.join(options.userData, "agents", "folders.json"), JSON.stringify({ a: "../away", b: "/etc", c: "..", d: 3, e: { name: "../away", project: "p1" }, f: { project: "p1" } }))
      const agents = new AgentManager(options)
      for (const chat of ["a", "b", "c", "d", "e", "f"]) expect(path.dirname(await agents.chatFolder(chat, "p1", "x", new Date(2026, 11, 16)))).toBe(options.folder)
      await agents.saved()
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})

describe("finding an agent's command", () => {
  test("on Windows, takes npm's codex.cmd over the shell script beside it", async () => {
    const bin = await mkdtemp(path.join(os.tmpdir(), "cb-path-"))
    const platform = Object.getOwnPropertyDescriptor(process, "platform")!
    try {
      await writeFile(path.join(bin, "codex"), "#!/bin/sh\n")
      await writeFile(path.join(bin, "codex.cmd"), "@echo off\n")
      Object.defineProperty(process, "platform", { value: "win32" })
      expect(findCommand("codex", { PATH: bin, PATHEXT: ".COM;.EXE;.CMD;" })).toBe(path.join(bin, "codex.cmd"))
      expect(findCommand("gemini", { PATH: bin, PATHEXT: ".EXE;.CMD" })).toBeNull()
    } finally {
      Object.defineProperty(process, "platform", platform)
      await rm(bin, { recursive: true, force: true })
    }
  })
})

// ---------- Stand-ins for the agents' commands ----------

let dir: string

/** A command of `name` in the test folder: a Node script that logs its arguments and requests to `<name>.log`. */
async function standIn(name: string, body: string): Promise<string> {
  const file = path.join(dir, name)
  const log = JSON.stringify(path.join(dir, `${name}.log`))
  await writeFile(
    file,
    `#!/usr/bin/env node
const fs = require("node:fs")
const log = (value) => fs.appendFileSync(${log}, JSON.stringify(value) + "\\n")
const out = (value) => process.stdout.write(JSON.stringify(value) + "\\n")
log({ argv: process.argv.slice(2) })
let buffer = ""
const handlers = []
process.stdin.setEncoding("utf8")
process.stdin.on("data", (chunk) => {
  buffer += chunk
  let at
  while ((at = buffer.indexOf("\\n")) >= 0) {
    const line = buffer.slice(0, at)
    buffer = buffer.slice(at + 1)
    if (line.trim()) { const message = JSON.parse(line); log(message); for (const h of handlers) h(message) }
  }
})
const on = (h) => handlers.push(h)
${body}
`,
  )
  await chmod(file, 0o755)
  return file
}

async function logOf(name: string): Promise<any[]> {
  return (await readFile(path.join(dir, `${name}.log`), "utf8"))
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line))
}

/** How the user answers the agent's questions in a test: no to everything, unless it says otherwise. */
type Answering = (ask: AgentAsk, signal: AbortSignal) => AgentAnswer | Promise<AgentAnswer>

async function run(driver: AgentDriver, command: string, session: string | null, extra: Partial<AgentRequest> = {}, answer: Answering = () => "deny") {
  const events: AgentEvent[] = []
  const asks: AgentAsk[] = []
  const sessions: (string | null)[] = []
  const models: AgentModel[][] = []
  const controller = new AbortController()
  const agentRun: AgentRun = {
    request: { ...request, agent: driver.id, ...extra },
    command,
    env: process.env,
    cwd: dir,
    files: dir,
    mcpUrl: "http://127.0.0.1:1/s/secret",
    mcpStdio: { command: "/app/electron", args: ["/app/agent-mcp-stdio.cjs"], env: { ELECTRON_RUN_AS_NODE: "1", CB_AGENT_MCP_URL: "http://127.0.0.1:1/s/secret" } },
    session,
    setSession: (id) => sessions.push(id),
    setModels: (list) => models.push(list),
    signal: controller.signal,
    emit: (event) => events.push(event),
    ask: async (ask, signal) => {
      asks.push(ask)
      return answer(ask, signal)
    },
    appVersion: "0.0.0-test",
  }
  await driver.run(agentRun)
  const text = events.flatMap((e) => (e.type === "text" ? [e.delta] : [])).join("")
  return { events, sessions, models, asks, text, others: events.filter((e) => e.type !== "text") }
}

beforeAll(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), "cb-agents-"))
})
afterAll(() => rm(dir, { recursive: true, force: true }))

describe.skipIf(process.platform === "win32")("Claude Code", () => {
  const body = `
const argv = process.argv.slice(2)
const flag = (name) => (argv.indexOf(name) >= 0 ? argv[argv.indexOf(name) + 1] : null)
on(() => {
  const session = flag("--resume") ?? flag("--session-id")
  if (flag("--resume") === "lost") {
    out({ type: "result", subtype: "error_during_execution", is_error: true, errors: ["No conversation found with session ID: lost"] })
    return process.exit(1)
  }
  out({ type: "system", subtype: "init", session_id: session, mcp_servers: [{ name: "cherry-blossom", status: "connected" }] })
  out({ type: "stream_event", parent_tool_use_id: null, event: { type: "message_start", message: { id: "m1" } } })
  out({ type: "stream_event", parent_tool_use_id: null, event: { type: "content_block_delta", delta: { type: "text_delta", text: "Looking" } } })
  out({ type: "stream_event", parent_tool_use_id: null, event: { type: "content_block_stop" } })
  out({ type: "assistant", parent_tool_use_id: null, message: { id: "m1", content: [{ type: "text", text: "Looking" }, { type: "tool_use", id: "c1", name: "mcp__cherry-blossom__get_design", input: {} }] } })
  out({ type: "assistant", parent_tool_use_id: null, message: { id: "m2", content: [{ type: "tool_use", id: "w1", name: "WebSearch", input: { query: "NE555 pinout" } }] } })
  out({ type: "assistant", parent_tool_use_id: "w1", message: { id: "sub", content: [{ type: "text", text: "a sub-agent's words" }] } })
  out({ type: "user", parent_tool_use_id: null, message: { content: [{ type: "tool_result", tool_use_id: "c1" }, { type: "tool_result", tool_use_id: "w1" }] } })
  out({ type: "assistant", parent_tool_use_id: null, message: { id: "m3", content: [{ type: "text", text: "Three parts." }] } })
  out({ type: "result", subtype: "success", is_error: false, result: "Three parts.", session_id: session })
})
process.stdin.on("end", () => process.exit(0))
`

  test("streams the answer with the user's own setup, shows its own tools and none of Sakura's, and keeps the chat's session", async () => {
    const claude = await standIn("claude", body)
    const { text, others, sessions } = await run(claudeCode, claude, null, { model: "sonnet", effort: "xhigh", fast: true })
    expect(text).toBe("Looking\n\nThree parts.")
    expect(others).toEqual([
      { type: "tool_start", id: "w1", name: "WebSearch", label: 'Searching the web for "NE555 pinout"' },
      { type: "tool_end", id: "w1", summary: 'Searched the web for "NE555 pinout"', isError: false },
    ])
    const [first, message] = await logOf("claude")
    const args: string[] = first.argv
    const session = args[args.indexOf("--session-id") + 1]
    expect(sessions).toEqual([session])
    expect(args).toEqual(expect.arrayContaining(["--permission-prompt-tool", "stdio", "--model", "sonnet", "--effort", "xhigh"]))
    // The user's own setup: their MCP servers, tools, hooks and permission settings stand.
    for (const lockedDown of ["--strict-mcp-config", "--tools", "--permission-mode"]) expect(args).not.toContain(lockedDown)
    // Fast mode is the picker's, whatever the user's own settings say.
    expect(JSON.parse(args[args.indexOf("--settings") + 1])).toEqual({ fastMode: true })
    expect(args[args.indexOf("--allowedTools") + 1]).toBe("mcp__cherry-blossom__*,WebSearch,WebFetch")
    expect(args[args.indexOf("--disallowedTools") + 1]).toBe("AskUserQuestion")
    const mcp = JSON.parse(await readFile(args[args.indexOf("--mcp-config") + 1], "utf8"))
    expect(mcp).toEqual({ mcpServers: { "cherry-blossom": { type: "http", url: "http://127.0.0.1:1/s/secret" } } })
    expect(await readFile(args[args.indexOf("--append-system-prompt-file") + 1], "utf8")).toBe("You work in Cherry Blossom.")
    expect(message).toEqual({ type: "user", message: { role: "user", content: [{ type: "text", text: "Count the parts." }] }, parent_tool_use_id: null })
  })

  test("carries a session on, and starts again when Claude Code no longer has it", async () => {
    const claude = await standIn("claude-resume", body)
    const resumed = await run(claudeCode, claude, "s-1")
    expect(resumed.text).toBe("Looking\n\nThree parts.")
    const resumedArgs: string[] = (await logOf("claude-resume"))[0].argv
    expect(resumedArgs).toEqual(expect.arrayContaining(["--resume", "s-1"]))
    // Nothing picked: Claude Code's own model, effort and fast mode.
    expect(resumedArgs).not.toContain("--effort")
    expect(resumedArgs).not.toContain("--model")
    expect(resumedArgs).not.toContain("--settings")

    const lost = await standIn("claude-lost", body)
    const again = await run(claudeCode, lost, "lost")
    expect(again.others.filter((e) => e.type === "error")).toEqual([])
    expect(again.text).toBe("Looking\n\nThree parts.")
    expect(again.sessions[0]).toBeNull()
    const argvs = (await logOf("claude-lost")).filter((l) => l.argv).map((l) => l.argv as string[])
    expect(argvs[1]).toContain("--session-id")
  })

  test("works as freely as the user picked: its own default, or nothing asked", async () => {
    const argvOf = async (name: string, access?: AgentAccess) => {
      await run(claudeCode, await standIn(name, body), null, access ? { access } : {})
      return (await logOf(name))[0].argv as string[]
    }
    const after = (args: string[], name: string) => (args.includes(name) ? args[args.indexOf(name) + 1] : null)
    const settings = (args: string[]) => JSON.parse(after(args, "--settings") ?? "null")
    const ask = await argvOf("claude-access-ask", "ask")
    expect(after(ask, "--permission-mode")).toBeNull()
    expect(settings(ask)).toBeNull()
    const full = await argvOf("claude-access-full", "full")
    expect(after(full, "--permission-mode")).toBe("bypassPermissions")
    expect(settings(full)).toBeNull()
    // What it would still ask comes to the app on every one.
    for (const args of [ask, full]) expect(after(args, "--permission-prompt-tool")).toBe("stdio")
  })

  test("asks the user what its own settings would ask in a terminal, and answers Claude Code", async () => {
    const claude = await standIn(
      "claude-asks",
      `
const ask = (id, tool_name, input, extra = {}) => out({ type: "control_request", request_id: id, request: { subtype: "can_use_tool", tool_name, input, tool_use_id: "u-" + id, ...extra } })
const answered = new Set()
on((m) => {
  if (m.type === "user") {
    out({ type: "system", subtype: "init", session_id: "s", mcp_servers: [{ name: "cherry-blossom", status: "connected" }, { name: "github", status: "connected" }] })
    ask("r1", "Bash", { command: "ls -la", description: "List files" }, { permission_suggestions: [{ type: "addRules", rules: [{ toolName: "Bash", ruleContent: "ls:*" }], behavior: "allow", destination: "localSettings" }] })
    ask("r2", "mcp__cherry-blossom__get_design", {})
    ask("r3", "mcp__github__create_issue", { title: "Bug" })
    ask("r4", "Write", { file_path: "/tmp/notes.md", content: "x" })
    out({ type: "control_request", request_id: "r5", request: { subtype: "elicitation", mcp_server_name: "github", message: "Sign in" } })
  }
  if (m.type !== "control_response") return
  answered.add(m.response.request_id)
  if (["r1", "r2", "r3", "r5"].every((id) => answered.has(id))) {
    out({ type: "control_cancel_request", request_id: "r4" })
    out({ type: "result", subtype: "success", is_error: false, result: "Done.", session_id: "s" })
  }
})
process.stdin.on("end", () => process.exit(0))
`,
    )
    const withdrawn: boolean[] = []
    const { asks, others } = await run(claudeCode, claude, null, {}, (ask, signal) => {
      if (ask.title === "Run a command: List files") return "always"
      if (ask.title === "Write notes.md") return new Promise((resolve) => signal.addEventListener("abort", () => (withdrawn.push(true), resolve("allow"))))
      return "deny"
    })
    expect(others).toEqual([])
    // Sakura's tools run without asking; the rest is asked as Claude Code would.
    expect(asks).toEqual([
      { title: "Run a command: List files", detail: "ls -la", always: true },
      { title: "Use github: create_issue", detail: JSON.stringify({ title: "Bug" }, null, 2) },
      { title: "Write notes.md", detail: "/tmp/notes.md" },
    ])
    expect(withdrawn).toEqual([true])
    const responses = Object.fromEntries((await logOf("claude-asks")).filter((l) => l.type === "control_response").map((l) => [l.response.request_id, l.response.response]))
    expect(responses.r1).toEqual({
      behavior: "allow",
      updatedInput: { command: "ls -la", description: "List files" },
      updatedPermissions: [{ type: "addRules", rules: [{ toolName: "Bash", ruleContent: "ls:*" }], behavior: "allow", destination: "localSettings" }],
      toolUseID: "u-r1",
    })
    expect(responses.r2).toEqual({ behavior: "allow", updatedInput: {}, toolUseID: "u-r2" })
    expect(responses.r3).toEqual({ behavior: "deny", message: "The user didn't allow this.", toolUseID: "u-r3" })
    // An MCP server's form has nowhere to show; a question Claude Code withdrew is not answered.
    expect(responses.r5).toEqual({ action: "decline" })
    expect(responses.r4).toBeUndefined()
  })

  test("describes its own tools for the user", () => {
    expect(claudeAsk("Edit", { file_path: "/Users/me/notes/todo.md" })).toEqual({ title: "Edit todo.md", detail: "/Users/me/notes/todo.md" })
    expect(claudeAsk("Skill", { skill: "datasheet-reader" })).toEqual({ title: "Use the datasheet-reader skill" })
    expect(claudeAsk("Bash", { command: "rm -rf build" })).toEqual({ title: "Run a command", detail: "rm -rf build" })
    expect(claudeAsk("SomethingNew", {}, { title: "Claude wants to do something new", description: "It explains" })).toEqual({ title: "Claude wants to do something new", detail: "It explains" })
    // Its sandbox asks before a command goes online.
    expect(claudeAsk("SandboxNetworkAccess", { host: "example.com" }).title).toBe("Connect to example.com")
  })

  test("lists the models Claude Code has for the account, with their efforts and fast mode, and the plan", async () => {
    const claude = await standIn(
      "claude-detect",
      `
const argv = process.argv.slice(2)
if (argv[0] === "--version") { process.stdout.write("2.1.336 (Claude Code)\\n"); process.exit(0) }
if (argv[0] === "auth") { process.stdout.write(JSON.stringify({ loggedIn: true }) + "\\n"); process.exit(0) }
const levels = ["low", "medium", "high", "xhigh", "max"]
on((m) => {
  if (m.type !== "control_request" || m.request.subtype !== "initialize") return
  out({ type: "control_response", response: { subtype: "success", request_id: m.request_id, response: {
    account: { subscriptionType: "Claude Max" },
    models: [
      { value: "default", displayName: "Default (recommended)", description: "Opus 5.5 · Best for everyday, complex tasks", supportsEffort: true, supportedEffortLevels: levels, supportsFastMode: true },
      { value: "sonnet", displayName: "Sonnet 5.5", description: "Most efficient for simpler tasks", supportsEffort: true, supportedEffortLevels: levels },
      { value: "claude-haiku-4-5-20251001", displayName: "Haiku 4.5", description: "Fastest for quick answers" },
    ],
  } } })
})
`,
    )
    const info = await claudeCode.detect(claude, process.env, dir)
    expect(info).toMatchObject({ status: "ready", detail: "Version 2.1.336 · Claude Max", customModels: expect.any(String) })
    expect(info.models.map((m) => [m.id, m.name, !!m.legacy, m.efforts?.map((e) => e.id).join(","), !!m.fast])).toEqual([
      ["default", "Default", false, "low,medium,high,xhigh,max", true],
      ["sonnet", "Sonnet 5.5", false, "low,medium,high,xhigh,max", false],
      ["claude-haiku-4-5-20251001", "Haiku 4.5", true, undefined, false],
    ])
    expect(info.models[0].efforts?.find((e) => e.id === "xhigh")?.name).toBe("Extra high")
    // Asked as the Agent SDK asks, with nothing of the user's coding setup and no session kept.
    const asked = (await logOf("claude-detect")).find((l) => l.argv && l.argv.includes("--input-format"))?.argv as string[]
    expect(asked).toEqual(expect.arrayContaining(["--strict-mcp-config", "--no-session-persistence", "--tools", ""]))
  })

  test("falls back to its aliases when Claude Code doesn't list its models", () => {
    expect(listedModels(undefined)).toEqual([])
    expect(listedModels([{ value: "opus" }, { value: "opus" }, { displayName: "no value" }] as never)).toEqual([{ id: "opus", name: "opus" }])
  })

  test("says why a request failed", async () => {
    const claude = await standIn("claude-fails", `on(() => { process.stderr.write("Invalid API key"); process.exit(2) })`)
    const { others } = await run(claudeCode, claude, null)
    expect(others).toEqual([{ type: "error", message: "Claude Code stopped (exit 2): Invalid API key" }])
  })
})

describe.skipIf(process.platform === "win32")("Codex", () => {
  test("runs a turn on a thread with the user's own setup and Sakura's tools, and keeps the thread", async () => {
    const bin = await standIn(
      "codex",
      `
const reply = (id, result) => out({ id, result })
const note = (method, params) => out({ method, params: { threadId: "th-1", turnId: "tu-1", ...params } })
on((m) => {
  if (m.method === "initialize") reply(m.id, { userAgent: "test" })
  else if (m.method === "config/read") reply(m.id, { config: { mcp_servers: { "my-github": {} } } })
  else if (m.method === "thread/resume") out({ id: m.id, error: { code: -32600, message: "no rollout found" } })
  else if (m.method === "thread/start") reply(m.id, { thread: { id: "th-1" } })
  else if (m.method === "turn/start") {
    reply(m.id, { turn: { id: "tu-1", status: "inProgress" } })
    note("item/started", { item: { type: "agentMessage", id: "a1", text: "" } })
    note("item/agentMessage/delta", { itemId: "a1", delta: "Reading " })
    note("item/agentMessage/delta", { itemId: "a1", delta: "the design." })
    note("item/started", { item: { type: "mcpToolCall", id: "t1", server: "cherry-blossom", tool: "get_design", status: "inProgress" } })
    note("item/completed", { item: { type: "mcpToolCall", id: "t1", server: "cherry-blossom", tool: "get_design", status: "completed" } })
    note("item/started", { item: { type: "webSearch", id: "w1", query: "NE555" } })
    note("item/completed", { item: { type: "webSearch", id: "w1", query: "NE555" } })
    note("item/started", { item: { type: "agentMessage", id: "a2", text: "" } })
    note("item/agentMessage/delta", { itemId: "a2", delta: "Three parts." })
    note("turn/completed", { turn: { id: "tu-1", status: "completed", error: null } })
  }
})
`,
    )
    const { text, others, sessions } = await run(codex, bin, "gone", { model: "gpt-6-luna", effort: "xhigh", fast: false, content: [{ type: "text", text: "Count." }, { type: "image", mediaType: "image/png", base64: "AAAA" }] })
    expect(text).toBe("Reading the design.\n\nThree parts.")
    expect(others).toEqual([
      { type: "tool_start", id: "w1", name: "webSearch", label: 'Searching the web for "NE555"' },
      { type: "tool_end", id: "w1", summary: 'Searched the web for "NE555"', isError: false },
    ])
    expect(sessions).toEqual([null, "th-1"])
    const log = await logOf("codex")
    expect(log[0].argv).toEqual(["app-server"])
    const start = log.find((l) => l.method === "thread/start").params
    expect(start).toMatchObject({ developerInstructions: "You work in Cherry Blossom.", model: "gpt-6-luna" })
    expect(start.config["mcp_servers.cherry-blossom"]).toMatchObject({ url: "http://127.0.0.1:1/s/secret", default_tools_approval_mode: "approve" })
    // Asking first: Codex's Read Only preset, set on every thread so one carried on doesn't keep a freer one.
    expect(start).toMatchObject({ sandbox: "read-only", approvalPolicy: "on-request" })
    // The user's own features and MCP servers stand.
    expect(Object.keys(start.config).sort()).toEqual(["mcp_servers.cherry-blossom", "web_search"])
    const turn = log.find((l) => l.method === "turn/start").params
    // The effort picked, and the standard speed for this turn: fast mode was turned off.
    expect(turn).toMatchObject({ model: "gpt-6-luna", effort: "xhigh", serviceTierForTurn: "default" })
    expect(turn.input).toEqual([
      { type: "text", text: "Count.", text_elements: [] },
      { type: "image", url: "data:image/png;base64,AAAA" },
    ])
  })

  test("asks the user for Codex's approvals, and stops asking when Codex no longer waits", async () => {
    const bin = await standIn(
      "codex-approvals",
      `
const ask = (id, method, params) => out({ id, method, params: { threadId: "th-3", turnId: "tu-3", ...params } })
const answered = new Set()
on((m) => {
  if (m.method === "initialize") out({ id: m.id, result: {} })
  else if (m.method === "thread/start") out({ id: m.id, result: { thread: { id: "th-3" } } })
  else if (m.method === "turn/start") {
    out({ id: m.id, result: { turn: { id: "tu-3" } } })
    ask("a1", "item/commandExecution/requestApproval", { itemId: "i1", command: "/bin/zsh -lc 'make flash'", reason: "Flash the board", availableDecisions: ["accept", "acceptForSession", "decline", "cancel"] })
    ask("a2", "item/fileChange/requestApproval", { itemId: "i2", reason: "Write the BOM" })
    ask("a3", "mcpServer/elicitation/request", { serverName: "cherry-blossom", mode: "form", message: "Allow?", requestedSchema: { type: "object", properties: {} } })
    ask("a4", "mcpServer/elicitation/request", { serverName: "github", mode: "form", message: "Allow github to create_issue?", requestedSchema: { type: "object", properties: {} } })
    ask("a5", "mcpServer/elicitation/request", { serverName: "github", mode: "form", message: "Your token", requestedSchema: { type: "object", properties: { token: { type: "string" } }, required: ["token"] } })
    ask("a6", "item/commandExecution/requestApproval", { itemId: "i6", command: "sleep 100", availableDecisions: ["accept", "decline"] })
  } else if (m.id && m.result) {
    answered.add(m.id)
    if (["a1", "a2", "a3", "a4", "a5"].every((id) => answered.has(id))) {
      out({ method: "serverRequest/resolved", params: { threadId: "th-3", requestId: "a6" } })
      out({ method: "turn/completed", params: { threadId: "th-3", turn: { id: "tu-3", status: "completed" } } })
    }
  }
})
`,
    )
    const withdrawn: string[] = []
    const { asks, others } = await run(codex, bin, null, {}, (ask, signal) => {
      if (ask.detail === "make flash\n\nFlash the board") return "always"
      if (ask.title === "Use github") return "allow"
      if (ask.detail === "sleep 100") return new Promise((resolve) => signal.addEventListener("abort", () => (withdrawn.push(ask.detail!), resolve("allow"))))
      return "deny"
    })
    expect(others).toEqual([])
    // A command as typed, out of Codex's shell; "Always allow" only where Codex takes it.
    expect(asks.map((a) => [a.title, a.detail, !!a.always])).toEqual([
      ["Run a command", "make flash\n\nFlash the board", true],
      ["Change files", "Write the BOM", true],
      ["Use github", "Allow github to create_issue?", false],
      ["Run a command", "sleep 100", false],
    ])
    expect(withdrawn).toEqual(["sleep 100"])
    const results = Object.fromEntries((await logOf("codex-approvals")).filter((l) => typeof l.id === "string" && "result" in l).map((l) => [l.id, l.result]))
    expect(results.a1).toEqual({ decision: "acceptForSession" })
    expect(results.a2).toEqual({ decision: "decline" })
    expect(results.a3).toEqual({ action: "accept", content: {}, _meta: null })
    expect(results.a4).toEqual({ action: "accept", content: {}, _meta: null })
    // A form with fields to fill has nowhere to show.
    expect(results.a5).toEqual({ action: "decline", content: null, _meta: null })
  })

  test("works as freely as the user picked, as Codex's own presets set it", () => {
    const settings = (access?: AgentAccess) => threadSettings({ request: { ...request, ...(access && { access }) }, cwd: "/Users/me/.cherryblossom/chats/2026-12-16-00000001", mcpUrl: "http://127.0.0.1:1/s/x" } as AgentRun)
    expect(settings()).toMatchObject({ cwd: "/Users/me/.cherryblossom/chats/2026-12-16-00000001", sandbox: "read-only", approvalPolicy: "on-request" })
    expect(settings("full")).toMatchObject({ sandbox: "danger-full-access", approvalPolicy: "never" })
  })

  test("shows a command as typed, out of the shell Codex runs it in", () => {
    expect(shownCommand("/bin/zsh -lc 'touch probe.txt'")).toBe("touch probe.txt")
    expect(shownCommand(`bash -c 'echo '\\''hi'\\'''`)).toBe("echo 'hi'")
    expect(shownCommand("make flash")).toBe("make flash")
    expect(shownCommand("")).toBeUndefined()
  })

  test("answers the older API's approvals and requests for more access", async () => {
    const yes = async () => "allow" as const
    const no = async () => "deny" as const
    expect(await codexAnswer("execCommandApproval", { command: ["make", "flash"] }, yes)).toEqual({ decision: "approved" })
    expect(await codexAnswer("applyPatchApproval", { fileChanges: { "a.txt": {} } }, no)).toEqual({ decision: "denied" })
    const permissions = { network: { enabled: true } }
    expect(await codexAnswer("item/permissions/requestApproval", { permissions }, async () => "always")).toEqual({ permissions, scope: "session" })
    expect(await codexAnswer("item/permissions/requestApproval", { permissions }, no)).toEqual({ permissions: {}, scope: "turn" })
    await expect(codexAnswer("item/tool/call", {}, yes)).rejects.toThrow("doesn't answer")
  })

  test("lists a model with its efforts, its default one and its fast tier", () => {
    const model = codexModel({
      id: "gpt-6-luna",
      displayName: "GPT-6-Luna",
      description: "Fast and affordable model for easier tasks.",
      defaultReasoningEffort: "medium",
      supportedReasoningEfforts: [
        { reasoningEffort: "low", description: "Fast responses" },
        { reasoningEffort: "medium", description: "Balanced" },
        { reasoningEffort: "turbo", description: "A level the app doesn't know" },
      ],
      serviceTiers: [{ id: "fast", name: "Fast", description: "1.5x faster, uses 2x your plan's limits." }],
    })
    expect(model).toMatchObject({ id: "gpt-6-luna", name: "GPT-6-Luna", defaultEffort: "medium", fast: "1.5x faster, uses 2x your plan's limits." })
    expect(model.efforts).toEqual([
      { id: "low", name: "Low", description: expect.any(String) },
      { id: "medium", name: "Medium", description: expect.any(String) },
      { id: "turbo", name: "Turbo", description: "A level the app doesn't know" },
    ])
    expect(codexModel({ id: "gpt-5.6-luna", description: "Legacy fast model for simpler tasks." })).toEqual({ id: "gpt-5.6-luna", name: "gpt-5.6-luna", description: "Legacy fast model for simpler tasks.", legacy: true })
  })

  test("says why a turn failed", async () => {
    const bin = await standIn(
      "codex-fails",
      `
on((m) => {
  if (m.method === "initialize") out({ id: m.id, result: {} })
  else if (m.method === "config/read") out({ id: m.id, result: { config: {} } })
  else if (m.method === "thread/start") out({ id: m.id, result: { thread: { id: "th-2" } } })
  else if (m.method === "turn/start") {
    out({ id: m.id, result: { turn: { id: "tu-2" } } })
    out({ method: "error", params: { threadId: "th-2", turnId: "tu-2", willRetry: false, error: { message: "You've hit your usage limit." } } })
    out({ method: "turn/completed", params: { threadId: "th-2", turn: { id: "tu-2", status: "failed", error: { message: "You've hit your usage limit." } } } })
  }
})
`,
    )
    const { others } = await run(codex, bin, null)
    expect(others).toEqual([{ type: "error", message: "Codex: You've hit your usage limit." }])
  })
})

describe.skipIf(process.platform === "win32")("an Agent Client Protocol agent", () => {
  const opencode = acpAgents.find((a) => a.id === "opencode")!

  test("gets the instructions in its first message and the tools on stdio, and asks the user before its own tools but the web, whatever they name", async () => {
    const bin = await standIn(
      "opencode",
      `
let next = 100
const ask = (method, params) => out({ jsonrpc: "2.0", id: ++next, method, params })
const update = (u) => out({ jsonrpc: "2.0", method: "session/update", params: { sessionId: "s-1", update: u } })
let prompt = null
on((m) => {
  if (m.method === "initialize") out({ jsonrpc: "2.0", id: m.id, result: { protocolVersion: 1, agentCapabilities: { loadSession: true, promptCapabilities: { image: false }, mcpCapabilities: { http: false } } } })
  else if (m.method === "session/new") out({ jsonrpc: "2.0", id: m.id, result: { sessionId: "s-1" } })
  else if (m.method === "session/prompt") {
    prompt = m.id
    update({ sessionUpdate: "agent_message_chunk", messageId: "m1", content: { type: "text", text: "Checking." } })
    update({ sessionUpdate: "tool_call", toolCallId: "c1", title: "cherry-blossom_get_design", kind: "other", status: "pending" })
    update({ sessionUpdate: "tool_call_update", toolCallId: "c1", status: "completed" })
    update({ sessionUpdate: "tool_call", toolCallId: "b1", title: "rm -r cherry-blossom", kind: "execute", status: "pending" })
    ask("session/request_permission", { sessionId: "s-1", toolCall: { toolCallId: "b1", title: "rm -r cherry-blossom", kind: "execute", rawInput: { command: "rm -r cherry-blossom" } }, options: [{ optionId: "yes", kind: "allow_once" }, { optionId: "always", kind: "allow_always" }, { optionId: "no", kind: "reject_once" }] })
  } else if (m.id === 101) {
    update({ sessionUpdate: "tool_call_update", toolCallId: "b1", status: "failed" })
    update({ sessionUpdate: "tool_call", toolCallId: "f1", title: "webfetch", kind: "fetch", status: "pending" })
    ask("session/request_permission", { sessionId: "s-1", toolCall: { toolCallId: "f1", title: "webfetch", kind: "fetch" }, options: [{ optionId: "yes", kind: "allow_once" }, { optionId: "no", kind: "reject_once" }] })
  } else if (m.id === 102) {
    update({ sessionUpdate: "tool_call_update", toolCallId: "f1", status: "completed" })
    update({ sessionUpdate: "agent_message_chunk", messageId: "m2", content: { type: "text", text: "Three parts." } })
    out({ jsonrpc: "2.0", id: prompt, result: { stopReason: "end_turn" } })
  }
})
`,
    )
    const { text, others, sessions, asks } = await run(opencode, bin, null, { content: [{ type: "text", text: "Count." }, { type: "image", mediaType: "image/png", base64: "AAAA" }] })
    expect(text).toBe("Checking.\n\nThree parts.")
    // Its shell command is asked (and refused here); the web isn't asked.
    expect(asks).toEqual([{ title: "rm -r cherry-blossom", always: true }])
    expect(others).toEqual([
      { type: "tool_start", id: "b1", name: "execute", label: "Using rm -r cherry-blossom" },
      { type: "tool_end", id: "b1", summary: "Used rm -r cherry-blossom: failed", isError: true },
      { type: "tool_start", id: "f1", name: "fetch", label: "Using webfetch" },
      { type: "tool_end", id: "f1", summary: "Used webfetch", isError: false },
    ])
    expect(sessions).toEqual(["s-1"])
    const log = await logOf("opencode")
    expect(log[0].argv).toEqual(["acp"])
    expect(log.find((l) => l.method === "initialize").params.clientCapabilities).toEqual({ fs: { readTextFile: false, writeTextFile: false }, terminal: false })
    expect(log.find((l) => l.method === "session/new").params.mcpServers).toEqual([
      { name: "cherry-blossom", command: "/app/electron", args: ["/app/agent-mcp-stdio.cjs"], env: [{ name: "ELECTRON_RUN_AS_NODE", value: "1" }, { name: "CB_AGENT_MCP_URL", value: "http://127.0.0.1:1/s/secret" }] },
    ])
    const prompt = log.find((l) => l.method === "session/prompt").params.prompt
    expect(prompt[0].text).toMatch(/^\[Cherry Blossom's instructions for this chat.*\n\nYou work in Cherry Blossom\./s)
    expect(prompt.slice(1)).toEqual([
      { type: "text", text: "Count." },
      { type: "text", text: "[1 picture left out: OpenCode doesn't take pictures.]" },
    ])
    expect(log.find((l) => l.id === 101).result).toEqual({ outcome: { outcome: "selected", optionId: "no" } })
    expect(log.find((l) => l.id === 102).result).toEqual({ outcome: { outcome: "selected", optionId: "yes" } })
  })

  test("asks to reach a folder OpenCode names, with the file it wants for the detail", () => {
    const options = [{ optionId: "yes", kind: "allow_once" }, { optionId: "always", kind: "allow_always" }, { optionId: "no", kind: "reject_once" }]
    expect(acpAsk({ toolCallId: "o1", title: "/Users/me", kind: "other", locations: [{ path: "/Users/me/outside.txt" }] }, options)).toEqual({ title: "Access /Users/me", detail: "/Users/me/outside.txt", always: true })
    expect(acpAsk({ toolCallId: "e1", title: "write", kind: "edit", locations: [{ path: "/etc/hosts" }, { path: "/etc/hosts" }] }, options.slice(0, 1))).toEqual({ title: "write", detail: "/etc/hosts" })
  })

  test("learns the session's models and efforts, and sets the ones picked", async () => {
    const bin = await standIn(
      "opencode-models",
      `
const models = { id: "model", name: "Model", category: "model", type: "select", currentValue: "opencode/big-pickle", options: [
  { value: "opencode/big-pickle", name: "OpenCode/Big Pickle" },
  { value: "openrouter/aion-labs/aion-3.5", name: "OpenRouter/Aion 3.5", description: "A model" },
] }
const thought = { id: "effort", name: "Thinking", category: "thought_level", type: "select", currentValue: "medium", options: [{ value: "low", name: "Low" }, { value: "medium", name: "Medium" }, { value: "high", name: "High" }] }
on((m) => {
  if (m.method === "initialize") out({ jsonrpc: "2.0", id: m.id, result: { protocolVersion: 1, agentCapabilities: { loadSession: true, mcpCapabilities: { http: true } } } })
  else if (m.method === "session/new") out({ jsonrpc: "2.0", id: m.id, result: { sessionId: "s-2", configOptions: [models, thought] } })
  else if (m.method === "session/set_config_option") {
    if (m.params.value === "nope/nothing") return out({ jsonrpc: "2.0", id: m.id, error: { code: -32602, message: "Unknown model" } })
    out({ jsonrpc: "2.0", id: m.id, result: { configOptions: [{ ...models, currentValue: m.params.configId === "model" ? m.params.value : models.currentValue }, thought] } })
  } else if (m.method === "session/prompt") out({ jsonrpc: "2.0", id: m.id, result: { stopReason: "end_turn" } })
})
`,
    )
    const { models, others } = await run(opencode, bin, null, { model: "openrouter/aion-labs/aion-3.5", effort: "high" })
    expect(others).toEqual([])
    expect(models).toHaveLength(1)
    expect(models[0].map((m) => [m.id, m.name, m.group])).toEqual([
      ["default", "Default", undefined],
      ["opencode/big-pickle", "Big Pickle", "OpenCode"],
      ["openrouter/aion-labs/aion-3.5", "Aion 3.5", "OpenRouter"],
    ])
    expect(models[0][0].description).toBe("OpenCode/Big Pickle, as set in OpenCode")
    expect(models[0][1]).toMatchObject({ defaultEffort: "medium", efforts: [{ id: "low" }, { id: "medium" }, { id: "high" }] })
    const sets = (await logOf("opencode-models")).filter((l) => l.method === "session/set_config_option").map((l) => l.params)
    expect(sets).toEqual([
      { sessionId: "s-2", configId: "model", value: "openrouter/aion-labs/aion-3.5" },
      { sessionId: "s-2", configId: "effort", value: "high" },
    ])

    // A model it refuses is said, and nothing is sent to the model it would run instead.
    const refused = await run(opencode, bin, null, { model: "nope/nothing" })
    expect(refused.others).toEqual([{ type: "error", message: "OpenCode: it didn't take the model nope/nothing: Unknown model" }])
    expect((await logOf("opencode-models")).filter((l) => l.method === "session/prompt")).toHaveLength(1)
  })

  test("reads the older unstable model list, and OpenCode's own list of models", () => {
    expect(sessionModels({ models: { availableModels: [{ modelId: "gemini-pro", name: "Gemini Pro" }], currentModelId: "gemini-pro" } }, "Gemini CLI")).toEqual([
      { id: "default", name: "Default", description: "Gemini Pro, as set in Gemini CLI" },
      { id: "gemini-pro", name: "Gemini Pro" },
    ])
    expect(sessionModels({}, "Goose")).toEqual([])
    const out = `opencode/big-pickle
{
  "id": "big-pickle",
  "providerID": "opencode",
  "name": "Big Pickle",
  "status": "active"
}
github-copilot/old-model
{
  "name": "Old Model",
  "status": "deprecated"
}
openrouter/broken
{ not json
`
    expect(openCodeModels(out)).toEqual([
      { id: "default", name: "Default", description: "As set in OpenCode" },
      { id: "opencode/big-pickle", name: "Big Pickle", group: "OpenCode" },
      { id: "github-copilot/old-model", name: "Old Model", group: "GitHub Copilot", legacy: true },
      { id: "openrouter/broken", name: "broken", group: "OpenRouter" },
    ])
  })

  test("carries a session on without showing its history again", async () => {
    const bin = await standIn(
      "opencode-load",
      `
const update = (u) => out({ jsonrpc: "2.0", method: "session/update", params: { sessionId: "s-9", update: u } })
on((m) => {
  if (m.method === "initialize") out({ jsonrpc: "2.0", id: m.id, result: { protocolVersion: 1, agentCapabilities: { loadSession: true, mcpCapabilities: { http: true } } } })
  else if (m.method === "session/load") {
    update({ sessionUpdate: "agent_message_chunk", content: { type: "text", text: "an old answer" } })
    out({ jsonrpc: "2.0", id: m.id, result: {} })
  } else if (m.method === "session/prompt") {
    update({ sessionUpdate: "agent_message_chunk", content: { type: "text", text: "New answer." } })
    out({ jsonrpc: "2.0", id: m.id, result: { stopReason: "max_turn_requests" } })
  }
})
`,
    )
    const { text, others, sessions } = await run(opencode, bin, "s-9")
    expect(text).toBe("New answer.")
    expect(others).toEqual([{ type: "error", message: "OpenCode stopped after its maximum number of steps. Send a message to carry on." }])
    expect(sessions).toEqual([])
    const log = await logOf("opencode-load")
    expect(log.find((l) => l.method === "session/load").params.mcpServers).toEqual([{ type: "http", name: "cherry-blossom", url: "http://127.0.0.1:1/s/secret", headers: [] }])
    // A session carried on already has the instructions.
    expect(log.find((l) => l.method === "session/prompt").params.prompt).toEqual([{ type: "text", text: "Count the parts." }])
  })
})

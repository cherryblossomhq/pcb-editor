import type { AgentInfo } from "../../../src/ai/agents"
import { BRIDGE_SERVER } from "./bridge"
import { RpcError, rpcPeer, within } from "./jsonRpc"
import { ask, endCommand, startCommand } from "./process"
import { firstLine, lastLines, missing, type AgentDriver, type AgentRun } from "./types"

// Every other agent, through the Agent Client Protocol (agentclientprotocol.com), the open protocol
// Zed made for editors to run agents: JSON-RPC over the agent's stdio. One process a request,
// carrying the chat's session on with `session/load` where the agent can. The agent is given
// Sakura's tools as an MCP server, and the app grants no files and no terminal: what the agent's
// own tools would do to the computer it asks first, and is refused, but for the web.

interface AcpAgent {
  id: string
  name: string
  command: string
  args: string[]
  installUrl: string
  installCommand?: string
}

const PROTOCOL = 1
const START_MS = 30_000

/** A tool call of Sakura's, by the title the agent gives it (`cherry-blossom_get_design`, `mcp__cherry-blossom__look`). */
const OURS = /cherry[-_ ]?blossom/i
/** The agent's own tools the app lets run: the web, and thinking. */
const ALLOWED_KINDS = new Set(["fetch", "search", "think"])

type Option = { optionId: string; kind: string }
type ToolCall = { toolCallId: string; title?: string; kind?: string; status?: string }

const isOurs = (call: ToolCall | undefined) => !!call && OURS.test(call.title ?? "")

/** Why the agent stopped short, for the user; null for an answer or a stop. */
function stopMessage(name: string, reason: string): string | null {
  if (reason === "max_tokens") return `${name} ran out of room for its answer. Send a message to carry on.`
  if (reason === "max_turn_requests") return `${name} stopped after its maximum number of steps. Send a message to carry on.`
  if (reason === "refusal") return `${name} declined to answer.`
  return null
}

function errorMessage(agent: AcpAgent, error: unknown): string {
  const message = (error as Error)?.message ?? String(error)
  if (error instanceof RpcError && (error.code === -32000 || /auth/i.test(message))) return `${agent.name} isn't signed in. Open a terminal, run \`${agent.command}\` and sign in, then try again.`
  return `${agent.name}: ${message}`
}

function acpDriver(agent: AcpAgent): AgentDriver {
  return {
    id: agent.id,
    name: agent.name,
    command: agent.command,
    installUrl: agent.installUrl,
    installCommand: agent.installCommand,
    optional: true,

    async detect(command, env, cwd): Promise<AgentInfo> {
      if (!command) return missing(this)
      const version = await ask(command, ["--version"], env, cwd)
      if (!version || version.code !== 0) return { id: agent.id, name: agent.name, status: "error", detail: `\`${command} --version\` failed. Reinstall ${agent.name}.`, models: [] }
      return { id: agent.id, name: agent.name, status: "ready", detail: `Version ${firstLine(version.out || version.err)}`, models: [] }
    },

    async run(run: AgentRun) {
      const { signal } = run
      if (signal.aborted) return
      const child = startCommand(run.command, agent.args, { cwd: run.cwd, env: run.env })
      let stderr = ""
      child.stderr.on("data", (chunk: string) => (stderr = (stderr + chunk).slice(-4000)))
      const peer = rpcPeer(child, { jsonrpc: true })
      let sessionId: string | null = null
      /** Updates while a session loads are its history again: not shown. */
      let loading = false
      let over = false
      let reported = false
      const shown = new Map<string, string>()
      let lastMessage: string | undefined
      let wrote = false
      let paragraph = false

      const report = (message: string) => {
        if (reported || signal.aborted) return
        reported = true
        run.emit({ type: "error", message })
      }
      const exited = new Promise<never>((_, reject) => {
        child.on("error", (error) => reject(error))
        child.on("close", (code) => reject(new Error(lastLines(stderr) || `${agent.name} stopped (exit ${code}).`)))
      })
      exited.catch((error: Error) => {
        if (!over) report(`${agent.name} stopped: ${error.message}`)
      })

      peer.onRequest((method, params: { toolCall?: ToolCall; options?: Option[] }) => {
        if (method === "session/request_permission") {
          if (signal.aborted) return { outcome: { outcome: "cancelled" } }
          const call = params.toolCall
          const allow = isOurs(call) || ALLOWED_KINDS.has(call?.kind ?? "")
          const options = params.options ?? []
          const pick = allow ? (options.find((o) => o.kind === "allow_once") ?? options.find((o) => o.kind === "allow_always")) : (options.find((o) => o.kind === "reject_once") ?? options.find((o) => o.kind === "reject_always"))
          return pick ? { outcome: { outcome: "selected", optionId: pick.optionId } } : { outcome: { outcome: "cancelled" } }
        }
        throw new RpcError(`Cherry Blossom doesn't offer ${method}.`, -32601)
      })

      peer.onNotification((method, params: { sessionId?: string; update?: any }) => {
        if (method !== "session/update" || loading || (sessionId && params.sessionId !== sessionId)) return
        const update = params.update
        switch (update?.sessionUpdate) {
          case "agent_message_chunk": {
            const text = update.content?.type === "text" ? (update.content.text as string) : ""
            if (!text) break
            if (wrote && (paragraph || (update.messageId && lastMessage && update.messageId !== lastMessage))) run.emit({ type: "text", delta: "\n\n" })
            lastMessage = update.messageId ?? lastMessage
            paragraph = false
            wrote = true
            run.emit({ type: "text", delta: text })
            break
          }
          case "tool_call": {
            paragraph = true
            const call = update as ToolCall
            if (isOurs(call) || shown.has(call.toolCallId)) break
            const title = call.title || "a tool"
            shown.set(call.toolCallId, `Used ${title}`)
            run.emit({ type: "tool_start", id: call.toolCallId, name: call.kind ?? "other", label: `Using ${title}` })
            break
          }
          case "tool_call_update": {
            const call = update as ToolCall
            const done = shown.get(call.toolCallId)
            if (!done || (call.status !== "completed" && call.status !== "failed")) break
            shown.delete(call.toolCallId)
            run.emit({ type: "tool_end", id: call.toolCallId, summary: call.status === "failed" ? `${done}: failed` : done, isError: call.status === "failed" })
            break
          }
        }
      })

      const stop = () => {
        if (sessionId) peer.notify("session/cancel", { sessionId })
        setTimeout(() => endCommand(child), 3_000).unref()
      }
      signal.addEventListener("abort", stop, { once: true })

      try {
        type Init = { protocolVersion?: number; agentCapabilities?: { loadSession?: boolean; promptCapabilities?: { image?: boolean }; mcpCapabilities?: { http?: boolean } } }
        const init = await within(
          Promise.race([peer.request<Init>("initialize", { protocolVersion: PROTOCOL, clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false }, clientInfo: { name: "cherry-blossom", title: "Cherry Blossom", version: run.appVersion } }), exited]),
          START_MS,
          `Starting ${agent.name}`,
        )
        const caps = init.agentCapabilities ?? {}
        const mcpServers = caps.mcpCapabilities?.http
          ? [{ type: "http", name: BRIDGE_SERVER, url: run.mcpUrl, headers: [] }]
          : [{ name: BRIDGE_SERVER, command: run.mcpStdio.command, args: run.mcpStdio.args, env: Object.entries(run.mcpStdio.env).map(([name, value]) => ({ name, value })) }]
        let fresh = false
        if (run.session && caps.loadSession) {
          loading = true
          try {
            await within(peer.request("session/load", { sessionId: run.session, cwd: run.cwd, mcpServers }), START_MS, "Opening the chat's session")
            sessionId = run.session
          } catch {
            run.setSession(null)
          } finally {
            loading = false
          }
        }
        if (!sessionId) {
          const created: { sessionId: string } = await within(peer.request("session/new", { cwd: run.cwd, mcpServers }), START_MS, "Starting a session")
          sessionId = created.sessionId
          run.setSession(caps.loadSession ? sessionId : null)
          fresh = true
        }
        if (signal.aborted) return
        // The protocol has no system prompt: a session's first message carries the instructions.
        const prompt: unknown[] = fresh ? [{ type: "text", text: `[Cherry Blossom's instructions for this chat, not the user's words]\n\n${run.request.instructions}\n\n[The user's message follows.]` }] : []
        let droppedImages = 0
        for (const c of run.request.content) {
          if (c.type === "text") prompt.push({ type: "text", text: c.text })
          else if (caps.promptCapabilities?.image) prompt.push({ type: "image", mimeType: c.mediaType, data: c.base64 })
          else droppedImages++
        }
        if (droppedImages) prompt.push({ type: "text", text: `[${droppedImages} picture${droppedImages === 1 ? "" : "s"} left out: ${agent.name} doesn't take pictures.]` })
        const result = await Promise.race([peer.request<{ stopReason: string }>("session/prompt", { sessionId, prompt }), exited])
        const stopped = stopMessage(agent.name, result.stopReason)
        if (stopped) report(stopped)
      } catch (error) {
        if (!signal.aborted && !over) report(errorMessage(agent, error))
      } finally {
        over = true
        signal.removeEventListener("abort", stop)
        for (const [id, done] of shown) run.emit({ type: "tool_end", id, summary: `${done}: stopped`, isError: true })
        endCommand(child, 1_000)
      }
    },
  }
}

export const acpAgents: AgentDriver[] = [
  acpDriver({ id: "gemini", name: "Gemini CLI", command: "gemini", args: ["--experimental-acp"], installUrl: "https://github.com/google-gemini/gemini-cli", installCommand: "npm install -g @google/gemini-cli" }),
  acpDriver({ id: "opencode", name: "OpenCode", command: "opencode", args: ["acp"], installUrl: "https://opencode.ai", installCommand: "curl -fsSL https://opencode.ai/install | bash" }),
  acpDriver({ id: "qwen", name: "Qwen Code", command: "qwen", args: ["--experimental-acp"], installUrl: "https://github.com/QwenLM/qwen-code", installCommand: "npm install -g @qwen-code/qwen-code" }),
  acpDriver({ id: "goose", name: "Goose", command: "goose", args: ["acp"], installUrl: "https://block.github.io/goose/" }),
]

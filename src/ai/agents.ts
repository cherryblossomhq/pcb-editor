import { create } from "zustand"
import type { JsonSchema } from "./toolKit"

// Coding agents of the user's own (Claude Code, Codex, Gemini CLI, OpenCode...) as the mind behind
// Sakura's panel. A host that can run them on the user's computer (the desktop app) hands them to
// the editor (`AppProps.agents`), and a request in the panel goes to the one the user picked, on the
// user's own subscription: the agent thinks, and Sakura's tools, run here in the editor as hers
// are, are its hands (`agentRun.ts`). Without a host that has them (the website, the harness) the
// panel is Sakura on managed AI, as it always was.

/** An agent on the user's computer, as the host found it. */
export interface AgentInfo {
  /** The host's id for it: "claude-code", "codex". */
  id: string
  /** As its maker names it: "Claude Code". */
  name: string
  /** `ready`: installed and signed in. `missing`: not installed. `signed_out`: installed and not signed in. `error`: found, and broken. */
  status: "ready" | "missing" | "signed_out" | "error"
  /** Its version when ready; else what to do about it, as a sentence ("Run `claude` in a terminal and sign in."). */
  detail?: string
  /** Where to get it, for one that is missing. */
  installUrl?: string
  /** A command that installs it, to copy. */
  installCommand?: string
  /** Models to pick from, the agent's own default first. Empty: the agent's default, with nothing to pick. */
  models: { id: string; name: string }[]
}

/** One of Sakura's tools as an agent is given it. */
export interface AgentToolSpec {
  name: string
  description: string
  inputSchema: JsonSchema & { type: "object" }
}

export type AgentContent = { type: "text"; text: string } | { type: "image"; mediaType: "image/png" | "image/jpeg"; base64: string }

/** What a tool call answers the agent: text, and the pictures `look` drew. */
export interface AgentToolResult {
  content: AgentContent[]
  isError: boolean
}

/** One request to an agent: the user's message, in the chat it belongs to. */
export interface AgentRequest {
  agent: string
  /** One of the agent's `models`; its default when absent. */
  model?: string
  /** The chat (`store/chats.ts`): the agent's own session for it carries on, so it remembers what was said. */
  chat: string
  /** The user's message, and what they attached. */
  content: AgentContent[]
  /** Who the agent is here and how it works, added to the agent's own instructions. */
  instructions: string
  /** Sakura's tools, the only ones that reach the project. */
  tools: AgentToolSpec[]
}

/** What an agent says while it works, besides the calls to Sakura's tools (`AgentHandlers.callTool`). */
export type AgentEvent =
  | { type: "text"; delta: string }
  /** A tool of the agent's own (a web search): shown in the transcript, never run here. */
  | { type: "tool_start"; id: string; name: string; label: string }
  | { type: "tool_end"; id: string; summary: string; isError: boolean }
  | { type: "error"; message: string }

export interface AgentHandlers {
  signal: AbortSignal
  onEvent(event: AgentEvent): void
  /** A call to one of Sakura's tools, run in the editor on the open project. */
  callTool(name: string, input: unknown, signal: AbortSignal): Promise<AgentToolResult>
}

export interface AgentSource {
  /** The agents on this computer, now and whenever that changes. */
  watch(listener: (agents: AgentInfo[]) => void): () => void
  /** Look for them again: after the user installs one or signs in. */
  refresh(): void
  /** Run one request until the agent is done, fails or is stopped (`signal`). Failures come as `error` events. */
  run(request: AgentRequest, handlers: AgentHandlers): Promise<void>
  /** A chat was deleted: its sessions with every agent can go. */
  forget?(chat: string): void
}

/** The choice that is Sakura on Cherry Blossom's managed AI, beside the user's agents (`Settings.agent`). */
export const SAKURA_AGENT = "sakura"

let source: AgentSource | null = null
let unwatch: (() => void) | null = null

interface AgentsState {
  /** The agents the host found; null while it looks, and with no host. */
  agents: AgentInfo[] | null
}

export const useAgents = create<AgentsState>(() => ({ agents: null }))

/** The host's agents, or none: the panel is then Sakura on managed AI alone. */
export function connectAgents(next: AgentSource | null | undefined) {
  if ((next ?? null) === source) return
  unwatch?.()
  unwatch = null
  source = next ?? null
  if (useAgents.getState().agents !== null) useAgents.setState({ agents: null })
  // Connected while `App` renders: a list the host hands over at once lands after that render.
  const mine = source
  if (mine) unwatch = mine.watch((agents) => queueMicrotask(() => source === mine && useAgents.setState({ agents })))
}

export const agentSource = () => source

/**
 * The agent the panel sends to: the one the user picked, else the first ready one; null for Sakura
 * on managed AI (picked, or no host with agents). An agent picked and no longer ready is still the
 * one, so the panel can say what it needs.
 */
export function chosenAgent(picked: string | null, agents: AgentInfo[] | null): AgentInfo | null {
  if (!source || !agents?.length || picked === SAKURA_AGENT) return null
  return agents.find((a) => a.id === picked) ?? agents.find((a) => a.status === "ready") ?? agents[0]
}

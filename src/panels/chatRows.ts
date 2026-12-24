import { toolPhase } from "../ai/tools"
import { formatDuration } from "../lib/duration"
import type { Entry } from "../store/copilotStore"

/**
 * One row of the chat: an entry as it is, or the finished steps of a turn folded into one line. `took` and `stopped`
 * are the turn's own (`Entry`'s, on the user's message), on its first folded line.
 */
export type ChatRow = { kind: "entry"; entry: Entry } | { kind: "steps"; entries: Entry[]; took?: number; stopped?: boolean }

const isStep = (e: Entry) => e.kind === "tool" || e.kind === "assistant"

/**
 * The chat as the panel draws it, as an agent app folds an agent's work: once a turn's tools are done, its tool
 * lines and the messages between them are one line, and the reply after the last tool stays as it is.
 * A run of steps is the tools and messages between a user's message and whatever ends them (the next
 * message, an error, a plan to apply). The run still going (`live`) stays open, as does a lone tool.
 */
export function chatRows(entries: Entry[], live: boolean): ChatRow[] {
  const rows: ChatRow[] = []
  let turn: { took?: number; stopped?: boolean } = {}
  for (let i = 0; i < entries.length; ) {
    const first = entries[i]
    if (!isStep(first)) {
      if (first.kind === "user") turn = { ...(first.took && { took: first.took }), ...(first.stopped && { stopped: true }) }
      rows.push({ kind: "entry", entry: first })
      i++
      continue
    }
    let end = i
    while (end < entries.length && isStep(entries[end])) end++
    const run = entries.slice(i, end)
    const lastTool = run.findLastIndex((e) => e.kind === "tool")
    const steps = run.slice(0, lastTool + 1)
    const ongoing = live && end === entries.length
    const done = !steps.some((e) => e.kind === "tool" && e.status === "running")
    if (steps.length > 1 && done && !ongoing) {
      rows.push({ kind: "steps", entries: steps, ...turn })
      turn = {}
    } else for (const entry of steps) rows.push({ kind: "entry", entry })
    for (const entry of run.slice(lastTool + 1)) rows.push({ kind: "entry", entry })
    i = end
  }
  return rows
}

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`

/** "Worked for 1m 5s · 12 tools, 3 messages": how long the turn took, where it was kept, and what a folded line holds. */
export function stepsSummary(entries: Entry[], took?: number, stopped?: boolean): string {
  const tools = entries.filter((e) => e.kind === "tool").length
  const messages = entries.filter((e) => e.kind === "assistant").length
  const holds = [count(tools, "tool"), messages ? count(messages, "message") : null].filter(Boolean).join(", ")
  return took ? `${stopped ? "You stopped after" : "Worked for"} ${formatDuration(took)} · ${holds}` : holds
}

/** The kind of work a tool does, in a word or two, by its name; "Working" for one stored without it. */
export const toolWork = (name: string | undefined) => (name === "look" ? "Looking" : toolPhase(name ?? ""))

/** The kinds of work the tools did, in the order first done; a tool stored without its name is "Working". */
export function stepPhases(entries: Entry[]): string[] {
  const phases = entries.flatMap((e) => (e.kind === "tool" ? [toolWork(e.name)] : []))
  return [...new Set(phases)]
}

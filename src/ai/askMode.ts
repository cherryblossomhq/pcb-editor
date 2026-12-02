import { TOOL_DEFINITIONS, type FunctionTool } from "./tools"

// Ask: Sakura answers about the design and changes nothing. The composer's mode button sets it
// (`Settings.mode`). It is enforced in code, not left to the prompt: a request in Ask is offered only
// the tools that read, `runCopilot` refuses any other the model calls anyway, and a change a tool
// still made is never committed.

/** The tools that only read: the project, its checks, its pictures, parts, datasheets and the web. None changes the project. */
export const ASK_TOOL_NAMES: ReadonlySet<string> = new Set([
  "get_design",
  "get_wiring",
  "run_checks",
  "look",
  "show_sheet",
  "search_parts",
  "find_part",
  "get_part_data",
  "read_datasheet",
  "web_search",
  "read_web_page",
  "list_versions",
])

/** The tools a request in Ask is offered. */
export const ASK_TOOL_DEFINITIONS: FunctionTool[] = TOOL_DEFINITIONS.filter((t) => ASK_TOOL_NAMES.has(t.function.name))

/** Said to the model with the system prompt, in Ask. */
export const ASK_NOTE =
  "Ask mode: the user has set Sakura to Ask for this message, so you answer and change nothing. You have only the tools that read (the design, the wiring, checks, look, sheets, parts, datasheets, the web), and nothing you call changes the project. Read what you need, then answer the question. When the user asks for a change, say what you would change and how, and that setting the mode button under the message box to Agent lets you make it. Never say you changed something."

/** What a tool call that would change the project answers in Ask. */
export const ASK_REFUSAL = "Sakura is in Ask mode, which only reads: this tool changes the project and was not run. Answer from what you can read, and tell the user to switch to Agent to have the change made."

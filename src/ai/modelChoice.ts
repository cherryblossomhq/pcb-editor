import { describeManagedModel, REASONING_EFFORTS, type ReasoningEffort } from "@cherryblossom/ai-models"
import { AUTO_MODEL, type CopilotMode, type Settings } from "../store/settings"

// Which model a request runs on, and how long it thinks. The user picks one in the composer
// (`panels/ModelPicker.tsx`), or leaves it on Auto, the default, which picks for each request here.
//
// Auto is ours rather than the provider's own auto router: that router picks from any model unless a
// plugin narrows it (the proxy refuses plugins, since they can reach past the plan's allow-list),
// meters by a model known only once it answers, and may switch model between the rounds of one
// request, rewriting the prompt cache each time. Here the choice is made once, before the request,
// from the plan's own models, and keeps to the request: every round of the tool loop runs on it.

export interface ModelChoice {
  model: string
  effort: ReasoningEffort
  /** Auto picked it, rather than the user. */
  auto: boolean
}

/** What Auto weighs about a request. */
export interface AutoRequest {
  mode: CopilotMode
  /** What the user typed. */
  prompt: string
  /** Pictures attached to the message, and other files (a PDF, a text file). */
  pictures: number
  files: number
  /** Parts in the project now. */
  parts: number
  /**
   * What Auto picked for the chat's last request while the provider still caches that chat (`CACHE_COLD_MS`): a
   * lighter request keeps it, since another model or another thinking budget reads the whole chat again at full price.
   */
  warm: ModelChoice | null
}

/** How much a request asks for: a quick question, everyday work, or work that pays for the strongest model thinking longest. */
export type RequestWeight = "light" | "standard" | "heavy"

/** Placing and routing the board, or work across it. */
const BOARD_WORK = /\b(auto-?route|re-?route|route|routing|lay ?out|layout|placement|place (the |all )?(parts|components)|fan-?out|pour|ground plane|stack-?up)\b/
/** Building a circuit or a board, not adding to one. */
const BUILD =
  /\b(design|build|make|create|draw|generate|start)\s+(me\s+)?((a|an|the|my|this|our|new)\s+)?([\w.+/-]+\s+){0,4}(board|circuit|schematic|pcb|power supply|supply|charger|converter|controller|driver|amplifier|shield|hat|breakout|module|project)s?\b/
const WHOLE = /\b(from scratch|whole|entire|complete|every(thing)?|all (the )?(parts|nets|sheets|errors|warnings|checks))\b/
/** Reading the design for what is wrong with it. */
const REVIEW =
  /\b(review|audit|sanity[- ]check|double[- ]check|ready (to|for) (order|fab|production|manufactur\w*)|what('?s| is) wrong|find (the |any )?(problems|issues|mistakes|errors|bugs)|fix (all|every|the errors|the warnings))\b/
/** A list of things to do, one a line. */
const LIST_LINE = /^\s*([-*•]|\d+[.)])\s+\S/

const LONG_PROMPT = 500
const SHORT_QUESTION = 160

/** How much a request asks for, read from what was typed and attached. */
export function requestWeight({ mode, prompt, pictures, files, parts }: Omit<AutoRequest, "warm">): RequestWeight {
  const text = prompt.toLowerCase()
  const listed = prompt.split("\n").filter((line) => LIST_LINE.test(line)).length
  if (mode === "ask") {
    // A review is where the strongest model earns its credits, asked or acted on.
    if (REVIEW.test(text) || prompt.length > LONG_PROMPT * 2 || listed >= 3) return "heavy"
    return prompt.length <= SHORT_QUESTION && !pictures && !files ? "light" : "standard"
  }
  if (BOARD_WORK.test(text) || BUILD.test(text) || REVIEW.test(text) || WHOLE.test(text)) return "heavy"
  // A sketch, a datasheet or a spec to build from; a long request or a list of them.
  if (pictures || files || prompt.length > LONG_PROMPT || listed >= 3) return "heavy"
  // An empty project and an instruction: a circuit from nothing.
  if (parts === 0 && !text.trim().endsWith("?") && text.trim().split(/\s+/).length >= 4) return "heavy"
  return "standard"
}

/**
 * Auto's pick among `models` (the plan's, weakest first): the everyday model (the first) for a question or everyday
 * work, thinking briefly on a quick question; the strongest (the last) thinking longest for building, layout, routing
 * and reviews. With one model only the effort changes.
 */
export function autoChoice(models: readonly string[], request: AutoRequest | null): ModelChoice | null {
  if (!models.length) return null
  const everyday = models[0]
  const strongest = models[models.length - 1]
  const weight = request ? requestWeight(request) : "standard"
  const picked: ModelChoice =
    weight === "heavy"
      ? { model: strongest, effort: "high", auto: true }
      : { model: everyday, effort: weight === "light" ? "low" : "medium", auto: true }
  const warm = request?.warm
  if (warm?.auto && models.includes(warm.model) && outranks(models, warm, picked)) return { ...warm, auto: true }
  return picked
}

/** Whether `a` is at least as strong as `b`: a stronger model, or the same one thinking at least as long. */
function outranks(models: readonly string[], a: ModelChoice, b: ModelChoice): boolean {
  const byModel = models.indexOf(a.model) - models.indexOf(b.model)
  return byModel !== 0 ? byModel > 0 : REASONING_EFFORTS.indexOf(a.effort) >= REASONING_EFFORTS.indexOf(b.effort)
}

/** The effort the user picked for a model, else the model's own default. */
export const effortFor = (settings: Pick<Settings, "efforts">, model: string): ReasoningEffort => settings.efforts[model] ?? describeManagedModel(model).defaultEffort

/**
 * The model and effort a request runs on: the user's pick while the plan has it, else Auto's. `request` is null for a
 * request that isn't typed (Clean up with AI), which Auto runs as everyday work.
 */
export function chooseModel(models: readonly string[], settings: Pick<Settings, "model" | "efforts">, request: AutoRequest | null): ModelChoice | null {
  if (settings.model !== AUTO_MODEL && models.includes(settings.model)) return { model: settings.model, effort: effortFor(settings, settings.model), auto: false }
  return autoChoice(models, request)
}

/**
 * `max_tokens` for an effort. On Claude, the provider makes the thinking budget a share of it (a fifth, a half, four
 * fifths), and what is left is all the room the answer and its tool calls have: 32k at high would leave a batch of
 * connections 6k and cut it off. 48k leaves high nearly 10k, under the proxy's 64k cap.
 */
export function maxTokensFor(effort: ReasoningEffort): number {
  return effort === "high" ? 48_000 : 32_000
}

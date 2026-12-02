import { AUTO_CHOICE, describeManagedModel, type ReasoningEffort } from "@cherryblossom/ai-models"
import { AUTO_MODEL, type Settings } from "../store/settings"

// Which model a request runs on, and how long it thinks. The user picks one in the composer
// (`panels/ModelPicker.tsx`), or leaves it on Auto, the default, which the picker recommends and says picks the model
// and effort, without naming them.
//
// Auto runs `AUTO_CHOICE` (`@cherryblossom/ai-models`): Claude Sonnet 5.5 at medium, what Sakura always ran at. It
// doesn't move up to a frontier model for hard work, since those count 2 to 4 credits a token: that is the user's pick.
// It is ours rather than the provider's own auto router, which picks from any model unless a plugin narrows it (the
// proxy refuses plugins, since they can reach past the plan's allow-list), meters by a model known only once it
// answers, and may switch model between the rounds of one request, writing the prompt cache again each time.

export interface ModelChoice {
  model: string
  effort: ReasoningEffort
  /** Auto picked it, rather than the user. */
  auto: boolean
}

/** Auto's pick among `models` (the plan's): `AUTO_CHOICE`, or on a plan without its model, the plan's first at that model's own effort. */
export function autoChoice(models: readonly string[]): ModelChoice | null {
  if (!models.length) return null
  if (models.includes(AUTO_CHOICE.model)) return { ...AUTO_CHOICE, auto: true }
  return { model: models[0], effort: describeManagedModel(models[0]).defaultEffort, auto: true }
}

/** The effort the user picked for a model, else the model's own default. */
export const effortFor = (settings: Pick<Settings, "efforts">, model: string): ReasoningEffort => settings.efforts[model] ?? describeManagedModel(model).defaultEffort

/** The model and effort a request runs on: the user's pick while the plan has it, else Auto's. */
export function chooseModel(models: readonly string[], settings: Pick<Settings, "model" | "efforts">): ModelChoice | null {
  if (settings.model !== AUTO_MODEL && models.includes(settings.model)) return { model: settings.model, effort: effortFor(settings, settings.model), auto: false }
  return autoChoice(models)
}

/**
 * `max_tokens` for an effort. On Claude, the provider makes the thinking budget a share of it (a fifth, a half, four
 * fifths), and what is left is all the room the answer and its tool calls have: 32k at high would leave a batch of
 * connections 6k and cut it off. 48k leaves high nearly 10k, under the proxy's 64k cap. On GPT the effort is the
 * model's own, and this only caps its reasoning and its answer together.
 */
export function maxTokensFor(effort: ReasoningEffort): number {
  return effort === "high" ? 48_000 : 32_000
}

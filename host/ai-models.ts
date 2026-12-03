/**
 * `@cherryblossom/ai-models`: how the copilot's model picker names a model.
 *
 * The hosted app keeps the roster of models each plan includes, with the
 * name, vendor, tagline, default effort and credit weight of each, and the
 * picker lists what the signed-in plan has, after Auto. This build has no
 * managed AI, so the picker never opens, a model is named by its id, and every
 * model counts one credit a token.
 */

/** The plans, in the order they are bought up. */
export type ModelAccessPlan = "free" | "pro" | "ultra" | "max" | "enterprise";

/** How long a model thinks: the request's `reasoning.effort`. */
export type ReasoningEffort = "low" | "medium" | "high";

/** Least first. */
export const REASONING_EFFORTS: readonly ReasoningEffort[] = ["low", "medium", "high"];

export interface ManagedModel {
  id: string;
  /** The vendor's own name ("Claude Opus 5.5"). */
  label: string;
  /** Where room is short ("Opus 5.5"). */
  shortLabel: string;
  vendor: string;
  tagline: string;
  /** How many credits one metered token on this model counts as. */
  creditWeight: number;
  defaultEffort: ReasoningEffort;
  /** 1 to 4, relative to the rest of the roster; 0 draws no bar. */
  smarts: number;
  speed: number;
}

/** The roster the picker shows locked, under the plan that has each: none here. */
export const MANAGED_MODELS: readonly ManagedModel[] = [];

/**
 * What Auto runs when the plan has that model; otherwise the plan's first at its own effort. The
 * hosted app names one of its roster; this build has none, so a placeholder no plan lists.
 */
export const AUTO_CHOICE: { readonly model: string; readonly effort: ReasoningEffort } = {
  model: "auto/default",
  effort: "medium",
};

/** The first plan that grants the model; with no roster, none does. */
export function firstPlanWith(_id: string): ModelAccessPlan | null {
  return null;
}

export function describeManagedModel(id: string): ManagedModel {
  return {
    id,
    label: id,
    shortLabel: id.slice(id.indexOf("/") + 1),
    vendor: "",
    tagline: "",
    creditWeight: 1,
    defaultEffort: "medium",
    smarts: 0,
    speed: 0,
  };
}

/** "4× credits" for a model that counts more than one credit a token; never, here. */
export function creditWeightLabel(_id: string): string | null {
  return null;
}

/** The model's name, with its weight when it has one. */
export function modelNameWithWeight(id: string): string {
  return describeManagedModel(id).label;
}

/** What a model costs against the one a credit is counted in; null for one that counts 1:1, which is every one here. */
export function creditWeightNote(_id: string): string | null {
  return null;
}

export function effortLabel(effort: ReasoningEffort, short = false): string {
  if (effort === "medium") return short ? "Med" : "Medium";
  return effort === "low" ? "Low" : "High";
}

/** The plans that include the model ("Ultra and Max"); with no roster, none. */
export function plansWithModel(_id: string): string {
  return "";
}

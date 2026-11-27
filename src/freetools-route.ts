// A narrower subpath than `./freetools`, for the free tool pages' routing Worker: just `autoroute`
// and its options/result types, for the same reason `./freetools-import` exists — a Worker entry
// built from the full barrel doesn't evaluate under Turbopack's dev worker bundling.
export { autoroute, type AutorouteOptions, type AutorouteResult } from "./model/autoroute"
export type { Project } from "./model/types"

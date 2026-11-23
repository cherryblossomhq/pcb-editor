import { ForeignReadError, type ConvertedDesign, type ForeignInput } from "../foreign/types"

// EAGLE's (and Fusion Electronics') XML board and schematic, converted to KiCad files for the project import (`model/foreign/types.ts`).

export function convertEagle(input: ForeignInput): ConvertedDesign {
  void input
  throw new ForeignReadError("EAGLE files cannot be imported yet.")
}

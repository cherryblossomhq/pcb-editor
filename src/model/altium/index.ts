import { ForeignReadError, type ConvertedDesign, type ForeignInput } from "../foreign/types"

// Altium Designer's `.PcbDoc`, `.SchDoc` and `.PrjPcb`, converted to KiCad files for the project import (`model/foreign/types.ts`).

export function convertAltium(input: ForeignInput): ConvertedDesign {
  void input
  throw new ForeignReadError("Altium files cannot be imported yet.")
}

import type { PartModelSource } from "../../src/store/partModels"
import type { DesktopModels } from "../shared/api"

/**
 * The 3D models parts come with, for the 3D view, the STEP export and `look`. KiCad's (the built-in
 * parts', and imported KiCad boards') come through the main process, which keeps each once fetched.
 * The supplier's are the browser app's: a part made from supplier data there shows its pads here.
 */
export function desktopPartModels(models: DesktopModels): PartModelSource {
  return {
    async supplier() {
      throw new Error("The supplier's 3D models are only in the browser app.")
    },
    async kicad(id, signal) {
      signal?.throwIfAborted()
      const outcome = await models.kicad(id)
      signal?.throwIfAborted()
      if ("error" in outcome) throw new Error(outcome.error)
      const { bytes } = outcome
      return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
    },
  }
}

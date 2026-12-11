import JSZip from "jszip"
import type { Project } from "../model/types"
import type { PcbwayUpload } from "../store/fabQuotes"
import { ensureTextFont } from "../model/textFont"
import { bomCsv } from "./bom"
import { buildGerberFiles, projectFileName } from "./bundle"
import { quoteBoard } from "./fabQuote"
import { pnpCsv } from "./pnp"

// Sending a board to PCBWay to order: the Gerbers and drill files as a zip, the BOM and the pick-and-place file on their own
// (PCBWay's page fills in its assembly section from them), with the outline's size and the copper layers. The host sends it
// on (`FabQuoteSource.sendToPcbway`), and the page it answers has the board in a cart on PCBWay's site, where the user orders
// on their own account.

/** The board as PCBWay takes it: the same Gerbers, drill files, BOM and pick-and-place file the Export dialog downloads. */
export async function pcbwayUpload(project: Project): Promise<PcbwayUpload> {
  await ensureTextFont(project)
  const { widthMm, heightMm, layers } = quoteBoard(project)
  const gerbers = new JSZip()
  for (const [name, content] of Object.entries(buildGerberFiles(project))) gerbers.file(name, content)
  return {
    zip: await gerbers.generateAsync({ type: "blob", compression: "DEFLATE" }),
    filename: projectFileName(project, "zip"),
    bom: bomCsv(project),
    pnp: pnpCsv(project),
    widthMm,
    heightMm,
    layers,
  }
}

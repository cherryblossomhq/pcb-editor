import JSZip from "jszip"
import { ensureTextFont } from "../model/textFont"
import type { Project } from "../model/types"
import { buildFabricationFiles, slugify } from "./bundle"

// Sending a board to OSH Park to order, the way its docs offer every design tool (docs.oshpark.com/tips+tricks/api, "Ordering via file
// upload request"): the Gerbers and drill files as a zip in the `file` field of a POST to `import.json`, which answers the address of
// an upload page on OSH Park, where the user checks the board, sees OSH Park's price and orders on their own account. Nothing about
// the user is sent, and the request goes from the browser straight to OSH Park (it allows any origin), on the user's click.

export const OSH_PARK_IMPORT_URL = "https://oshpark.com/import.json"

/** Only what OSH Park makes the board from: the Gerbers (with their X2 file functions, which it reads) and the drill files. */
export function oshParkFiles(project: Project): Record<string, string> {
  const files = buildFabricationFiles(project)
  return Object.fromEntries(Object.entries(files).filter(([name]) => !/\.(csv|txt)$/i.test(name)))
}

export async function oshParkZip(project: Project): Promise<Blob> {
  await ensureTextFont(project)
  const zip = new JSZip()
  for (const [name, content] of Object.entries(oshParkFiles(project))) zip.file(name, content)
  return zip.generateAsync({ type: "blob", compression: "DEFLATE" })
}

/** Upload the board's files to OSH Park; resolves to the page to open, where the user orders it. */
export async function sendToOshPark(project: Project, { fetch: doFetch = fetch, signal }: { fetch?: typeof fetch; signal?: AbortSignal } = {}): Promise<string> {
  const blob = await oshParkZip(project)
  const form = new FormData()
  form.set("file", blob, `${slugify(project.name)}-gerbers.zip`)
  let res: Response
  try {
    res = await doFetch(OSH_PARK_IMPORT_URL, { method: "POST", body: form, signal })
  } catch (e) {
    if (signal?.aborted) throw e
    throw new Error("OSH Park couldn't be reached. Check your connection and try again.")
  }
  if (!res.ok) throw new Error(`OSH Park didn't take the files (${res.status}). Try again in a moment.`)
  let body: unknown
  try {
    body = await res.json()
  } catch {
    throw new Error("OSH Park's answer couldn't be read.")
  }
  const url = body && typeof body === "object" ? (body as { url?: unknown }).url : undefined
  if (typeof url !== "string" || !/^https:\/\/oshpark\.com\//.test(url)) throw new Error("OSH Park answered without a page to open.")
  return url
}

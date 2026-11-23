import type { FabQuoteBoard, FabQuoteResult } from "@cherryblossom/api-contract"

/**
 * Where the Export dialog gets the fabs' own prices for the bare boards: the host's, since the fabs' keys are a server's
 * (the website's is `POST /api/v1/quotes`). It answers one result per fab the host can ask, and none when it can ask none.
 * Without one the dialog shows only what the editor works out itself (OSH Park's published prices, `export/fabQuote.ts`).
 */
export interface FabQuoteSource {
  /** Rejects with a sentence to show when the host can't be reached or refuses. */
  quote(board: FabQuoteBoard, quantity: number, signal?: AbortSignal): Promise<FabQuoteResult[]>
}

let source: FabQuoteSource | undefined

export const connectFabQuotes = (next: FabQuoteSource | undefined) => {
  source = next
}

export const fabQuoteSource = () => source

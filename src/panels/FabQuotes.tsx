import type { FabQuote, FabQuoteBoard, FabQuoteResult } from "@cherryblossom/api-contract"
import { ExternalLink, Loader2 } from "lucide-react"
import { useEffect, useMemo, useState } from "react"
import { OSH_PARK_PRICES_URL, oshParkQuote, pricedAs, quoteBoard, type OshParkQuote } from "../export/fabQuote"
import { sendToOshPark } from "../export/oshPark"
import { pcbwayUpload } from "../export/pcbway"
import type { Project } from "../model/types"
import { fabQuoteSource } from "../store/fabQuotes"
import { useProjectStore } from "../store/projectStore"
import { Button } from "../ui/controls"

// The prices of the bare boards, under the fabrication files in the Export dialog, and a way to order each from the fab. PCBWay's
// price is its partner API's, asked by the host (`store/fabQuotes.ts`), and "Order on PCBWay" sends the fabrication files the way
// PCBWay's own KiCad plugin does, through the host, to a cart on PCBWay's site. OSH Park's price is its published price list, worked
// out here, and its documented upload takes the board to a page on OSH Park to order from. Either way the user orders on the fab's
// site, on their own account. JLCPCB's API agreement forbids showing its name or its data in another tool, and it has no way in for
// one, so it has no row here: its files are a section of their own below (`JlcpcbFiles.tsx`), to upload on its site by hand.

const QUANTITIES = [5, 10, 15, 20, 30, 50, 100, 200, 500, 1000]

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" })

const FAB_NAMES: Record<string, string> = { pcbway: "PCBWay" }

type Remote = { state: "idle" } | { state: "loading" } | { state: "done"; results: FabQuoteResult[] } | { state: "failed"; message: string }

export function FabQuotes({ placed, disabled }: { placed: () => Project; disabled: boolean }) {
  const project = useProjectStore((s) => s.project)
  const [quantity, setQuantity] = useState(10)
  const board = useMemo(() => (project ? quoteBoard(project) : null), [project])
  // The board's figures as a key: an edit elsewhere on the board that changes none of them asks nothing again.
  const key = board ? JSON.stringify(board) : ""
  const osh = useMemo<OshParkQuote | null>(() => (board ? oshParkQuote(board, quantity) : null), [board, quantity])
  const [remote, setRemote] = useState<Remote>({ state: "idle" })

  useEffect(() => {
    const source = fabQuoteSource()
    if (!source || !key) return
    const asked = JSON.parse(key)
    const controller = new AbortController()
    setRemote({ state: "loading" })
    // A moment's pause, so stepping through quantities asks for the one stopped at.
    const timer = setTimeout(() => {
      source
        .quote(asked, quantity, controller.signal)
        .then((results) => setRemote({ state: "done", results }))
        .catch((e) => {
          if (!controller.signal.aborted) setRemote({ state: "failed", message: e instanceof Error ? e.message : String(e) })
        })
    }, 300)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [key, quantity])

  if (!board) return null
  const source = fabQuoteSource()
  const toPcbway = source?.sendToPcbway?.bind(source)
  const live = remote.state === "done" ? remote.results : []
  const first = project?.board.fab?.id
  // The fabs the host priced, PCBWay when the host can send it the board, then OSH Park; the one picked in Manufacturer first.
  const ids = [...new Set([...live.map((r) => r.fab), ...(toPcbway ? ["pcbway"] : []), "oshpark"])].sort((a, b) => Number(b === first) - Number(a === first))

  return (
    <section className="mt-5" aria-labelledby="fab-prices">
      <div className="flex items-center justify-between gap-3">
        <h3 id="fab-prices" className="text-[11px] font-[600] uppercase tracking-[0.04em] text-ink-3">
          Prices
        </h3>
        <label className="flex items-center gap-2 text-[12.5px] text-ink-2">
          Boards
          <select className="field h-7 w-[84px]" aria-label="How many boards" value={quantity} disabled={disabled} onChange={(e) => setQuantity(Number(e.target.value))}>
            {QUANTITIES.map((q) => (
              <option key={q} value={q}>
                {q}
              </option>
            ))}
          </select>
        </label>
      </div>
      <ul className="mt-2 divide-y divide-line overflow-hidden rounded-[8px] border border-line">
        {ids.map((id) =>
          id === "oshpark" ? (
            <OshParkRow key={id} quote={osh} placed={placed} disabled={disabled} />
          ) : (
            <LiveRow
              key={id}
              fab={id}
              board={board}
              result={live.find((r) => r.fab === id)}
              send={id === "pcbway" && toPcbway ? async () => toPcbway(await pcbwayUpload(placed())) : undefined}
              disabled={disabled}
            />
          ),
        )}
        {remote.state === "loading" && (
          <li className="flex items-center gap-2 px-3 py-2.5 text-[12.5px] text-ink-2" role="status">
            <Loader2 size={13} className="animate-spin" /> Asking the fabs for today's prices…
          </li>
        )}
        {remote.state === "failed" && <li className="px-3 py-2.5 text-[12.5px] text-ink-2">Live prices couldn't be read: {remote.message}</li>}
      </ul>
      <p className="mt-1.5 text-[11.5px] leading-[1.45] text-ink-3">Bare boards, in US dollars, before any taxes and duties. Each fab confirms its price when you order.</p>
    </section>
  )
}

function Price({ value, quantity }: { value: number; quantity: number }) {
  return (
    <span className="shrink-0 text-right">
      <span className="text-[13.5px] font-[600] tabular-nums text-ink">{usd.format(value)}</span>
      <span className="text-[12px] text-ink-2"> for {quantity}</span>
    </span>
  )
}

/** A fab the host asks: its price from its own API, and its order button when the host can send it the board. */
function LiveRow({
  fab,
  board,
  result,
  send,
  disabled,
}: {
  fab: string
  board: FabQuoteBoard
  result: FabQuoteResult | undefined
  send: (() => Promise<string>) | undefined
  disabled: boolean
}) {
  const name = FAB_NAMES[fab] ?? fab
  const q: FabQuote | null = result?.ok ? result.quote : null
  return (
    <li className="px-3 py-2.5" data-fab={fab}>
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-[13px] font-[600] text-ink">{name}</span>
        {q && <Price value={q.price} quantity={q.quantity} />}
      </div>
      {result && !result.ok && <div className="mt-0.5 text-[12px] leading-[1.45] text-ink-2">{result.message}</div>}
      {q && (
        <div className="mt-0.5 text-[12px] leading-[1.45] text-ink-2">
          {[q.buildDays !== null && `Made in ${q.buildDays} ${q.buildDays === 1 ? "day" : "days"}`, q.shipping && `${q.shipping.method} to ${q.shipping.country} ${usd.format(q.shipping.cost)}${q.shipping.days ? `, ${q.shipping.days}` : ""}`, "live quote from its API"]
            .filter(Boolean)
            .join(" · ")}
        </div>
      )}
      {/* The board's own settings, not the fab's defaults: an ENIG board is priced as ENIG, and the finish moves the price most. */}
      {q && (
        <div className="mt-0.5 text-[11.5px] leading-[1.45] text-ink-3" data-testid="priced-as">
          For {pricedAs(board)}, as the board is set.
        </div>
      )}
      {q && q.adjusted.length > 0 && (
        <ul className="mt-1 space-y-0.5 text-[11.5px] leading-[1.45] text-ink-3">
          {q.adjusted.map((a) => (
            <li key={a}>{a}.</li>
          ))}
        </ul>
      )}
      {send && <OrderButton fab={name} what="files" hint={`Sends the fabrication files to ${name}, whose page fills in the size and layers; you set the rest there and order.`} send={send} disabled={disabled} />}
    </li>
  )
}

type Sending = { state: "idle" } | { state: "sending" } | { state: "sent"; url: string; opened: boolean } | { state: "failed"; message: string }

/** Order on a fab: sends the board, then opens the fab's page with it, in a tab opened on the click so no popup blocker takes it. */
function OrderButton({ fab, what, hint, send, disabled }: { fab: string; what: string; hint: string; send: () => Promise<string>; disabled: boolean }) {
  const [sending, setSending] = useState<Sending>({ state: "idle" })

  async function order() {
    if (sending.state === "sending") return
    // Opened on the click itself, so no popup blocker takes it; it goes to the fab's page once the upload answers.
    const tab = window.open("", "_blank")
    if (tab) {
      tab.opener = null
      tab.document.title = `Sending your board to ${fab}`
      tab.document.body.style.font = "14px system-ui, sans-serif"
      tab.document.body.textContent = `Sending your board to ${fab}…`
    }
    setSending({ state: "sending" })
    try {
      const url = await send()
      if (tab && !tab.closed) tab.location.href = url
      setSending({ state: "sent", url, opened: !!tab && !tab.closed })
    } catch (e) {
      tab?.close()
      setSending({ state: "failed", message: e instanceof Error ? e.message : String(e) })
    }
  }

  return (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      <Button onClick={() => void order()} disabled={disabled || sending.state === "sending"} aria-label={`Order on ${fab}`}>
        {sending.state === "sending" ? <Loader2 size={13} className="animate-spin" /> : <ExternalLink size={13} />}
        {sending.state === "sending" ? `Sending the ${what}…` : `Order on ${fab}`}
      </Button>
      <span className="text-[11.5px] leading-[1.45] text-ink-3" role={sending.state === "failed" ? "alert" : "status"}>
        {sending.state === "idle" && hint}
        {sending.state === "sent" &&
          (sending.opened ? (
            `Opened on ${fab} in a new tab.`
          ) : (
            <a className="underline hover:text-ink" href={sending.url} target="_blank" rel="noreferrer">
              Open your board on {fab}
            </a>
          ))}
        {sending.state === "failed" && <span className="text-danger">{sending.message}</span>}
      </span>
    </div>
  )
}

/** OSH Park: its published price, and its upload, which opens the board on OSH Park to order. */
function OshParkRow({ quote, placed, disabled }: { quote: OshParkQuote | null; placed: () => Project; disabled: boolean }) {
  if (!quote) return null
  const best = quote.ok ? quote.options[0] : null

  return (
    <li className="px-3 py-2.5" data-fab="oshpark">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-[13px] font-[600] text-ink">OSH Park</span>
        {best && <Price value={best.price} quantity={best.quantity} />}
      </div>
      {!quote.ok ? (
        <div className="mt-0.5 text-[12px] leading-[1.45] text-ink-2">{quote.message}</div>
      ) : (
        <>
          <div className="mt-0.5 text-[12px] leading-[1.45] text-ink-2">
            {best!.service}, ships free {best!.ships} · {quote.squareInches} sq in ·{" "}
            <a className="underline hover:text-ink" href={OSH_PARK_PRICES_URL} target="_blank" rel="noreferrer">
              published prices
            </a>
          </div>
          {quote.options.length > 1 && (
            <div className="mt-0.5 text-[11.5px] leading-[1.45] text-ink-3">
              Also{" "}
              {quote.options
                .slice(1)
                .map((o) => `${o.service} ${usd.format(o.price)} for ${o.quantity}, ${o.ships}`)
                .join("; ")}
              .
            </div>
          )}
          {quote.differs.length > 0 && (
            <ul className="mt-1 space-y-0.5 text-[11.5px] leading-[1.45] text-warn" data-testid="oshpark-differs">
              {quote.differs.map((d) => (
                <li key={d}>{d}.</li>
              ))}
            </ul>
          )}
          <OrderButton
            fab="OSH Park"
            what="Gerbers"
            hint="Uploads the Gerbers and drill files to OSH Park, where you check the board and order."
            send={() => sendToOshPark(placed())}
            disabled={disabled}
          />
        </>
      )}
    </li>
  )
}

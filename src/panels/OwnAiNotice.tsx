import { ArrowUpRight, Check, Copy } from "lucide-react"
import { useEffect, useState, type ReactNode } from "react"
import type { AssistantClient } from "../ai/managedAi"
import { ASSISTANTS } from "./assistantLogos"

// What a plan without Sakura is offered beside the upgrade: the user's own assistant, through the
// MCP server every plan has. Its model runs on the user's subscription, so it costs us no credit and
// Free keeps it. One button, the website's "Connect via MCP": it copies the prompt that has a coding
// agent install the plugin itself (the host's), and "How it works" is the page with every client's steps.

/** The coding agents the prompt is for, in the website's order. */
const MARKS: AssistantClient[] = ["claudeCode", "cursor", "codex"]

/** How long the button says "Paste to your agent" before it reads as itself again. */
const COPIED_MS = 3000

export function OwnAiNotice({ page, prompt }: { page: string; prompt?: string }) {
  return (
    <section aria-label="Bring your own AI" className="rounded-[var(--radius-panel)] border border-line p-3">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-ok">Free on every plan</p>
      <h3 className="mt-1 font-medium leading-[1.3] text-ink">Use the Claude or ChatGPT you already pay for</h3>
      <p className="mt-1 text-[12px] text-ink-2">
        Connect it to Cherry Blossom and it designs with Sakura&apos;s tools: real parts from supplier data, wiring,
        layout, routing and checks. Every edit lands live in this tab.
      </p>
      <ConnectViaMcp prompt={prompt} page={page} />
      <p className="mt-2.5 flex items-center gap-1 text-[11.5px] text-ink-3">
        No API key: add the server and sign in.
        <a href={page} target="_blank" rel="noreferrer" className="ml-auto inline-flex shrink-0 items-center gap-0.5 font-medium text-ink-2 hover:text-ink">
          How it works
          <ArrowUpRight size={12} />
        </a>
      </p>
    </section>
  )
}

const PILL =
  "mt-2.5 inline-flex h-8 items-center gap-2 rounded-full border border-line bg-surface pl-1.5 pr-3 text-[12.5px] font-medium text-ink transition-colors hover:border-brand/40 hover:bg-brand-soft/60"

/** The marks of the agents the prompt is for, overlapping, each in a disc. */
function Marks() {
  return (
    <span className="flex shrink-0" aria-hidden>
      {MARKS.map((id) => (
        <span key={id} className="-ml-1.5 grid size-5 place-items-center rounded-full bg-chrome ring-[1.5px] ring-surface first:ml-0 [&_svg]:size-[11px]">
          {ASSISTANTS.find((a) => a.id === id)?.logo}
        </span>
      ))}
    </span>
  )
}

/**
 * Copies the prompt, then says what to do with it for a few seconds. A browser that won't let the page write
 * the clipboard gets the prompt to select by hand, as `/docs/mcp` does.
 */
function ConnectViaMcp({ prompt, page }: { prompt?: string; page: string }) {
  const [copied, setCopied] = useState(false)
  const [refused, setRefused] = useState(false)
  useEffect(() => {
    if (!copied) return
    const t = setTimeout(() => setCopied(false), COPIED_MS)
    return () => clearTimeout(t)
  }, [copied])

  const label = (icon: ReactNode, text: string) => (
    <>
      <Marks />
      <span aria-live="polite">{text}</span>
      {icon}
    </>
  )
  if (!prompt) {
    return (
      <a href={page} target="_blank" rel="noreferrer" className={PILL}>
        {label(<ArrowUpRight size={13} className="shrink-0 text-ink-3" aria-hidden />, "Connect via MCP")}
      </a>
    )
  }
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(prompt)
    } catch {
      setRefused(true)
      return
    }
    setCopied(true)
  }
  return (
    <>
      <button type="button" onClick={copy} title="Copy a prompt that connects your coding agent to Cherry Blossom" data-copied={copied || undefined} className={PILL}>
        {copied
          ? label(<Check size={13} className="shrink-0 text-ok" aria-hidden />, "Paste to your agent")
          : label(<Copy size={13} className="shrink-0 text-ink-3" aria-hidden />, "Connect via MCP")}
      </button>
      {refused && (
        <label className="mt-2 flex flex-col gap-1 text-[11.5px] text-ink-2">
          Your browser didn&apos;t let the page copy it. Copy it from here and paste it to your agent:
          <textarea
            readOnly
            autoFocus
            value={prompt}
            onFocus={(e) => e.currentTarget.select()}
            className="mono scroll-thin h-28 w-full resize-none rounded-[var(--radius-ctl)] border border-line bg-field p-2 text-[11px] leading-snug text-ink"
          />
        </label>
      )}
    </>
  )
}

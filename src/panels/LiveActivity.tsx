import { Brain, type LucideIcon } from "lucide-react"
import { useMemo, type ReactNode } from "react"
import { formatDuration } from "../lib/duration"
import { toolWork } from "./chatRows"
import { phaseIcon } from "./phaseIcons"

// What shows that Sakura is at work, as T3 Code (https://github.com/pingdotgg/t3code, MIT) shows an agent at work: how long
// she has been at it, and a light sweeping across the one line that says what she is doing now. The sweep's styles are
// `.live-sweep` in `index.css`.

/**
 * The line for what is going on now, a light passing over it. The light is the same line drawn again, brighter, behind a
 * moving window; its words are drawn from an attribute, so the page holds them once (find in page, copy, screen readers).
 */
export function LiveLine({ icon: Icon, label }: { icon: LucideIcon; label: string }) {
  const line = (words: ReactNode) => (
    <span className="flex items-start gap-1.5">
      <Icon size={13} aria-hidden className="mt-px shrink-0" />
      <span className="line-clamp-2 min-w-0 break-words">{words}</span>
    </span>
  )
  return (
    <div className="relative w-fit max-w-full overflow-hidden text-[12px] leading-[1.35] text-ink-3">
      {line(label)}
      <span aria-hidden className="live-sweep">
        <span className="live-sweep-counter">
          <span className="live-sweep-aligned text-ink">{line(<span data-label={label} className="before:content-[attr(data-label)]" />)}</span>
        </span>
      </span>
    </div>
  )
}

/**
 * The live line between tools: the kind of work whose input the model is writing (`writing`, a tool's name), else what it
 * is thinking about (`thoughtLine`). Read out once as "Thinking", not at every new thought.
 */
export function ThinkingLine({ thought, writing }: { thought: string | null; writing: string | null }) {
  return (
    <div>
      <span role="status" className="sr-only">
        Thinking
      </span>
      <div aria-hidden>{writing ? <LiveLine icon={phaseIcon(writing)} label={toolWork(writing)} /> : <LiveLine icon={Brain} label={thought ?? "Thinking"} />}</div>
    </div>
  )
}

/** Writes the time since `since` into its element every second, so the chat around it isn't drawn again for a clock. */
const ticking = (since: number) => (el: HTMLSpanElement | null) => {
  if (!el) return
  const write = () => (el.textContent = formatDuration(Date.now() - since))
  write()
  const timer = setInterval(write, 1000)
  return () => clearInterval(timer)
}

/** Over the work of the request that is running, and in view however long it gets: "Working for 1m 5s". */
export function WorkingRow({ since }: { since: number }) {
  // One callback while `since` holds: a new one each render would restart the clock at every word of a reply.
  const clock = useMemo(() => ticking(since), [since])
  return (
    <div className="sticky -top-3 z-10 -mx-3 border-b border-line bg-surface px-3 pb-1.5 pt-2 text-[12px] leading-[1.35] tabular-nums text-ink-2">
      Working for <span ref={clock} />
    </div>
  )
}

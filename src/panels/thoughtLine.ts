// What the live line shows of the model's thinking (`LiveActivity.tsx`), as T3 Code shows an agent's: one line that says
// where it is, never the whole of it.

/** Headings are looked for this far back: one from before it is about work long done. */
const HEADING_REACH = 4_000
/** A line's sentence starts its paragraph, so no more of one is read. */
const PARAGRAPH_REACH = 600
/** Paragraphs looked at, from the last, for one with a sentence to show. */
const PARAGRAPHS = 4

/** A line that is a heading and nothing else: `**Sizing the regulator**` (how GPT titles its summaries) or `## Power`. */
const HEADING = /^[ \t]*(?:\*\*([^*\n]+)\*\*|#{1,6}[ \t]+([^\n]+?))[ \t]*$/gm

/** Markdown read as words: no list marker, emphasis, code ticks or link target, on one line. */
const plain = (text: string) =>
  text
    .replace(/^\s*(?:[-*•]|\d+[.)])\s+/, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\*\*|`/g, "")
    .replace(/\s+/g, " ")
    .trim()

/**
 * The line for the thinking so far: its latest heading, else the first sentence of its latest paragraph to have one, so
 * it changes as the model moves on and holds still while a sentence is being written. Null while there is nothing whole to show.
 */
export function thoughtLine(thought: string): string | null {
  if (!thought) return null
  const heading = [...thought.slice(-HEADING_REACH).matchAll(HEADING)].at(-1)
  if (heading) return plain(heading[1] ?? heading[2]) || null
  let end = thought.length
  for (let i = 0; i < PARAGRAPHS && end > 0; i++) {
    const gap = thought.lastIndexOf("\n\n", end - 1)
    const start = gap < 0 ? 0 : gap + 2
    const paragraph = plain(thought.slice(start, Math.min(end, start + PARAGRAPH_REACH)))
    // A paragraph with another after it is over, so its last sentence needs no space after it. "3.3 V" and "e.g." end nothing.
    const sentence = /^.{12,}?(?<!\b(?:e\.g|i\.e|vs))[.!?:](?=\s)/.exec(i > 0 ? `${paragraph} ` : paragraph)?.[0]
    if (sentence) return sentence.replace(/:$/, "")
    end = gap
  }
  return null
}

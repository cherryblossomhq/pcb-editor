import { describe, expect, it } from "vitest"
import { formatDuration } from "../src/lib/duration"
import { thoughtLine } from "../src/panels/thoughtLine"

// The live line's words for what the model is thinking: one that holds still while a sentence is written, and moves on with it.

describe("the line for a thought", () => {
  it("is nothing until a sentence is whole, then the first of the latest paragraph to have one", () => {
    expect(thoughtLine("")).toBeNull()
    expect(thoughtLine("The regulator needs an input cap")).toBeNull()
    expect(thoughtLine("The regulator needs an input cap. It should")).toBe("The regulator needs an input cap.")
    expect(thoughtLine("The regulator needs an input cap. It should sit close.\n\nNow the LED")).toBe("The regulator needs an input cap.")
    expect(thoughtLine("The regulator needs an input cap.\n\nNow the LED takes 330 ohms. So")).toBe("Now the LED takes 330 ohms.")
  })

  it("reads a paragraph that is over whole, though no space follows its last sentence", () => {
    expect(thoughtLine("I'll route the USB pair first.\n\nThen")).toBe("I'll route the USB pair first.")
  })

  it("isn't cut at a value or an abbreviation", () => {
    expect(thoughtLine("The rail is 3.3 V, e.g. from an AMS1117. Next")).toBe("The rail is 3.3 V, e.g. from an AMS1117.")
  })

  it("shows the latest heading, as GPT titles its summaries", () => {
    expect(thoughtLine("**Sizing the regulator**\n\nIt needs 500 mA, so the SOT-223 is fine. ")).toBe("Sizing the regulator")
    expect(thoughtLine("**Sizing the regulator**\n\nFine.\n\n**Placing the caps**\n\n")).toBe("Placing the caps")
    expect(thoughtLine("## Power tree\nThe input is 5 V. And")).toBe("Power tree")
  })

  it("reads Markdown as words", () => {
    expect(thoughtLine("1. Connect `U1.VCC` to **3V3** as the [datasheet](https://x.y/z) says. Then")).toBe("Connect U1.VCC to 3V3 as the datasheet says.")
  })
})

describe("a duration", () => {
  it("is in seconds, then minutes, then hours", () => {
    expect([0, 999, 12_900, 60_000, 65_000, 3_599_000, 7_440_000].map(formatDuration)).toEqual(["0s", "0s", "12s", "1m 0s", "1m 5s", "59m 59s", "2h 4m"])
  })
})

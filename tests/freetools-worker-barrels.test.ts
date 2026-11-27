import { describe, expect, it } from "vitest"

/**
 * `freetools-import.ts` and `freetools-route.ts` exist because a Worker built from the full
 * `freetools` barrel never evaluates its top-level code under Turbopack's dev worker bundling
 * (reproduced live: a minimal ping-pong Worker round-trips in under a second, the same Worker
 * pointed at the full barrel never fires `onmessage` at all, even after the 120s watchdog). The
 * fix was narrower entry points with none of `pcbSvg`/`kicadFiles`'s store-reaching code. This pins
 * the two narrow barrels to exactly what a Worker needs, so a future edit that widens one back
 * toward the full barrel's surface is a visible test change, not a silent regression a browser-only
 * bug would otherwise hide from every other test in this suite (none of them run in a real Worker).
 */

describe("the worker-facing freetools barrels", () => {
  it("freetools-import exports only the import pipeline", async () => {
    const mod = await import("../src/freetools-import")
    expect(typeof mod.runImport).toBe("function")
    expect(Object.keys(mod).sort()).toEqual(["runImport"])
  })

  it("freetools-route exports only the router", async () => {
    const mod = await import("../src/freetools-route")
    expect(typeof mod.autoroute).toBe("function")
    expect(Object.keys(mod).sort()).toEqual(["autoroute"])
  })
})

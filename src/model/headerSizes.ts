// The sizes of the library's 2.54 mm headers, shared by their parts (`partsConnectors.ts`), lands (`footprintLibrary.ts`)
// and KiCad 3D models (`libraryModelSources.ts`). A module of its own, importing nothing, so none of those three import each other.

/**
 * The 2.54 mm single-row headers and sockets in the library: every count from 2 to 20. A dev board's rows (an ESP32 DevKit's
 * 15 or 19, a Nano's 15, a Pico's 20) are one part each; until December 2026 the library stopped at 10 and an "ESP32 expansion
 * board" came out as four 1x8 sockets standing for two 16-pin rows.
 */
export const HEADER_COUNTS = Array.from({ length: 19 }, (_, i) => i + 2)

/** The 2.54 mm dual-row male headers in the library, by pins per row: the ISP 2x3, the 2x5 and 2x10 (IDC-10 and IDC-20 cables), the Pi's 2x20 and the others common on boards. */
export const DUAL_HEADER_ROWS = [3, 4, 5, 6, 7, 8, 10, 12, 13, 15, 17, 20]

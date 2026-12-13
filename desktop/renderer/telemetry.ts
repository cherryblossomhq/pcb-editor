// The bundle that inlines its extensions and never loads a script from the network: no code but the
// app's own runs on its pages, which can reach `window.desktop`.
import posthog from "posthog-js/full/no-external"
import { connectAnalytics } from "../../src/kicadImport/analytics"
import type { AccountUser, DesktopTelemetry, TelemetryInfo } from "../shared/api"

// The editor window's usage events (`main/telemetry.ts` has what they are and when they are off):
// its pages and clicks, its errors, KiCad and other imports, under this install's id and, once
// the user signs in, their account's, as the website's editor does. Session replay is off, and
// what is typed is never sent.

let started = false
/** Who is signed in, as last told: applied once PostHog starts if it isn't yet. */
let account: AccountUser | null = null

const on = () => started && !posthog.has_opted_out_capturing()

function apply(info: TelemetryInfo) {
  if (!info.enabled || !info.token) {
    if (started) posthog.opt_out_capturing()
    return
  }
  if (started) {
    if (posthog.has_opted_out_capturing()) posthog.opt_in_capturing()
    return
  }
  posthog.init(info.token, {
    api_host: info.host,
    defaults: "2026-01-30",
    // The same id as the main process's events, until someone signs in. Taken only on the first start: after that PostHog keeps its own.
    bootstrap: { distinctID: info.installId },
    persistence: "localStorage",
    person_profiles: "identified_only",
    capture_exceptions: true,
    disable_session_recording: true,
    disable_surveys: true,
  })
  posthog.register({ surface: "desktop", app_version: info.appVersion, install_id: info.installId })
  // A start after the user turned it off and on again.
  if (posthog.has_opted_out_capturing()) posthog.opt_in_capturing()
  started = true
  identify(account)
}

/** Starts sending once the main process says it may, and follows the user's setting. */
export function startTelemetry(telemetry: DesktopTelemetry) {
  void telemetry.info().then(apply, () => undefined)
  telemetry.onChanged(apply)
  connectAnalytics((name, properties) => {
    if (on()) posthog.capture(name, properties)
  })
}

/**
 * Ties the events to the account once signed in, and lets go of it on signing out, as the website
 * does: the next person on this computer doesn't inherit it.
 */
export function identify(user: AccountUser | null) {
  account = user
  if (!started) return
  if (user && posthog.get_distinct_id() !== user.id) posthog.identify(user.id, { email: user.email, ...(user.name && { name: user.name }) })
  else if (!user && posthog._isIdentified()) posthog.reset()
}

/** This window's id in the events, for the server to put a refusal with them. */
export function distinctId(): string | undefined {
  if (!on()) return undefined
  try {
    const id = posthog.get_distinct_id()
    return typeof id === "string" && id ? id : undefined
  } catch {
    return undefined
  }
}

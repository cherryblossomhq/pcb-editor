import { execFile } from "node:child_process"
import path from "node:path"
import type { MenuItemConstructorOptions } from "electron"

// Updates for the installed app, from the GitHub releases the Desktop workflow publishes: each
// release carries the installers and electron-builder's update feeds beside them (`latest.yml`,
// `latest-mac.yml`, `latest-linux.yml`), which electron-updater reads.
//
// - Windows (NSIS) and Linux (AppImage): the new version downloads in the background, installs
//   when the app quits, and a notification offers to restart now.
// - macOS: Squirrel.Mac installs an update only when the new app's signature satisfies the running
//   one's designated requirement, and an ad hoc signature's requirement is its own hash, which no
//   new version meets. So until the app has a Developer ID, a Mac is told a new version is out and
//   given the DMG. A build signed by a team (`codesign` reports a TeamIdentifier) updates in place,
//   from the release's `zip`, with no change here.
//
// Only an installed build looks (`app.isPackaged`), and none does under
// `CHERRYBLOSSOM_DISABLE_UPDATES=1`. Nothing ever restarts on its own: a restart is the user's
// choice, and it quits as the user quitting would, so every page saves what it hasn't yet first.

/** The releases the app updates from (the README links the same files). */
export const RELEASES = "https://github.com/cherryblossomhq/pcb-editor/releases"

const FIRST_CHECK_MS = 10_000
const CHECK_EVERY_MS = 4 * 60 * 60 * 1000
/** A restart waits this long for the app to quit before asking again, then before giving up. */
const RESTART_RETRY_MS = 4_000

/** How this copy of the app updates. */
export type UpdateMode =
  /** Downloads in the background, installs on quit or on a restart. */
  | { kind: "install" }
  /** Says a new version is out and links to its download. */
  | { kind: "download" }
  | { kind: "off"; reason: "development" | "disabled" | "unsupported" }

export interface ModeInputs {
  platform: NodeJS.Platform
  isPackaged: boolean
  env: Record<string, string | undefined>
  /** macOS: signed by a team (a Developer ID), so Squirrel.Mac accepts the next version. */
  macSignedByTeam?: boolean
}

const truthy = (value: string | undefined) => {
  const v = value?.trim().toLowerCase()
  return !!v && v !== "0" && v !== "false"
}

export function updateMode({ platform, isPackaged, env, macSignedByTeam }: ModeInputs): UpdateMode {
  if (!isPackaged) return { kind: "off", reason: "development" }
  if (truthy(env.CHERRYBLOSSOM_DISABLE_UPDATES)) return { kind: "off", reason: "disabled" }
  if (platform === "win32") return { kind: "install" }
  // electron-updater replaces the AppImage it was started from; anything else is the user's to replace.
  if (platform === "linux") return env.APPIMAGE ? { kind: "install" } : { kind: "download" }
  if (platform === "darwin") return macSignedByTeam ? { kind: "install" } : { kind: "download" }
  return { kind: "off", reason: "unsupported" }
}

/** Whether `codesign --display --verbose=2` (its stderr) describes a team's signature rather than an ad hoc one. */
export function signedByTeam(codesignOutput: string): boolean {
  if (/^Signature=adhoc\s*$/m.test(codesignOutput)) return false
  const team = /^TeamIdentifier=(.+)$/m.exec(codesignOutput)?.[1]?.trim()
  return !!team && team !== "not set"
}

/** Where a user who updates by hand gets the new version: the Mac's DMG for its chip, the latest release's page elsewhere. */
export function downloadUrl(platform: NodeJS.Platform, arch: string): string {
  if (platform === "darwin") return `${RELEASES}/latest/download/Cherry-Blossom-mac-${arch === "arm64" ? "arm64" : "x64"}.dmg`
  return `${RELEASES}/latest`
}

/** A failure's code for usage data: electron-updater's, Node's, Squirrel.Mac's (its error domain) or Chromium's, never its message. */
export function errorCode(error: unknown): string {
  const { code, domain } = (error ?? {}) as { code?: unknown; domain?: unknown }
  for (const value of [code, domain]) if (typeof value === "string" && /^[A-Za-z][\w.:-]{0,63}$/.test(value)) return value
  const message = error instanceof Error ? error.message : String(error)
  return /net::ERR_[A-Z_]+/.exec(message)?.[0] ?? "unknown"
}

export interface UpdateCheck {
  /** The newer version found. */
  version: string
  /** The background download, when one was asked for: settles once the update is ready to install. */
  downloaded: Promise<void> | null
}

/** electron-updater, behind what the updater needs of it. */
export interface UpdateEngine {
  /** The newest release's version when it is newer than this one, else null; with `download`, fetched in the background. */
  check(download: boolean): Promise<UpdateCheck | null>
  /** As the app quits after a restart was asked for: install now and open the new version. A plain quit installs by itself. */
  installAndRelaunch(): void
}

export interface MessageBox {
  message: string
  detail?: string
  buttons: string[]
  /** The button Return picks; the first by default. */
  defaultId?: number
  /** The button Escape picks; the last by default. */
  cancelId?: number
}

type Properties = Record<string, string | number | boolean | null>

/** What the updater needs from the app (`electronUpdaterHost`), so the tests can stand in for it. */
export interface UpdaterHost {
  platform: NodeJS.Platform
  version: string
  mode(): Promise<UpdateMode>
  /** Loaded on the first check, so the app starts without it. */
  engine(): Promise<UpdateEngine>
  /** Where to get the new version by hand. */
  downloadUrl: string
  /** A message box: the index of the button picked. */
  ask(box: MessageBox): Promise<number>
  /** A system notification. It may never be seen (notifications turned off), so nothing depends on it. */
  notify(note: { title: string; body: string; onClick(): void }): void
  open(url: string): void
  /** Quit as the user quitting would: each window's page sends what it hasn't saved yet, and keeps its window open until it has. */
  quit(): void
  /** Every window has closed and the app is going (`will-quit`). */
  onWillQuit(listener: () => void): void
  capture(event: string, properties?: Properties): void
}

type Trigger = "launch" | "periodic" | "manual"

type State =
  | { kind: "idle" }
  | { kind: "checking" }
  | { kind: "downloading"; version: string }
  /** Downloaded: installs on quit. */
  | { kind: "ready"; version: string }
  /** Download mode: a newer version is out. */
  | { kind: "available"; version: string }

export interface UpdaterOptions {
  firstCheckMs?: number
  checkEveryMs?: number
  restartRetryMs?: number
}

export class Updater {
  private readonly host: UpdaterHost
  private readonly firstCheckMs: number
  private readonly checkEveryMs: number
  private readonly restartRetryMs: number
  private mode: UpdateMode = { kind: "off", reason: "development" }
  private state: State = { kind: "idle" }
  private engineLoad: Promise<UpdateEngine> | null = null
  /** The engine once loaded: the restart's install has to start before `will-quit` returns. */
  private loaded: UpdateEngine | null = null
  private timer: ReturnType<typeof setTimeout> | null = null
  private readonly listeners = new Set<() => void>()
  /** Versions the user has been told of this session, and failures already counted. */
  private readonly told = new Set<string>()
  private readonly counted = new Set<string>()
  /** The message boxes, one after another, and the ones showing or waiting (by message), so none shows twice. */
  private boxes: Promise<unknown> = Promise.resolve()
  private readonly boxed = new Set<string>()
  private restarting = false
  private quitting = false

  constructor(host: UpdaterHost, options: UpdaterOptions = {}) {
    this.host = host
    this.firstCheckMs = options.firstCheckMs ?? FIRST_CHECK_MS
    this.checkEveryMs = options.checkEveryMs ?? CHECK_EVERY_MS
    this.restartRetryMs = options.restartRetryMs ?? RESTART_RETRY_MS
  }

  /** Decides how this copy updates, then looks shortly after launch and every few hours. */
  async start(): Promise<void> {
    this.mode = await this.host.mode()
    if (this.mode.kind === "off") return
    this.host.onWillQuit(() => {
      this.quitting = true
      if (this.restarting && this.state.kind === "ready") this.loaded?.installAndRelaunch()
    })
    this.schedule(this.firstCheckMs, "launch")
  }

  /** The menu changes with the state: the app rebuilds it. */
  onChanged(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  get current(): Readonly<State> {
    return this.state
  }

  get currentMode(): Readonly<UpdateMode> {
    return this.mode
  }

  /** The item in the app menu (macOS) or Help (Windows, Linux). */
  menuItem(): MenuItemConstructorOptions {
    const s = this.state
    if (s.kind === "checking") return { label: "Checking for Updates…", enabled: false }
    if (s.kind === "downloading") return { label: "Downloading Update…", enabled: false }
    if (s.kind === "ready") return { label: "Restart to Update", click: () => this.restart() }
    if (s.kind === "available") return { label: `Download Cherry Blossom ${s.version}…`, click: () => this.openDownload(s.version) }
    return { label: "Check for Updates…", click: () => void this.check("manual") }
  }

  private schedule(ms: number, trigger: Trigger) {
    if (this.timer) clearTimeout(this.timer)
    this.timer = setTimeout(() => {
      this.timer = null
      void this.check(trigger).then(() => {
        // Once an update waits to install, there is nothing more to look for until the next launch.
        if (this.state.kind !== "ready" && !this.timer) this.schedule(this.checkEveryMs, "periodic")
      })
    }, ms)
  }

  private set(state: State) {
    this.state = state
    for (const listener of this.listeners) listener()
  }

  private engine(): Promise<UpdateEngine> {
    this.engineLoad ??= this.host.engine().then(
      (engine) => (this.loaded = engine),
      (error: unknown) => {
        this.engineLoad = null
        throw error
      },
    )
    return this.engineLoad
  }

  /** Looks for a newer version. By hand, every outcome is told; in the background, only a new version, by notification. */
  async check(trigger: Trigger): Promise<void> {
    const manual = trigger === "manual"
    const s = this.state
    if (s.kind === "ready") return manual ? this.offerRestart(s.version) : undefined
    if (s.kind === "checking" || s.kind === "downloading") {
      if (manual) await this.tell(s.kind === "checking" ? "Checking for updates…" : `Downloading Cherry Blossom ${s.version}…`, "You'll be told when it's ready.")
      return
    }
    if (this.mode.kind === "off") {
      if (manual) await this.tell("Updates are off", OFF_REASONS[this.mode.reason])
      return
    }
    const mode = this.mode.kind
    this.set({ kind: "checking" })
    let found: UpdateCheck | null
    try {
      found = await (await this.engine()).check(mode === "install")
    } catch (error) {
      this.set(s.kind === "available" ? s : { kind: "idle" })
      this.failed("check", trigger, error)
      if (manual) await this.tell("Couldn't check for updates", `The update server couldn't be reached, or the newest release isn't ready yet. Try again later.\n\n(${errorCode(error)})`)
      return
    }
    if (manual) this.host.capture("desktop_update_checked", { outcome: found ? "available" : "up_to_date", to_version: found?.version ?? null })
    if (!found) {
      this.set({ kind: "idle" })
      if (manual) await this.tell("You're up to date", `Cherry Blossom ${this.host.version} is the newest version.`)
      return
    }
    const { version } = found
    if (!this.told.has(`available:${version}`)) {
      this.told.add(`available:${version}`)
      this.host.capture("desktop_update_available", { to_version: version, mode, trigger })
    }
    if (mode === "download" || !found.downloaded) return this.available(version, manual)

    this.set({ kind: "downloading", version })
    if (manual) void this.tell(`Downloading Cherry Blossom ${version}`, "It installs when you quit. You'll be asked whether to restart once it has downloaded.")
    const started = Date.now()
    try {
      await found.downloaded
    } catch (error) {
      this.set({ kind: "idle" })
      this.failed("download", trigger, error)
      // On a Mac, Squirrel.Mac refusing the new version (its signature) won't change by trying again: hand over the DMG instead.
      if (this.host.platform === "darwin") {
        this.mode = { kind: "download" }
        return this.available(version, manual)
      }
      if (manual) await this.tell("Couldn't download the update", `It will be tried again later.\n\n(${errorCode(error)})`)
      return
    }
    this.host.capture("desktop_update_downloaded", { to_version: version, duration_ms: Date.now() - started })
    this.set({ kind: "ready", version })
    // Told by hand, it needn't be told again.
    if (manual) {
      this.told.add(`ready:${version}`)
      return this.offerRestart(version)
    }
    this.notifyOnce(`ready:${version}`, `Cherry Blossom ${version} is ready`, "It installs when you quit, or click to restart now.", () => void this.offerRestart(version))
  }

  private available(version: string, manual: boolean) {
    this.set({ kind: "available", version })
    if (manual) {
      this.told.add(`download:${version}`)
      return this.offerDownload(version)
    }
    this.notifyOnce(`download:${version}`, `Cherry Blossom ${version} is available`, "Click to download it.", () => void this.offerDownload(version))
  }

  private notifyOnce(key: string, title: string, body: string, onClick: () => void) {
    if (this.told.has(key)) return
    this.told.add(key)
    this.host.notify({ title, body, onClick })
  }

  private failed(stage: "check" | "download", trigger: Trigger, error: unknown) {
    const code = errorCode(error)
    // Offline for a day is one failure, not six.
    const key = `${stage}:${code}`
    if (trigger !== "manual" && this.counted.has(key)) return
    this.counted.add(key)
    this.host.capture("desktop_update_failed", { stage, trigger, error_code: code })
  }

  /** A message box once the one showing is answered; null when the same one already shows or waits. */
  private ask(box: MessageBox): Promise<number | null> {
    if (this.boxed.has(box.message)) return Promise.resolve(null)
    this.boxed.add(box.message)
    const shown = this.boxes.then(() => this.host.ask(box)).finally(() => this.boxed.delete(box.message))
    this.boxes = shown.catch(() => null)
    return shown
  }

  private async tell(message: string, detail: string) {
    await this.ask({ message, detail, buttons: ["OK"] })
  }

  private async offerRestart(version: string) {
    const choice = await this.ask({
      message: `Cherry Blossom ${version} is ready to install`,
      detail: "Restart now to finish, or keep working: it installs when you quit.",
      buttons: ["Restart Now", "Later"],
      defaultId: 0,
      cancelId: 1,
    })
    if (choice === 0) this.restart()
  }

  private async offerDownload(version: string) {
    const mac = this.host.platform === "darwin"
    const choice = await this.ask({
      message: `Cherry Blossom ${version} is available`,
      detail: mac
        ? `You have ${this.host.version}. Download the new version, quit Cherry Blossom, and drag the new one to Applications to replace it. Your projects stay where they are.`
        : `You have ${this.host.version}. Download the new version and use it in place of this one. Your projects stay where they are.`,
      buttons: ["Download", "Later"],
      defaultId: 0,
      cancelId: 1,
    })
    if (choice === 0) this.openDownload(version)
  }

  private openDownload(version: string) {
    this.host.capture("desktop_update_download_opened", { to_version: version })
    this.host.open(this.host.downloadUrl)
  }

  /**
   * Quits and opens the new version. The app quits as it does for the user, so a page that still
   * had edits on their way keeps its window (and the app) open until they are saved: then it is
   * asked once more, and if it still can't, the user is told and the update waits for the next quit.
   */
  restart() {
    const s = this.state
    if (s.kind !== "ready" || this.restarting) return
    this.host.capture("desktop_update_restart", { to_version: s.version })
    this.restarting = true
    this.host.quit()
    setTimeout(() => {
      if (this.quitting) return
      this.host.quit()
      setTimeout(() => {
        if (this.quitting) return
        this.restarting = false
        void this.tell("Cherry Blossom didn't restart", "A window is still saving your work. Try again in a moment; the update also installs when you quit.")
      }, this.restartRetryMs)
    }, this.restartRetryMs)
  }
}

const OFF_REASONS: Record<Extract<UpdateMode, { kind: "off" }>["reason"], string> = {
  development: "This copy of Cherry Blossom isn't an installed release, so it doesn't update itself.",
  disabled: "CHERRYBLOSSOM_DISABLE_UPDATES is set, so Cherry Blossom doesn't look for updates.",
  unsupported: "Cherry Blossom doesn't update itself on this system.",
}

// ---------- In the app ----------

type Electron = typeof import("electron")

/** The updater's host in the running app: Electron's dialogs and notifications, and electron-updater. */
export function electronUpdaterHost(
  electron: Pick<Electron, "app" | "autoUpdater" | "BrowserWindow" | "dialog" | "Notification" | "shell">,
  capture: UpdaterHost["capture"],
): UpdaterHost {
  const { app, BrowserWindow, dialog, Notification, shell } = electron
  const platform = process.platform
  const arch = process.arch === "arm64" || app.runningUnderARM64Translation ? "arm64" : "x64"
  // Shown notifications, kept so their click handlers aren't collected.
  const notes = new Set<InstanceType<typeof Notification>>()
  const front = () => {
    const window = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.isVisible())
    if (window?.isMinimized()) window.restore()
    window?.focus()
    return window ?? null
  }
  return {
    platform,
    version: app.getVersion(),
    downloadUrl: downloadUrl(platform, arch),
    async mode() {
      const inputs = { platform, isPackaged: app.isPackaged, env: process.env }
      const mode = updateMode(inputs)
      if (platform !== "darwin" || mode.kind === "off") return mode
      return updateMode({ ...inputs, macSignedByTeam: await macSignedByTeam(path.resolve(path.dirname(process.execPath), "..", "..")) })
    },
    engine: () => loadEngine(electron.autoUpdater),
    async ask(box) {
      const options = { type: "info" as const, noLink: true, ...box, defaultId: box.defaultId ?? 0, cancelId: box.cancelId ?? box.buttons.length - 1 }
      const window = BrowserWindow.getFocusedWindow()
      const { response } = window ? await dialog.showMessageBox(window, options) : await dialog.showMessageBox(options)
      return response
    },
    notify({ title, body, onClick }) {
      if (!Notification.isSupported()) return
      const note = new Notification({ title, body })
      notes.add(note)
      note.on("click", () => {
        notes.delete(note)
        front()
        onClick()
      })
      note.on("close", () => notes.delete(note))
      note.show()
    },
    open: (url) => void shell.openExternal(url),
    quit: () => app.quit(),
    onWillQuit: (listener) => void app.on("will-quit", listener),
    capture,
  }
}

/** Whether the app bundle at `bundle` is signed by a team; false if `codesign` can't say. */
function macSignedByTeam(bundle: string): Promise<boolean> {
  return new Promise((resolve) => {
    execFile("/usr/bin/codesign", ["--display", "--verbose=2", bundle], { timeout: 10_000 }, (error, _stdout, stderr) => resolve(!error && signedByTeam(String(stderr))))
  })
}

async function loadEngine(squirrel: Electron["autoUpdater"]): Promise<UpdateEngine> {
  const { autoUpdater: updater, BaseUpdater } = await import("electron-updater")
  // The release's full installer, never a web installer.
  if ("disableWebInstaller" in updater) updater.disableWebInstaller = true
  updater.autoDownload = false
  // Windows and Linux: installed as the app quits. macOS: handed to Squirrel.Mac once downloaded, which swaps the app as it quits.
  updater.autoInstallOnAppQuit = true
  return {
    async check(download) {
      const result = await updater.checkForUpdates()
      if (!result?.isUpdateAvailable) return null
      const fetched = download ? updater.downloadUpdate() : null
      // Squirrel.Mac has the update only once it has checked the new app's signature: electron-updater
      // reports it downloaded before that, so a Mac waits for Squirrel's own word, or its error.
      const downloaded =
        fetched && !(updater instanceof BaseUpdater)
          ? new Promise<void>((resolve, reject) => {
              const done = () => {
                squirrel.off("update-downloaded", done)
                updater.off("error", fail)
                resolve()
              }
              const fail = (error: Error) => {
                squirrel.off("update-downloaded", done)
                updater.off("error", fail)
                reject(error)
              }
              squirrel.on("update-downloaded", done)
              updater.on("error", fail)
              fetched.catch(fail)
            })
          : fetched?.then(() => undefined) ?? null
      return { version: result.updateInfo.version, downloaded }
    },
    installAndRelaunch() {
      // Windows and Linux: the installer runs now, silently, and opens the new version when it's done;
      // the install electron-updater would run on quit then does nothing more. macOS: Squirrel.Mac swaps the app and opens it.
      if (updater instanceof BaseUpdater) updater.install(true, true)
      else updater.quitAndInstall()
    },
  }
}

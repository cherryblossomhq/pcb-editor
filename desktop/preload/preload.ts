import { contextBridge, ipcRenderer } from "electron"
import { CHANNELS, type DesktopApi, type ToolCallRequest } from "../shared/api"

// `window.desktop`: what a page of the app may ask of the main process, and nothing more. The
// pages run sandboxed, with no Node of their own.

const changeListeners = new Map<string, Set<() => void>>()
ipcRenderer.on(CHANNELS.changed, (_event, id: string) => changeListeners.get(id)?.forEach((listener) => listener()))

const api: DesktopApi = {
  platform: process.platform,
  projects: {
    list: () => ipcRenderer.invoke(CHANNELS.list),
    load: (id) => ipcRenderer.invoke(CHANNELS.load, id),
    create: (record, dates) => ipcRenderer.invoke(CHANNELS.create, record, dates),
    push: (id, batch) => ipcRenderer.invoke(CHANNELS.push, id, batch),
    replace: (id, baseRevision, record) => ipcRenderer.invoke(CHANNELS.replace, id, baseRevision, record),
    remove: (id) => ipcRenderer.invoke(CHANNELS.remove, id),
    since: (id, after) => ipcRenderer.invoke(CHANNELS.since, id, after),
    onListChanged(listener) {
      const handler = () => listener()
      ipcRenderer.on(CHANNELS.listChanged, handler)
      return () => void ipcRenderer.off(CHANNELS.listChanged, handler)
    },
    onChanged(id, listener) {
      const set = changeListeners.get(id) ?? new Set()
      changeListeners.set(id, set)
      // Wrapped, so the same listener added twice is two subscriptions, as each `watchChanges` is.
      const own = () => listener()
      set.add(own)
      return () => {
        set.delete(own)
        if (!set.size) changeListeners.delete(id)
      }
    },
  },
  tools: {
    onCall(run) {
      ipcRenderer.on(CHANNELS.toolCall, (_event, call: ToolCallRequest) => {
        run(call).then(
          (result) => ipcRenderer.send(CHANNELS.toolResult, call.id, result),
          (error: unknown) => ipcRenderer.send(CHANNELS.toolResult, call.id, { error: error instanceof Error ? error.message : String(error) }),
        )
      })
      ipcRenderer.send(CHANNELS.toolsReady)
    },
    onCancel(listener) {
      ipcRenderer.on(CHANNELS.toolCancel, (_event, id: number) => listener(id))
    },
    saveExport: (name, bytes) => ipcRenderer.invoke(CHANNELS.saveExport, name, bytes),
  },
  connect: {
    info: () => ipcRenderer.invoke(CHANNELS.connectInfo),
    setEnabled: (enabled) => ipcRenderer.invoke(CHANNELS.connectEnable, enabled),
    addToClaudeDesktop: () => ipcRenderer.invoke(CHANNELS.connectClaudeDesktop),
    copy: (text) => ipcRenderer.send(CHANNELS.copy, text),
  },
  models: {
    kicad: (id) => ipcRenderer.invoke(CHANNELS.kicadModel, id),
  },
  openExternal: (url) => ipcRenderer.send(CHANNELS.openExternal, url),
  onNavigate(listener) {
    const handler = (_event: unknown, path: string) => listener(path)
    ipcRenderer.on(CHANNELS.navigate, handler)
    return () => void ipcRenderer.off(CHANNELS.navigate, handler)
  },
}

contextBridge.exposeInMainWorld("desktop", api)

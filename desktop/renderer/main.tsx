import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { App, type ManagedAiHost } from "../../src"
import { desktopPartModels } from "./partModels"
import { desktopStorage } from "./storage"
import "./desktop.css"

/**
 * Sakura, the copilot, runs on Cherry Blossom's managed AI, which the desktop app doesn't have: her
 * panel asks to sign in, and signing in opens the hosted app. The user's own assistant works here
 * instead, through the app's MCP server (Help > Connect Your AI).
 */
const sakura: ManagedAiHost = {
  getAccessToken: async () => null,
  signIn: () => window.desktop.openExternal("https://www.trycherryblossom.com/app"),
}

// A link that opened the app on a project (`cherryblossom://p/<id>`), or File > Open: shown in this
// window as the editor's own links are, with the page and what is open in it kept.
window.desktop.onNavigate((path) => {
  window.history.pushState(null, "", path)
  window.dispatchEvent(new PopStateEvent("popstate"))
})

/** The editor, its projects in the projects folder, the 3D model files the user adds in this app's storage, and KiCad's fetched by the main process. */
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App managedAi={sakura} storage={desktopStorage(window.desktop.projects)} partModels={desktopPartModels(window.desktop.models)} tips />
  </StrictMode>,
)

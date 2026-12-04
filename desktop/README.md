# Cherry Blossom for desktop

The editor as a desktop app for macOS, Windows and Linux, built with Electron.

**Download:**
[macOS (Apple silicon)](https://github.com/cherryblossomhq/pcb-editor/releases/latest/download/Cherry-Blossom-mac-arm64.dmg) ·
[macOS (Intel)](https://github.com/cherryblossomhq/pcb-editor/releases/latest/download/Cherry-Blossom-mac-x64.dmg) ·
[Windows](https://github.com/cherryblossomhq/pcb-editor/releases/latest/download/Cherry-Blossom-win-x64.exe) ·
[Linux](https://github.com/cherryblossomhq/pcb-editor/releases/latest/download/Cherry-Blossom-linux-x86_64.AppImage) ·
[all releases](https://github.com/cherryblossomhq/pcb-editor/releases)

- **Offline.** Everything in the editor works with no network: schematic,
  layout, routing, pours, checks, imports and exports. Parts are drawn in 3D
  with KiCad's own models, fetched from KiCad's library the first time one is
  needed and kept on your computer after that.
- **Projects are files.** Each one is a `.json` file in a folder
  (`~/Documents/Cherry Blossom` by default), in the same format as the editor's
  "Project file" download. Back the folder up, sync it, or keep it in git. The
  app follows changes other programs make to it.
- **Your own AI.** The app runs an MCP server on your computer, so an
  assistant you already use (Claude Code, Codex, Claude Desktop, Cursor or
  any MCP client) gets Sakura's tools on your projects. The model runs on your own
  subscription, and its edits show live in the app.

> [!NOTE]
> **Beta.** The installers aren't signed with a developer certificate yet.
> On macOS, open the app once, then allow it in System Settings > Privacy &
> Security > Open Anyway. On Windows, choose More info > Run anyway in
> SmartScreen.

## Connect your AI

Open **Help > Connect Your AI** in the app. It shows the server's address and
each client's setup, ready to copy:

| Client | How |
|---|---|
| Claude Code | `claude mcp add --transport http cherry-blossom http://127.0.0.1:47821/mcp` |
| Codex | `codex mcp add cherry-blossom --url http://127.0.0.1:47821/mcp` (the CLI, the app and the IDE extension share their settings) |
| Claude Desktop | **Add to Claude Desktop** in the app, then restart Claude Desktop. It runs a small bridge (stdio) that opens the app if it isn't running. |
| Cursor, VS Code, Windsurf, others | A Streamable HTTP server at `http://127.0.0.1:47821/mcp` |

Then ask your assistant for a board, for example "Design a USB-C powered LED
driver in Cherry Blossom". It starts with `list_projects` or `create_project`,
reads the design guide (`read_guide`), and gives you a
`cherryblossom://p/<id>` link that opens the project in the app.

The server listens on `127.0.0.1` only, and refuses any request from a web page
(one with an `Origin` header) or for another host. Turn it off in the same
window.

### What the assistant can and can't do here

- **Can:** everything Sakura does on a project (parts from the built-in
  library, wiring, sheets, blocks, Tidy, checks, `look` with pictures,
  layout, routing, pours, design rules), plus `list_projects`,
  `create_project` (empty or a copy), `update_project`, `read_guide`, and
  `export_files`, which writes Gerbers, BOM, pick-and-place, KiCad, Altium,
  STEP, Circuit JSON or the project file to your Downloads folder.
- **Can't, yet:** supplier lookups by LCSC number and datasheet reading (they
  need the hosted app's services; a chip is made from its datasheet and marked
  unverified), and version history (`save_version`, `restore_version`).
  Before a big rework, ask it to copy the project first.
- **Sakura**, the editor's own AI agent, runs on Cherry Blossom's managed AI,
  which the desktop app doesn't have. Her panel offers to sign in to the
  browser app at [trycherryblossom.com](https://www.trycherryblossom.com/app),
  where she's included from the Pro plan.

## Build from source

Requires Node 24. The app is built from the editor in `../src`, so install the
repository's root first:

```bash
npm install            # at the repository root
cd desktop
npm install
npm start              # build and open the app
npm run dist           # installers for this computer's OS in desktop/release/
```

```bash
npm run check          # typecheck, unit tests and a production build
npm run test:e2e       # launches the app (a development build) and drives it
```

Installers for every OS are built by the [Desktop workflow](../.github/workflows/desktop.yml)
and attached to each GitHub release.

## How it works

```
main/        the main process: the projects folder (projects.ts), the pages'
             app://cherryblossom origin (serve.ts), the MCP server
             (mcpServer.ts), the hidden window tool calls run in
             (toolRunner.ts), KiCad's 3D models (kicadModels.ts), menus,
             links and settings (main.ts)
preload/     window.desktop, the only way a page reaches the main process
renderer/    the pages, built by Vite: the editor (index.html), the tools
             window (tools.html), Connect Your AI (connect.html)
mcp/         the tools an assistant gets (tools.ts), how a call runs on a
             project (calls.ts), and the stdio bridge (stdio.ts)
shared/      the IPC channels and window.desktop's types
tests/       unit tests (vitest); e2e/ launches the app with Playwright
```

- **One writer.** The main process is the only one that writes the projects
  folder. The editor windows and the assistants' tool calls send it what an
  edit changed, as a batch, and every open window follows the batches, as the
  hosted app's tabs follow a collaborator's.
- **Tool calls run on a page.** The MCP server hands each call to a hidden
  window running the editor's own code, one at a time. `look` draws its
  pictures there (the 3D board too), and the router runs in its worker, as for
  Sakura in the editor.
- **The pages are sandboxed.** They are served from `app://cherryblossom`
  with no Node access, may not navigate away (a web link opens in the
  browser), and reach the main process only through `window.desktop`.

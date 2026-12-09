# Frontend Fun

Frontend Fun is a browser-based playground for writing, previewing, and sharing HTML, CSS, and JavaScript.

[![Deploy to Cloudflare Pages](https://img.shields.io/badge/deploy-Cloudflare%20Pages-orange)](https://pages.cloudflare.com/)

![Frontend fun screenshot](/readme/screenshot.png "Frontend fun screenshot")

## Features

- VS Code-style Explorer, editor tabs, status bar, terminal, and resizable panes
- VS Code-style top bar with One Dark, VS Code Dark, and High Contrast themes
- Configurable word wrap, editor font size, terminal visibility, and auto-save
- Sandboxed live preview with responsive, tablet, mobile, and full-screen modes
- ES modules: import between project files and from npm packages (via esm.sh) with no build step
- Local autosave and offline support
- Multiple local projects with create, switch, rename, and delete
- Starter templates: Blank, Landing page (Tailwind), Canvas animation, ES modules + npm, and React
- Embeddable playgrounds for blogs and docs (`?project=<id>&embed`)
- Remote save, share links, copies, and Project ID restore
- Multi-file import and dependency-free ZIP export
- Responsive Files, Code, Preview, and Terminal views
- Monaco Editor with Emmet, document formatting, and word wrapping

## Usage

Files use names like `index.html`, `styles_v2.css`, or `app-1.js`. Paths, spaces, and unsupported extensions are rejected. Files and projects can be renamed from the workbench. Projects autosave locally through IndexedDB, and the last open project is restored after reload. Use Project > New project... to start from a template and Open project... to switch between projects in this browser. Remote projects use an anonymous Project ID and shareable `?project=` URL. Opening a share link never overwrites the open project: it switches to the local copy of that project if one exists, or imports it as a new local project. Open by ID loads the latest saved version, and asks first when a local copy would be replaced. Share links are read-only. A separate edit token remains in the owner's browser and is never included in the URL or returned by the read API.

To embed a project in a blog post or docs page, use Project > Copy embed code. It saves the project and copies an `<iframe>` that loads `?project=<id>&embed`: a compact editor and preview with Reset and Open in Frontend Fun. Visitors can edit the code, but embeds never save anything, register the service worker, or touch the host's projects.

Terminal shortcuts include `Ctrl+L`/`clear`, `Enter`, and backspace. New files can be created with `touch filename.css` or `touch filename.js`; HTML is kept as the single preview entry file. Existing CSS and JavaScript files can be removed with `rm filename.js`. `theme <name>`, `font <size>`, and `wrap on|off` change workbench settings, and `preview reload` restarts the preview. The preview runs in a sandboxed iframe, so preview code cannot access the editor DOM or local storage. Runtime errors are shown above the preview.

JavaScript files run as classic scripts that share one global scope until any file uses `import` or `export`. Then every JS file runs as an ES module with its own scope, and the preview toolbar shows an "ESM" badge. In module mode:

- `import { x } from './utils.js'` imports another project file.
- `import confetti from 'canvas-confetti'` (or `'lodash-es@4'`, `'react-dom/client'`) loads the package from esm.sh.
- Full `https://` URLs are imported as-is.
- Inline HTML handlers such as `onclick="run()"` need the function on `window` (`window.run = run`).

## Architecture

The application is organized around a small set of client-side modules:

```text
src/components/       Workbench panes and controls
src/state/            Jotai atoms, project data, validation, and persistence effects
src/utils/            Preview bundle creation and file presentation helpers
functions/api/         Cloudflare Pages Functions for remote project storage
```

### Project state

`projectFilesAtom` is the source of truth for project contents. Smaller derived atoms expose the active file, open tabs, file names, and Explorer summaries. Components subscribe only to the state they render, so editing file contents does not rerender the Explorer or terminal file list.

Write-only atoms handle file creation, selection, updates, tab closing, deletion, and complete project replacement. `ProjectStateEffects` restores validated data from IndexedDB through LocalForage and persists later changes after hydration completes.

```text
Monaco Editor -> updateActiveFileAtom -> projectFilesAtom
                                           |-> local persistence
                                           |-> live preview bundle
```

### Workbench and loading

`App.tsx` selects the desktop or compact workbench from a media query. Desktop panes use Allotment for horizontal and vertical resizing. Compact layouts keep a visited view mounted after it is opened so local panel state is preserved while unvisited panels remain unloaded.

Explorer, editor, preview, and terminal modules are loaded with React lazy imports. This keeps Monaco and Emmet code separate from xterm, and xterm styles load with the terminal chunk. Monaco and its language workers are bundled with the app instead of loaded from a CDN, so no third-party script runs in the app origin, and the service worker precaches them for offline editing.

### Preview pipeline

`createPreviewBundle` groups validated files into markup, styles, and scripts. The parent application sends that bundle to a sandboxed iframe through `postMessage`; source and channel checks prevent unrelated messages from changing preview state.

CSS is assigned through `textContent`, so values containing closing style tags cannot escape into the iframe shell. In module mode, `createModuleGraph` uses es-module-lexer to find imports, rewrites `./file.js` imports to stable URLs, and collects npm package names. The iframe turns each file into a blob URL and installs an import map, because a module loaded from a blob URL cannot resolve relative imports on its own. CSS-only edits update the existing document without remounting it. HTML or JavaScript edits create a new iframe revision, which resets prior document and script state. A one-time render flag prevents duplicate script execution, while runtime errors and unhandled promise rejections are reported to the preview toolbar.

Preview code can connect to external APIs with fetch, XHR, WebSocket, and EventSource. The opaque iframe origin, an app-origin request guard, and server-side fetch metadata checks prevent preview code from reading or mutating Frontend Fun project APIs and R2-backed storage. The worker also sends `frame-ancestors 'none'` and `Cross-Origin-Opener-Policy: same-origin` for the full app, so other sites cannot frame it for clickjacking or script it from an opener window. Embed URLs stay frameable; they keep no local data.

### Persistence and remote storage

Local projects are stored in IndexedDB by `projectStorage.ts`: an index of project summaries plus one record per project, each holding its files, dependencies, and API link. Projects saved by older versions (one project in the `filesData`, `dependencies`, and `projectName` keys) are copied into this format on first load; the old keys are left untouched. `projectLibrary.ts` owns the open project and the create, switch, delete, and import actions; `remoteProject.ts` is the API client. Remote save and open operations use Cloudflare Pages Functions. Updates require both the stored version and a private edit token. The API stores only the token's SHA-256 hash and rejects stale writes with `409` instead of overwriting newer data.

## Installation

Clone the repository

```bash
git clone https://github.com/abdulsamad/frontend-fun.git
```

Install dependencies with pnpm

```bash
pnpm install
```

## Development

Use `pnpm dev` for the Vite-only development server. Use `pnpm pages:dev` on port 3000 to build and run the Pages Functions locally when testing Save and Share. Deploy with `pnpm pages:deploy` after authenticating Wrangler. Create the Pages project once with `pnpm exec wrangler pages project create frontend-fun`.

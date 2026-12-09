# Frontend Fun

Frontend Fun is a browser-based playground for writing, previewing, and sharing HTML, CSS, and JavaScript.

[![Deploy to Cloudflare Pages](https://img.shields.io/badge/deploy-Cloudflare%20Pages-orange)](https://pages.cloudflare.com/)

![Frontend fun screenshot](/readme/screenshot.png "Frontend fun screenshot")

## Features

- VS Code-style workbench: Explorer, editor tabs, status bar, terminal, and resizable panes
- One Dark, One Dark Pro, VS Code Dark, and High Contrast themes
- Settings for word wrap, font size, terminal visibility, and auto-save, from the top bar or the terminal
- Monaco Editor with Emmet and document formatting, available offline
- Sandboxed live preview with responsive, tablet, mobile, and full-screen modes, plus Console, Network, and Errors panels
- ES modules: import between project files and from npm packages (via esm.sh) with no build step
- Multiple local projects with autosave, rename, and delete
- Starter templates: Blank, Landing page (Tailwind), Canvas animation, ES modules + npm, and React
- Share links and opening projects by ID
- Embeddable playgrounds for blogs and docs
- ZIP export with no dependencies
- Responsive Files, Code, Preview, and Terminal views on small screens

## Usage

Files use names like `index.html`, `styles_v2.css`, or `app-1.js`. Paths, spaces, and unsupported extensions are rejected. Files and projects can be renamed from the workbench. The preview shows a single page: `#id` links jump within it as usual, and links to other pages are not followed (the console explains why).

Projects autosave in the browser, and the last open project is restored after reload. Use Project > New project... to start from a template and Open project... to switch between projects. Share creates an anonymous Project ID and a `?project=` link. Opening a share link never overwrites the open project: it switches to the local copy of that project if one exists, or adds it as a new local project. Open by ID loads the latest saved version, and asks first when a local copy would be replaced. Share links are read-only; only the browser that shared a project can update it.

To embed a project in a blog post or docs page, use Project > Copy embed code. It shares the project and copies an `<iframe>` with a compact editor and preview, Reset, and Open in Frontend Fun. Visitors can edit the code, but embeds never save anything or touch the host's projects.

The terminal supports `help`, `ls`, `tree`, `cat`, `pwd`, `echo`, `history`, `clear` (or `Ctrl+L`), and a few project commands:

- `touch file.css` or `touch file.js` creates a file, and `rm file.js` removes one. HTML stays the single preview entry file.
- `copy <file>` copies a file to the clipboard, and `download <file>` saves it.
- `theme <name>`, `font <size>`, and `wrap on|off` change workbench settings.
- `preview reload` restarts the preview.

JavaScript files run as classic scripts that share one global scope until any file uses `import` or `export`. Then every JS file runs as an ES module with its own scope, and the preview toolbar shows an "ESM" badge. In module mode:

- `import { x } from './utils.js'` imports another project file.
- `import confetti from 'canvas-confetti'` (or `'lodash-es@4'`, `'react-dom/client'`) loads the package from esm.sh.
- Full `https://` URLs are imported as-is.
- Inline HTML handlers such as `onclick="run()"` need the function on `window` (`window.run = run`).

## Tech stack

- React 19, TypeScript, and Vite
- Jotai for state and styled-components for styling
- Monaco Editor with emmet-monaco-es, xterm.js for the terminal, and Allotment for resizable panes
- es-module-lexer and esm.sh for ES modules and npm imports in the preview
- LocalForage (IndexedDB) for local projects, and a Workbox service worker for offline use
- Cloudflare Pages and Pages Functions, with Cloudflare R2 for shared projects

## Architecture

```text
src/components/       Workbench panes and controls
src/state/            Jotai atoms, project data, validation, and persistence
src/utils/            Preview bundle creation and file presentation helpers
src/styles/           Global styles, themes, and shared interaction styles
src/shared/           Types shared by the app and the API
functions/            Cloudflare Pages Functions for shared projects
```

### Project state

`projectFilesAtom` is the source of truth for project contents. Smaller derived atoms expose the active file, open tabs, file names, and Explorer summaries. Components subscribe only to the state they render, so editing file contents does not rerender the Explorer or terminal file list.

Write-only atoms handle file creation, selection, updates, tab closing, deletion, and complete project replacement. `ProjectStateEffects` loads projects on startup and autosaves changes once loading finishes.

```text
Monaco Editor -> updateActiveFileAtom -> projectFilesAtom
                                           |-> local persistence
                                           |-> live preview bundle
```

### Workbench and loading

`App.tsx` selects the desktop or compact workbench from a media query. Desktop panes use Allotment for horizontal and vertical resizing. Compact layouts keep a visited view mounted after it is opened so local panel state is preserved while unvisited panels remain unloaded.

Explorer, editor, preview, and terminal modules are loaded with React lazy imports. This keeps Monaco and Emmet code separate from xterm, and xterm styles load with the terminal chunk. Monaco and its language workers are bundled with the app, and the service worker precaches them for offline editing.

### Preview pipeline

`createPreviewBundle` groups validated files into markup, styles, and scripts. The app sends that bundle to a sandboxed iframe through `postMessage`, and checks the sender and channel of every message coming back.

CSS is assigned through `textContent`, so values containing closing style tags cannot escape into the iframe shell. In module mode, `createModuleGraph` uses es-module-lexer to find imports, rewrites `./file.js` imports to stable URLs, and collects npm package names. The iframe turns each file into a blob URL and installs an import map, because a module loaded from a blob URL cannot resolve relative imports on its own. CSS-only edits update the existing document without remounting it. HTML or JavaScript edits create a new iframe revision, which resets prior document and script state. A one-time render flag prevents duplicate script execution, while runtime errors and unhandled promise rejections are reported to the preview toolbar.

### Persistence

Local projects are stored in IndexedDB by `projectStorage.ts`: an index of project summaries plus one record per project with its files, dependencies, and share link. Data from the older single-project format is copied into this format on first load. `projectLibrary.ts` owns the open project and the create, switch, delete, and open actions, and `remoteProject.ts` is the client for shared projects. Shared projects are saved through Cloudflare Pages Functions to Cloudflare R2, and a stale save is rejected instead of overwriting a newer version.

### Security overview

- Project code runs only inside the sandboxed preview, isolated from the editor, local projects, and the project API.
- No third-party scripts run in the app itself.
- Other sites cannot frame the full app; only embeds are meant to be framed.
- The server validates every save, and only the browser that shared a project can update it.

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

Use `pnpm dev` for the Vite development server. Use `pnpm pages:dev` to build and run the app with Pages Functions on port 3000 when testing sharing. Deploy with `pnpm pages:deploy` after authenticating Wrangler.

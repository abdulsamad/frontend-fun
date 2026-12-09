import { PreviewDependency, ProjectFile } from '../state/types';
import { createModuleGraph, PreviewModuleGraph, PROJECT_MODULE_ORIGIN, sameModuleGraph } from './previewModules';

export interface PreviewBundle {
  markup: string;
  styles: string;
  // Classic mode: every JS file joined into one script sharing global scope.
  scripts: string;
  // Module mode: set when any JS file uses import/export. scripts is empty.
  modules: PreviewModuleGraph | null;
  dependencies: PreviewDependency[];
}

export type PreviewStatus = 'updating' | 'ready' | 'error';

export interface PreviewError {
  category: 'syntax' | 'module' | 'runtime' | 'network' | 'security';
  message: string;
  source?: string;
  line?: number;
  column?: number;
  recoverable?: boolean;
}

export type PreviewConsoleLevel = 'log' | 'info' | 'warn' | 'error' | 'debug';

export interface PreviewConsoleValue {
  type: 'text' | 'json';
  value: string;
}

export interface PreviewConsoleEntry {
  level: PreviewConsoleLevel;
  values: PreviewConsoleValue[];
  timestamp: number;
}

export type PreviewNetworkKind = 'fetch' | 'xhr' | 'script' | 'stylesheet';
export type PreviewNetworkState = 'pending' | 'success' | 'error';

export interface PreviewNetworkEntry {
  id: string;
  method: string;
  url: string;
  kind: PreviewNetworkKind;
  state: PreviewNetworkState;
  startedAt: number;
  status?: number;
  duration?: number;
  message?: string;
}

export type PreviewHostMessage =
  | { type: 'preview:render'; channelId: string; bundle: PreviewBundle }
  | { type: 'preview:update-styles'; channelId: string; styles: string };

export type PreviewFrameMessage =
  | { type: 'preview:ready'; channelId: string }
  | { type: 'preview:rendered'; channelId: string }
  | ({ type: 'preview:console'; channelId: string } & PreviewConsoleEntry)
  | ({ type: 'preview:network'; channelId: string } & PreviewNetworkEntry)
  | ({ type: 'preview:error'; channelId: string } & PreviewError);

const joinFiles = (
  files: ProjectFile[],
  language: string,
  createSeparator: (name: string) => string,
) => files
  .filter((file) => file.language === language)
  .map((file) => `${createSeparator(file.name)}\n${file.value}`)
  .join('\n\n');

export const createPreviewBundle = (files: ProjectFile[], dependencies: PreviewDependency[] = []): PreviewBundle => {
  const modules = createModuleGraph(files);
  return {
    markup: files
      .filter((file) => file.language === 'html' || file.language === 'htm')
      .map((file) => `<!-- ${file.name} -->\n${file.value}`)
      .join('\n\n'),
    styles: joinFiles(files, 'css', (name) => `/* ${name} */`),
    scripts: modules ? '' : joinFiles(files, 'javascript', (name) => `// ${name}`),
    modules,
    dependencies: dependencies.filter(({ enabled }) => enabled),
  };
};

// Dependency objects keep their identity until they are edited, so an
// element-wise comparison detects real changes even though the filtered
// array is new on every bundle.
const sameDependencies = (left: PreviewDependency[], right: PreviewDependency[]) =>
  left.length === right.length && left.every((dependency, index) => dependency === right[index]);

// False when the preview needs a new document. CSS-only changes keep the
// document and update its styles in place.
export const isSameDocument = (left: PreviewBundle, right: PreviewBundle) =>
  left.markup === right.markup &&
  left.scripts === right.scripts &&
  sameModuleGraph(left.modules, right.modules) &&
  sameDependencies(left.dependencies, right.dependencies);

// Origins the preview document's Content Security Policy must allow for
// scripts and stylesheets.
export const getPreviewOrigins = (bundle: PreviewBundle) => [...new Set([
  ...bundle.dependencies.flatMap(({ url }) => {
    try {
      const dependencyUrl = new URL(url);
      return dependencyUrl.protocol === 'https:' ? [dependencyUrl.origin] : [];
    } catch {
      return [];
    }
  }),
  ...(bundle.modules?.origins || []),
])];

// A srcdoc document resolves relative URLs against the app's address, so a
// '#section' link would load the app inside the preview, which the app's
// framing policy blocks. The base makes '#' links same-document jumps (with
// :target and hashchange) as on a normal page. It comes before the CSP, whose
// base-uri 'none' keeps project markup from replacing it.
export const createPreviewShell = (channelId: string, dependencyOrigins: string[], appOrigin: string) => `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <base href="about:srcdoc" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; base-uri 'none'; script-src 'unsafe-inline' blob: ${dependencyOrigins.join(' ')}; style-src 'unsafe-inline' ${dependencyOrigins.join(' ')}; img-src data: blob: https:; font-src data: blob: https:; connect-src data: blob: https: http: wss: ws:;" />
    <title>Frontend Fun preview</title>
    <style>#frontend-fun-root { display: contents; }</style>
    <style id="frontend-fun-styles"></style>
  </head>
  <body>
    <main id="frontend-fun-root"></main>
    <script>
      (() => {
        const channelId = ${JSON.stringify(channelId)};
        const appOrigin = ${JSON.stringify(appOrigin)};
        const projectModuleOrigin = ${JSON.stringify(PROJECT_MODULE_ORIGIN)};
        // Blob URL -> project file name, so module errors name the file.
        const moduleNames = new Map();
        const root = document.getElementById('frontend-fun-root');
        const styles = document.getElementById('frontend-fun-styles');
        // Each preview is a new document that renders once.
        let renderStarted = false;
        const send = (message) => parent.postMessage({ ...message, channelId }, '*');
        let networkSequence = 0;
        const nextNetworkId = () => String(++networkSequence);
        const jsonReplacer = (() => {
          const seen = new WeakSet();
          return (_key, nestedValue) => {
            if (typeof nestedValue === 'bigint') return String(nestedValue) + 'n';
            if (typeof nestedValue === 'undefined') return '[undefined]';
            if (typeof nestedValue === 'function') return '[Function ' + (nestedValue.name || 'anonymous') + ']';
            if (typeof nestedValue === 'symbol') return String(nestedValue);
            if (nestedValue instanceof Error) return { name: nestedValue.name, message: nestedValue.message, stack: nestedValue.stack };
            if (nestedValue instanceof Map) return Object.fromEntries(nestedValue);
            if (nestedValue instanceof Set) return Array.from(nestedValue);
            if (typeof nestedValue === 'object' && nestedValue !== null) {
              if (seen.has(nestedValue)) return '[Circular]';
              seen.add(nestedValue);
            }
            return nestedValue;
          };
        });
        const serializeJson = (value) => JSON.stringify(value, jsonReplacer());
        const safeSerialize = (value) => {
          if (typeof value === 'string') {
            const trimmed = value.trim();
            if ((trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
              try {
                return { type: 'json', value: serializeJson(JSON.parse(trimmed)).slice(0, 8000) };
              } catch {
                // Keep malformed JSON as text so the console never hides the original value.
              }
            }
            return { type: 'text', value: value.slice(0, 8000) };
          }
          if (value instanceof Error) return { type: 'text', value: (value.stack || value.name + ': ' + value.message).slice(0, 8000) };
          if (value === undefined) return { type: 'text', value: 'undefined' };
          if (typeof value === 'function') return { type: 'text', value: '[Function ' + (value.name || 'anonymous') + ']' };
          if (typeof value === 'symbol') return { type: 'text', value: String(value) };
          if (typeof value !== 'object' || value === null) return { type: 'text', value: String(value) };
          try {
            const serialized = serializeJson(value);
            return { type: 'json', value: (serialized === undefined ? String(value) : serialized).slice(0, 8000) };
          } catch {
            return { type: 'text', value: String(value).slice(0, 8000) };
          }
        };
        for (const level of ['log', 'info', 'warn', 'error', 'debug']) {
          const original = console[level].bind(console);
          console[level] = (...values) => {
            send({
              type: 'preview:console',
              level,
              values: values.slice(0, 20).map(safeSerialize),
              timestamp: Date.now(),
            });
            if (level === 'error') {
              send({
                type: 'preview:error',
                category: 'runtime',
                message: values.map((value) => safeSerialize(value).value).join(' ').slice(0, 8000) || 'Console error',
                source: 'console.error',
                recoverable: true,
              });
            }
            original(...values);
          };
        }
        const reportNetwork = (entry) => send({ type: 'preview:network', ...entry });
        // Bare imports only resolve when a .js file imports them, because
        // .js files are where package names are collected for the import map.
        const explainError = (message) => /Failed to resolve module specifier/.test(message)
          ? message + ' Import npm packages from a .js file so the preview can map them.'
          : message;
        const reportError = (category, error, line, column, source, recoverable = false) => send({
          type: 'preview:error',
          category,
          message: explainError(error instanceof Error ? error.message : String(error || 'Preview runtime error')),
          source: moduleNames.get(source) || source,
          line: Number.isFinite(line) ? line : undefined,
          column: Number.isFinite(column) ? column : undefined,
          recoverable,
        });
        const resolveRequestUrl = (input) => {
          try {
            return new URL(input instanceof Request ? input.url : String(input), document.baseURI);
          } catch {
            return null;
          }
        };
        const appOriginError = () => new DOMException(
          'Preview code cannot request the Frontend Fun application origin.',
          'SecurityError',
        );

        const originalFetch = window.fetch.bind(window);
        window.fetch = async (...args) => {
          const input = args[0];
          const init = args[1];
          const id = nextNetworkId();
          const startedAt = Date.now();
          const method = String(init?.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();
          const resolvedUrl = resolveRequestUrl(input);
          const url = resolvedUrl?.href || (input instanceof Request ? input.url : String(input));
          reportNetwork({ id, method, url, kind: 'fetch', state: 'pending', startedAt });
          try {
            if (resolvedUrl?.origin === appOrigin) throw appOriginError();
            const response = await originalFetch(...args);
            reportNetwork({ id, method, url, kind: 'fetch', state: response.ok ? 'success' : 'error', startedAt, status: response.status, duration: Date.now() - startedAt });
            if (!response.ok) reportError('network', new Error(method + ' ' + response.status + ' ' + response.statusText), undefined, undefined, url, true);
            return response;
          } catch (error) {
            reportNetwork({ id, method, url, kind: 'fetch', state: 'error', startedAt, duration: Date.now() - startedAt, message: error instanceof Error ? error.message : String(error) });
            reportError(error?.name === 'SecurityError' ? 'security' : 'network', error, undefined, undefined, url, true);
            throw error;
          }
        };

        const xhrDetails = new WeakMap();
        const originalXhrOpen = XMLHttpRequest.prototype.open;
        const originalXhrSend = XMLHttpRequest.prototype.send;
        XMLHttpRequest.prototype.open = function(method, url, ...args) {
          const resolvedUrl = resolveRequestUrl(url);
          xhrDetails.set(this, {
            method: String(method).toUpperCase(),
            url: resolvedUrl?.href || String(url),
            blocked: resolvedUrl?.origin === appOrigin,
          });
          return originalXhrOpen.call(this, method, url, ...args);
        };
        XMLHttpRequest.prototype.send = function(...args) {
          const details = xhrDetails.get(this) || { method: 'GET', url: '', blocked: false };
          const { blocked, ...networkDetails } = details;
          const id = nextNetworkId();
          const startedAt = Date.now();
          reportNetwork({ id, ...networkDetails, kind: 'xhr', state: 'pending', startedAt });
          if (blocked) {
            const error = appOriginError();
            reportNetwork({ id, ...networkDetails, kind: 'xhr', state: 'error', startedAt, duration: 0, message: error.message });
            reportError('security', error, undefined, undefined, networkDetails.url, true);
            throw error;
          }
          this.addEventListener('loadend', () => {
            const success = this.status >= 200 && this.status < 400;
            reportNetwork({ id, ...networkDetails, kind: 'xhr', state: success ? 'success' : 'error', startedAt, status: this.status || undefined, duration: Date.now() - startedAt });
            if (!success) reportError('network', new Error(networkDetails.method + ' ' + (this.status || 'failed')), undefined, undefined, networkDetails.url, true);
          }, { once: true });
          return originalXhrSend.apply(this, args);
        };

        window.addEventListener('error', (event) => {
          if (event instanceof ErrorEvent) {
            const category = event.error?.name === 'SyntaxError' ? 'syntax' : 'runtime';
            reportError(category, event.error || event.message, event.lineno, event.colno, event.filename);
            return;
          }
          const target = event.target;
          if (!(target instanceof HTMLElement) || target.dataset.previewUrl) return;
          const source = target.currentSrc || target.src || target.href;
          reportError('network', new Error(target.tagName.toLowerCase() + ' resource failed to load'), undefined, undefined, source, true);
        }, true);
        window.addEventListener('unhandledrejection', (event) => reportError('runtime', event.reason));
        // Only '#' links have somewhere to go in a one-page preview. Following
        // a relative link such as 'about.html' would leave a blank frame, so
        // keep the page and say why. Runs after project handlers, so links a
        // project handles itself are left alone.
        window.addEventListener('click', (event) => {
          if (event.defaultPrevented || !(event.target instanceof Element)) return;
          const href = event.target.closest('a[href]')?.getAttribute('href')?.trim();
          if (!href || href.startsWith('#') || /^[a-z][a-z0-9+.-]*:/i.test(href)) return;
          event.preventDefault();
          console.warn('"' + href + '" was not opened: the preview runs a single page. Use #id links to move within it.');
        });
        window.addEventListener('securitypolicyviolation', (event) => reportError('security', event.violatedDirective, undefined, undefined, event.blockedURI));

        const waitForResource = (element, url, category) => new Promise((resolve) => {
          let settled = false;
          const id = nextNetworkId();
          const startedAt = Date.now();
          const kind = element.tagName === 'LINK' ? 'stylesheet' : 'script';
          reportNetwork({ id, method: 'GET', url, kind, state: 'pending', startedAt });
          const finish = (error) => {
            if (settled) return;
            settled = true;
            window.clearTimeout(timeout);
            reportNetwork({ id, method: 'GET', url, kind, state: error ? 'error' : 'success', startedAt, duration: Date.now() - startedAt, message: error?.message });
            if (error) reportError(category, error, undefined, undefined, url);
            resolve();
          };
          const timeout = window.setTimeout(() => finish(new Error('Resource load timed out after 10 seconds')), 10000);
          element.addEventListener('load', () => finish(), { once: true });
          element.addEventListener('error', () => finish(new Error('Resource failed to load')), { once: true });
        });

        const loadDependencies = async (dependencies) => {
          for (const dependency of dependencies) {
            const element = dependency.type === 'style' ? document.createElement('link') : document.createElement('script');
            element.setAttribute('data-preview-dependency', dependency.id);
            element.setAttribute('data-preview-url', dependency.url);
            if (dependency.type === 'style') {
              element.rel = 'stylesheet';
              element.href = dependency.url;
            } else {
              if (dependency.type === 'module') element.type = 'module';
              element.src = dependency.url;
            }
            const settled = waitForResource(element, dependency.url, dependency.type === 'module' ? 'module' : 'network');
            document.head.append(element);
            await settled;
          }
        };

        const activateMarkupScripts = async () => {
          const inertScripts = Array.from(root.querySelectorAll('script'));
          for (const inertScript of inertScripts) {
            const script = document.createElement('script');
            for (const attribute of inertScript.attributes) {
              script.setAttribute(attribute.name, attribute.value);
            }
            script.textContent = inertScript.textContent;
            const settled = script.src
              ? waitForResource(script, script.src, 'network')
              : Promise.resolve();
            inertScript.replaceWith(script);
            await settled;
          }
        };

        // Must run before anything loads a module: each render is a fresh
        // document, so this is its only import map.
        const installImportMap = (graph) => {
          const imports = { ...graph.packages };
          for (const module of graph.modules) {
            const url = URL.createObjectURL(new Blob([module.code + '\\n//# sourceURL=' + module.name], { type: 'text/javascript' }));
            moduleNames.set(url, module.name);
            imports[projectModuleOrigin + '/' + module.name] = url;
            imports['./' + module.name] = url;
          }
          const importMap = document.createElement('script');
          importMap.type = 'importmap';
          importMap.textContent = JSON.stringify({ imports });
          document.head.append(importMap);
        };

        // First stack frame inside a project file. Frames name a blob URL or,
        // where the browser honours sourceURL, the file name itself.
        const moduleErrorLocation = (error, fileNames) => {
          for (const match of String(error?.stack || '').matchAll(/([^\\s()@]+):(\\d+):(\\d+)/g)) {
            const source = moduleNames.get(match[1]) || match[1];
            if (fileNames.has(source)) return { source, line: Number(match[2]), column: Number(match[3]) };
          }
          return null;
        };

        // Import every file in project order, so each evaluates once in the
        // order classic scripts would run. Dynamic import() is used because
        // its promise settles after evaluation and rejects with the reason;
        // inline module scripts fire no load event in Chrome.
        const runModules = async (graph) => {
          const fileNames = new Set(graph.modules.map(({ name }) => name));
          const packages = Object.keys(graph.packages);
          for (const module of graph.modules) {
            try {
              await import(projectModuleOrigin + '/' + module.name);
            } catch (error) {
              const location = moduleErrorLocation(error, fileNames);
              let message = String(error?.message || error)
                .replace(/blob:[^\\s'"]+/g, (url) => moduleNames.get(url) || url)
                .split(projectModuleOrigin + '/').join('./');
              const loadFailed = error instanceof TypeError && /dynamically imported module|module specifier/i.test(message);
              if (loadFailed && packages.length) message += '. One of its imports failed to load. Check these packages: ' + packages.join(', ');
              const category = error?.name === 'SyntaxError' ? 'syntax' : loadFailed ? 'module' : 'runtime';
              reportError(category, new Error(message), location?.line, location?.column, location?.source || module.name);
              return;
            }
          }
        };

        const render = async (bundle) => {
          styles.textContent = bundle.styles;
          root.innerHTML = bundle.markup;
          if (bundle.modules) installImportMap(bundle.modules);
          await loadDependencies(bundle.dependencies);
          await activateMarkupScripts();
          if (bundle.modules?.problems.length) {
            for (const problem of bundle.modules.problems) {
              reportError('module', new Error(problem.message), problem.line, problem.column, problem.source);
            }
          } else if (bundle.modules) {
            await runModules(bundle.modules);
          } else if (bundle.scripts) {
            const projectScript = document.createElement('script');
            projectScript.textContent = bundle.scripts + '\\n//# sourceURL=frontend-fun-preview.js';
            document.body.append(projectScript);
          }
          send({ type: 'preview:rendered' });
        };

        window.addEventListener('message', (event) => {
          if (event.source !== parent || event.data?.channelId !== channelId) return;
          if (event.data.type === 'preview:update-styles') {
            styles.textContent = event.data.styles;
            send({ type: 'preview:rendered' });
          }
          if (event.data.type === 'preview:render' && !renderStarted) {
            renderStarted = true;
            render(event.data.bundle).catch((error) => reportError('runtime', error));
          }
        });

        send({ type: 'preview:ready' });
      })();
    </script>
  </body>
</html>`;

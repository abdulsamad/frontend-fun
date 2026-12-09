import { Component, ReactNode, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react';
import { useAtomValue, useSetAtom } from 'jotai';

import { previewRevisionAtom, reloadPreviewAtom } from '../../state/preview';
import { projectDependenciesAtom, projectFilesAtom } from '../../state/projectAtoms';
import {
  createPreviewBundle,
  createPreviewShell,
  getPreviewOrigins,
  isSameDocument,
  PreviewConsoleEntry,
  PreviewConsoleValue,
  PreviewError,
  PreviewHostMessage,
  PreviewNetworkEntry,
  PreviewStatus as PreviewStatusValue,
} from '../../utils/createPreviewBundle';
import Icon from '../Icon';
import PreviewPane from './Output';
import {
  ConsoleRow,
  ConsoleJson,
  ConsoleJsonChildren,
  ConsoleJsonLeaf,
  ConsoleJsonMeta,
  ConsoleValues,
  DevtoolsClear,
  DevtoolsContent,
  DevtoolsEmpty,
  DevtoolsHeader,
  DevtoolsPanel,
  DevtoolsResizeHandle,
  DevtoolsTab,
  DevtoolsTabs,
  DevtoolsToggle,
  ErrorRow,
  NetworkRow,
  PreviewCrash,
  PreviewErrorBanner,
  PreviewFrame,
  PreviewViewport,
} from './Iframe';
import {
  PreviewActions,
  PreviewAddressBar,
  PreviewControlButton,
  PreviewControlGroup,
  PreviewLabel,
  PreviewModeBadge,
  PreviewStatus,
  PreviewToolbar,
  ReloadButton,
} from './Nav';

const UPDATE_DELAY = 200;
const MAX_CONSOLE_ENTRIES = 200;
const MAX_NETWORK_ENTRIES = 150;
const MAX_ERROR_ENTRIES = 100;

type DevtoolsView = 'console' | 'network' | 'errors';
type PreviewDevice = 'desktop' | 'tablet' | 'mobile';

const previewDevices: Array<{ id: PreviewDevice; label: string; icon: 'desktop' | 'tablet' | 'mobile'; width?: number }> = [
  { id: 'desktop', label: 'Responsive preview', icon: 'desktop' },
  { id: 'tablet', label: 'Tablet preview - 768 px', icon: 'tablet', width: 768 },
  { id: 'mobile', label: 'Mobile preview - 375 px', icon: 'mobile', width: 375 },
];

// The frame runs project code, and project code can post any message on the
// channel. Every field is checked here before it reaches state or the DOM.
const text = (value: unknown, fallback = '') => (typeof value === 'string' ? value.slice(0, 8000) : fallback);
const optionalText = (value: unknown) => (typeof value === 'string' ? value.slice(0, 2000) : undefined);
const finite = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : undefined);
const oneOf = <T extends string>(value: unknown, allowed: readonly T[], fallback: T): T =>
  (allowed as readonly unknown[]).includes(value) ? value as T : fallback;

const CONSOLE_LEVELS = ['log', 'info', 'warn', 'error', 'debug'] as const;
const NETWORK_KINDS = ['fetch', 'xhr', 'script', 'stylesheet'] as const;
const NETWORK_STATES = ['pending', 'success', 'error'] as const;
const ERROR_CATEGORIES = ['syntax', 'module', 'runtime', 'network', 'security'] as const;

const readConsoleEntry = (data: Record<string, unknown>): PreviewConsoleEntry => ({
  level: oneOf(data.level, CONSOLE_LEVELS, 'log'),
  values: Array.isArray(data.values)
    ? data.values
      .filter((value): value is PreviewConsoleValue => (value?.type === 'text' || value?.type === 'json') && typeof value.value === 'string')
      .slice(0, 20)
      .map((value) => ({ type: value.type, value: value.value.slice(0, 8000) }))
    : [],
  timestamp: finite(data.timestamp) ?? Date.now(),
});

const readNetworkEntry = (data: Record<string, unknown>): PreviewNetworkEntry | null => (typeof data.id === 'string' ? {
  id: data.id.slice(0, 100),
  method: text(data.method, 'GET').slice(0, 20),
  url: text(data.url),
  kind: oneOf(data.kind, NETWORK_KINDS, 'fetch'),
  state: oneOf(data.state, NETWORK_STATES, 'error'),
  startedAt: finite(data.startedAt) ?? Date.now(),
  status: finite(data.status),
  duration: finite(data.duration),
  message: optionalText(data.message),
} : null);

const readDiagnostic = (data: Record<string, unknown>): PreviewError => ({
  category: oneOf(data.category, ERROR_CATEGORIES, 'runtime'),
  message: text(data.message, 'Preview runtime error'),
  source: optionalText(data.source),
  line: finite(data.line),
  column: finite(data.column),
  recoverable: data.recoverable === true,
});

const appendDiagnostic = (current: PreviewError[], diagnostic: PreviewError) => {
  const previous = current.at(-1);
  if (previous && previous.category === diagnostic.category && previous.message === diagnostic.message && previous.source === diagnostic.source) {
    return current;
  }
  return [...current, diagnostic].slice(-MAX_ERROR_ENTRIES);
};

type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };

const jsonSummary = (value: JsonValue) => {
  if (Array.isArray(value)) return `Array(${value.length})`;
  if (value && typeof value === 'object') return `Object {${Object.keys(value).length}}`;
  return String(value);
};

const JsonNode = ({ label, value }: { label: string; value: JsonValue }) => {
  if (Array.isArray(value) || (value !== null && typeof value === 'object')) {
    const entries = Array.isArray(value)
      ? value.map((child, index) => [String(index), child] as const)
      : Object.entries(value);
    return (
      <ConsoleJson>
        <summary><strong>{label}</strong> <ConsoleJsonMeta>{jsonSummary(value)}</ConsoleJsonMeta></summary>
        <ConsoleJsonChildren>{entries.map(([key, child]) => <JsonNode key={key} label={key} value={child} />)}</ConsoleJsonChildren>
      </ConsoleJson>
    );
  }
  const type = value === null ? 'null' : typeof value;
  return <ConsoleJsonLeaf data-type={type}><span>{label}</span><span>{typeof value === 'string' ? JSON.stringify(value) : String(value)}</span></ConsoleJsonLeaf>;
};

const ConsoleValue = ({ type, value }: PreviewConsoleValue) => {
  if (type !== 'json') return <span>{value}</span>;
  try {
    return <JsonNode label='value' value={JSON.parse(value) as JsonValue} />;
  } catch {
    return <span>{value}</span>;
  }
};

interface PreviewSession {
  status: PreviewStatusValue;
  error: PreviewError | null;
  diagnostics: PreviewError[];
  consoleEntries: PreviewConsoleEntry[];
  networkEntries: PreviewNetworkEntry[];
}

type PreviewSessionAction =
  | { type: 'reset' }
  | { type: 'restyle' }
  | { type: 'rendered' }
  | { type: 'console'; entry: PreviewConsoleEntry }
  | { type: 'network'; entry: PreviewNetworkEntry }
  | { type: 'error'; diagnostic: PreviewError }
  | { type: 'clear'; view: DevtoolsView };

const initialSession: PreviewSession = { status: 'updating', error: null, diagnostics: [], consoleEntries: [], networkEntries: [] };

// Everything the preview reports about the current document changes together,
// so one reducer owns it instead of five separate state setters.
const previewSessionReducer = (state: PreviewSession, action: PreviewSessionAction): PreviewSession => {
  switch (action.type) {
    case 'reset':
      return initialSession;
    case 'restyle':
      // Scripts do not run again, so existing logs stay valid.
      return state.error ? state : { ...state, status: 'updating' };
    case 'rendered':
      return state.error ? state : { ...state, status: 'ready' };
    case 'console':
      return { ...state, consoleEntries: [...state.consoleEntries, action.entry].slice(-MAX_CONSOLE_ENTRIES) };
    case 'network': {
      const existingIndex = state.networkEntries.findIndex(({ id }) => id === action.entry.id);
      const next = existingIndex === -1
        ? [...state.networkEntries, action.entry]
        : state.networkEntries.map((entry, index) => index === existingIndex ? action.entry : entry);
      return { ...state, networkEntries: next.slice(-MAX_NETWORK_ENTRIES) };
    }
    case 'error': {
      const diagnostics = appendDiagnostic(state.diagnostics, action.diagnostic);
      return action.diagnostic.recoverable
        ? { ...state, diagnostics }
        : { ...state, diagnostics, error: action.diagnostic, status: 'error' };
    }
    case 'clear':
      if (action.view === 'console') return { ...state, consoleEntries: [] };
      if (action.view === 'network') return { ...state, networkEntries: [] };
      return { ...state, diagnostics: [], error: null, status: 'ready' };
  }
};

// Embeds start with the console collapsed so the page gets the space.
const Preview = ({ defaultDevtoolsCollapsed = false }: { defaultDevtoolsCollapsed?: boolean }) => {
  const filesData = useAtomValue(projectFilesAtom);
  const dependencies = useAtomValue(projectDependenciesAtom);
  const revision = useAtomValue(previewRevisionAtom);
  const reloadPreview = useSetAtom(reloadPreviewAtom);
  const bundle = useMemo(() => createPreviewBundle(filesData, dependencies), [filesData, dependencies]);
  const [{ status, error: previewError, diagnostics, consoleEntries, networkEntries }, dispatch] = useReducer(previewSessionReducer, initialSession);
  // The bundle the current preview document was created from. Its script and
  // style origins shape the document's Content Security Policy.
  const [documentBundle, setDocumentBundle] = useState(bundle);
  const [activeDevtoolsView, setActiveDevtoolsView] = useState<DevtoolsView>('console');
  const [isDevtoolsCollapsed, setIsDevtoolsCollapsed] = useState(defaultDevtoolsCollapsed);
  const [devtoolsHeight, setDevtoolsHeight] = useState(190);
  const [previewDevice, setPreviewDevice] = useState<PreviewDevice>('desktop');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const previewPaneRef = useRef<HTMLElement>(null);
  const channelId = useRef(`preview-${crypto.randomUUID()}`).current;
  // Latest debounced bundle. Renders and style-only updates always send this.
  const latestBundle = useRef(bundle);
  const shell = useMemo(
    () => createPreviewShell(channelId, getPreviewOrigins(documentBundle), window.location.origin),
    [channelId, documentBundle],
  );
  const selectedDevice = previewDevices.find(({ id }) => id === previewDevice) || previewDevices[0];

  useEffect(() => {
    const handleFullscreenChange = () => setIsFullscreen(document.fullscreenElement === previewPaneRef.current);
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, []);

  // Debounce edits. CSS-only edits restyle the live document; anything else
  // starts a new document revision.
  useEffect(() => {
    const timeout = window.setTimeout(() => {
      const previous = latestBundle.current;
      if (previous === bundle) return;
      latestBundle.current = bundle;
      if (!isSameDocument(previous, bundle)) {
        setDocumentBundle(bundle);
        reloadPreview();
      } else if (previous.styles !== bundle.styles) {
        dispatch({ type: 'restyle' });
        iframeRef.current?.contentWindow?.postMessage({ type: 'preview:update-styles', channelId, styles: bundle.styles } satisfies PreviewHostMessage, '*');
      }
    }, UPDATE_DELAY);
    return () => window.clearTimeout(timeout);
  }, [bundle, channelId, reloadPreview]);

  // A layout effect attaches the listener in the same commit that mounts the
  // iframe, before its document can post 'preview:ready'.
  useLayoutEffect(() => {
    // Each preview document asks for its bundle once. Project code can repeat
    // the request, so one frame gets an answer at most once a second: it
    // cannot make the app copy a large bundle in a tight loop, and a document
    // that reloads itself still renders. Reloads use a new frame anyway.
    let lastAnswer: { frame: Window | null; at: number } = { frame: null, at: 0 };
    const handleMessage = (event: MessageEvent<unknown>) => {
      const frameWindow = iframeRef.current?.contentWindow;
      const data = event.data;
      if (!frameWindow || event.source !== frameWindow || typeof data !== 'object' || data === null) return;
      const message = data as Record<string, unknown>;
      if (message.channelId !== channelId) return;
      if (message.type === 'preview:ready') {
        const now = Date.now();
        if (lastAnswer.frame === frameWindow && now - lastAnswer.at < 1000) return;
        lastAnswer = { frame: frameWindow, at: now };
        dispatch({ type: 'reset' });
        frameWindow.postMessage({ type: 'preview:render', channelId, bundle: latestBundle.current } satisfies PreviewHostMessage, '*');
      } else if (message.type === 'preview:rendered') {
        dispatch({ type: 'rendered' });
      } else if (message.type === 'preview:console') {
        dispatch({ type: 'console', entry: readConsoleEntry(message) });
      } else if (message.type === 'preview:network') {
        const entry = readNetworkEntry(message);
        if (entry) dispatch({ type: 'network', entry });
      } else if (message.type === 'preview:error') {
        dispatch({ type: 'error', diagnostic: readDiagnostic(message) });
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [channelId]);

  // The browser can still refuse, for example in an iframe without the
  // fullscreen permission, so a rejection is expected and ignored.
  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement === previewPaneRef.current) await document.exitFullscreen();
      else await previewPaneRef.current?.requestFullscreen();
    } catch (error) {
      console.warn('Full screen is not available here', error);
    }
  };

  const location = previewError?.line
    ? ` at ${previewError.line}${previewError.column ? `:${previewError.column}` : ''}`
    : '';

  const viewCounts: Record<DevtoolsView, number> = {
    console: consoleEntries.length,
    network: networkEntries.length,
    errors: diagnostics.length,
  };

  const resizeDevtools = (event: React.PointerEvent<HTMLDivElement>) => {
    if (isDevtoolsCollapsed) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const startY = event.clientY;
    const startHeight = devtoolsHeight;
    const handleMove = (moveEvent: PointerEvent) => {
      const maxHeight = Math.max(180, Math.floor((previewPaneRef.current?.clientHeight || 560) * 0.8));
      const nextHeight = Math.min(maxHeight, Math.max(118, startHeight + startY - moveEvent.clientY));
      setDevtoolsHeight(nextHeight);
    };
    const handleUp = () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp, { once: true });
  };

  const resizeDevtoolsWithKeyboard = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    event.preventDefault();
    const delta = event.key === 'ArrowUp' ? 20 : -20;
    setDevtoolsHeight((height) => Math.min(600, Math.max(118, height + delta)));
  };

  return (
    <PreviewPane ref={previewPaneRef} id='output' aria-label='Live preview'>
      <PreviewToolbar>
        <PreviewLabel>Preview</PreviewLabel>
        <PreviewAddressBar>
          <span title='localhost / preview'>localhost / preview</span>
        </PreviewAddressBar>
        <PreviewActions>
          {documentBundle.modules && (
            <PreviewModeBadge title='Running as ES modules: a JavaScript file uses import or export, so every JS file runs as a module with its own scope. Assign window.fn = fn to call a function from an inline HTML handler.'>
              ESM
            </PreviewModeBadge>
          )}
          <PreviewControlGroup role='group' aria-label='Preview device'>
            {previewDevices.map((device) => (
              <PreviewControlButton
                key={device.id}
                type='button'
                $active={previewDevice === device.id}
                aria-label={device.label}
                aria-pressed={previewDevice === device.id}
                title={device.label}
                onClick={() => setPreviewDevice(device.id)}>
                <Icon name={device.icon} size={15} />
              </PreviewControlButton>
            ))}
          </PreviewControlGroup>
          <PreviewStatus $status={status} aria-label={`Preview ${status}`}><span>{status}</span></PreviewStatus>
          <ReloadButton type='button' aria-label='Reload preview' title='Reload preview' onClick={() => reloadPreview()}>
            <Icon name='refresh' />
          </ReloadButton>
          {document.fullscreenEnabled && (
            <ReloadButton type='button' aria-label={isFullscreen ? 'Exit full screen' : 'Enter full screen'} title={isFullscreen ? 'Exit full screen' : 'Enter full screen'} onClick={() => void toggleFullscreen()}>
              <Icon name={isFullscreen ? 'fullscreen-exit' : 'fullscreen'} />
            </ReloadButton>
          )}
        </PreviewActions>
      </PreviewToolbar>
      {previewError && (
        <PreviewErrorBanner role='alert'>
          <strong>{previewError.category} error</strong>
          <span>{previewError.message}{location}</span>
        </PreviewErrorBanner>
      )}
      <PreviewViewport $constrained={Boolean(selectedDevice.width)}>
        <PreviewFrame
          key={revision}
          ref={iframeRef}
          $deviceWidth={selectedDevice.width}
          name='frontend-fun-preview'
          srcDoc={shell}
          title={`Live project preview - ${selectedDevice.label}`}
          sandbox='allow-scripts'
        />
      </PreviewViewport>
      <DevtoolsPanel $collapsed={isDevtoolsCollapsed} $height={devtoolsHeight} aria-label='Preview developer tools'>
        <DevtoolsResizeHandle
          $collapsed={isDevtoolsCollapsed}
          role='separator'
          aria-orientation='horizontal'
          aria-label='Resize preview console'
          aria-valuemin={118}
          aria-valuemax={600}
          aria-valuenow={devtoolsHeight}
          tabIndex={0}
          onPointerDown={resizeDevtools}
          onKeyDown={resizeDevtoolsWithKeyboard}
        />
        <DevtoolsHeader>
          <DevtoolsTabs role='tablist' aria-label='Preview logs'>
            {(['console', 'network', 'errors'] as DevtoolsView[]).map((view) => (
              <DevtoolsTab
                key={view}
                id={`devtools-tab-${view}`}
                type='button'
                role='tab'
                aria-controls={`devtools-panel-${view}`}
                aria-selected={activeDevtoolsView === view}
                $active={activeDevtoolsView === view}
                onClick={() => {
                  if (activeDevtoolsView === view && !isDevtoolsCollapsed) setIsDevtoolsCollapsed(true);
                  else {
                    setActiveDevtoolsView(view);
                    setIsDevtoolsCollapsed(false);
                  }
                }}>
                {view[0].toUpperCase() + view.slice(1)} {viewCounts[view] > 0 && `(${viewCounts[view]})`}
              </DevtoolsTab>
            ))}
          </DevtoolsTabs>
          <span>
            {!isDevtoolsCollapsed && <DevtoolsClear type='button' onClick={() => dispatch({ type: 'clear', view: activeDevtoolsView })}>Clear</DevtoolsClear>}
            <DevtoolsToggle
              type='button'
              $collapsed={isDevtoolsCollapsed}
              aria-expanded={!isDevtoolsCollapsed}
              aria-label={isDevtoolsCollapsed ? 'Expand preview console' : 'Collapse preview console'}
              title={isDevtoolsCollapsed ? 'Expand logs' : 'Collapse logs'}
              onClick={() => setIsDevtoolsCollapsed((collapsed) => !collapsed)}>
              <Icon name='chevron-down' size={16} />
            </DevtoolsToggle>
          </span>
        </DevtoolsHeader>
        {!isDevtoolsCollapsed && <DevtoolsContent
          id={`devtools-panel-${activeDevtoolsView}`}
          role='tabpanel'
          aria-labelledby={`devtools-tab-${activeDevtoolsView}`}>
          {activeDevtoolsView === 'console' && (consoleEntries.length > 0 ? (
            <ul>{consoleEntries.map((entry, index) => (
              <ConsoleRow key={`${entry.timestamp}-${index}`} $level={entry.level}>
                <time>{new Date(entry.timestamp).toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' })}</time>
                <ConsoleValues>{entry.values.map((value, valueIndex) => <ConsoleValue key={valueIndex} {...value} />)}</ConsoleValues>
              </ConsoleRow>
            ))}</ul>
          ) : <DevtoolsEmpty>Console output will appear here.</DevtoolsEmpty>)}
          {activeDevtoolsView === 'network' && (networkEntries.length > 0 ? (
            <ul>{networkEntries.map((entry) => (
              <NetworkRow key={entry.id} title={entry.message || entry.url}>
                <strong>{entry.method}</strong>
                <code>{entry.url}</code>
                <span data-state={entry.state}>{entry.status || (entry.state === 'pending' ? '...' : entry.state === 'success' ? 'loaded' : 'failed')}</span>
                <span>{entry.duration === undefined ? '-' : `${entry.duration} ms`}</span>
              </NetworkRow>
            ))}</ul>
          ) : <DevtoolsEmpty>Fetch, XHR, script, and stylesheet requests will appear here.</DevtoolsEmpty>)}
          {activeDevtoolsView === 'errors' && (diagnostics.length > 0 ? (
            <ul>{diagnostics.map((diagnostic, index) => (
              <ErrorRow key={`${diagnostic.message}-${index}`}>
                <strong>{diagnostic.category}</strong>{diagnostic.message}
                {(diagnostic.source || diagnostic.line) && <small>{diagnostic.source || 'Preview'}{diagnostic.line ? `:${diagnostic.line}${diagnostic.column ? `:${diagnostic.column}` : ''}` : ''}</small>}
              </ErrorRow>
            ))}</ul>
          ) : <DevtoolsEmpty>Runtime, syntax, network, and security errors will appear here.</DevtoolsEmpty>)}
        </DevtoolsContent>}
      </DevtoolsPanel>
    </PreviewPane>
  );
};

// Last line of defense: a render error in the preview must not replace the
// whole workbench, or a broken project would reopen into a crash on reload.
class PreviewBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error) {
    console.error('Preview error', error);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <PreviewCrash role='alert'>
        <p>The preview stopped working.</p>
        <button type='button' onClick={() => this.setState({ failed: false })}>Try again</button>
      </PreviewCrash>
    );
  }
}

const SafePreview = (props: { defaultDevtoolsCollapsed?: boolean }) => (
  <PreviewBoundary><Preview {...props} /></PreviewBoundary>
);

export default SafePreview;

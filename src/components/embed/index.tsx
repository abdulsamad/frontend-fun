import { KeyboardEvent, lazy, Suspense, useEffect, useState } from 'react';
import { atom, useSetAtom } from 'jotai';
import styled from 'styled-components';

import { projectDependenciesAtom, projectNameAtom, replaceProjectFilesAtom } from '../../state/projectAtoms';
import { fetchRemoteProject, projectShareUrl, readProjectIdFromUrl, RemoteProject } from '../../state/remoteProject';
import { PaneLoading } from '../../styles/GlobalContainer';
import { canHover } from '../../styles/interaction';

const Editor = lazy(() => import('../editor'));
const PreviewPane = lazy(() => import('../output'));

const NARROW = '(max-width: 720px)';

const EmbedFrame = styled.div`
  display: grid;
  grid-template-rows: 40px minmax(0, 1fr);
  block-size: 100dvh;
  inline-size: 100dvw;
  overflow: hidden;
  background: var(--workbench-canvas);
  color: var(--workbench-text);
`;

const EmbedHeader = styled.header`
  display: flex;
  align-items: center;
  gap: 8px;
  min-inline-size: 0;
  padding-inline: 12px 8px;
  border-block-end: 1px solid var(--workbench-border);
  font-size: 0.8125rem;

  strong {
    overflow: hidden;
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
`;

const EmbedTabs = styled.div`
  display: none;
  gap: 2px;
  margin-inline-start: 4px;

  @media ${NARROW} { display: flex; }
`;

const headerControl = `
  display: inline-flex;
  flex: none;
  align-items: center;
  min-block-size: 28px;
  padding-inline: 10px;
  border: 1px solid transparent;
  border-radius: 4px;
  background: transparent;
  color: var(--workbench-muted);
  cursor: pointer;
  font: inherit;
  font-size: 0.75rem;
  text-decoration: none;
  transition: background-color 150ms var(--ease-out), color 150ms var(--ease-out), transform 100ms var(--ease-out);

  ${canHover} {
    &:hover { background: var(--workbench-hover); color: var(--workbench-text); }
  }

  &:focus-visible { outline: 1px solid var(--workbench-focus); outline-offset: 1px; }
`;

const EmbedTab = styled.button`
  ${headerControl}
  &[aria-selected='true'] { background: var(--workbench-selected); color: var(--workbench-text); }
`;

const EmbedActions = styled.div`
  display: flex;
  gap: 6px;
  margin-inline-start: auto;
`;

// Press feedback for the discrete actions only, not the view tabs.
const pressable = '&:active { transform: scale(0.97); }';

const EmbedButton = styled.button`
  ${headerControl}
  ${pressable}
`;

const EmbedLink = styled.a`
  ${headerControl}
  ${pressable}
  border-color: var(--workbench-border);
  color: var(--workbench-text);

  .short { display: none; }

  @media ${NARROW} {
    .long { display: none; }
    .short { display: inline; }
  }
`;

const EmbedBody = styled.main`
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  min-block-size: 0;

  > section {
    display: flex;
    min-inline-size: 0;
    min-block-size: 0;
  }

  > section + section { border-inline-start: 1px solid var(--workbench-border); }

  @media ${NARROW} {
    grid-template-columns: minmax(0, 1fr);
    > section[data-active='false'] { display: none; }
    > section + section { border-inline-start: 0; }
  }
`;

const EmbedMessage = styled.p`
  margin: auto;
  padding: 24px;
  color: var(--workbench-muted);
  text-align: center;
`;

const showEmbedProjectAtom = atom(null, (_get, set, project: RemoteProject) => {
  set(replaceProjectFilesAtom, project.files);
  set(projectDependenciesAtom, project.dependencies);
  set(projectNameAtom, project.name);
});

type EmbedView = 'code' | 'preview';

type EmbedState =
  | { status: 'loading' }
  | { status: 'ready'; project: RemoteProject }
  | { status: 'error'; message: string };

// Renders a saved project for other sites to iframe. Visitors can edit, but
// nothing is persisted: there is no local project, autosave, or API link.
const EmbedWorkbench = () => {
  const projectId = readProjectIdFromUrl();
  const [state, setState] = useState<EmbedState>(() => (projectId
    ? { status: 'loading' }
    : { status: 'error', message: 'This embed link is missing a valid project ID.' }));
  const [view, setView] = useState<EmbedView>('preview');
  const showProject = useSetAtom(showEmbedProjectAtom);

  useEffect(() => {
    if (!projectId) return;
    let active = true;
    fetchRemoteProject(projectId)
      .then((project) => {
        if (!active) return;
        showProject(project);
        setState({ status: 'ready', project });
      })
      .catch((error: unknown) => {
        if (active) setState({ status: 'error', message: error instanceof Error ? error.message : 'This project could not be loaded.' });
      });
    return () => { active = false; };
  }, [projectId, showProject]);

  const tabs: Array<{ id: EmbedView; label: string }> = [{ id: 'code', label: 'Code' }, { id: 'preview', label: 'Preview' }];

  // Two tabs, so every arrow key moves to the other one.
  const handleTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const next: EmbedView = event.key === 'Home' ? 'code' : event.key === 'End' ? 'preview' : view === 'code' ? 'preview' : 'code';
    setView(next);
    document.getElementById(`embed-tab-${next}`)?.focus();
  };

  return (
    <EmbedFrame>
      <EmbedHeader>
        <strong>{state.status === 'ready' ? state.project.name : 'Frontend Fun'}</strong>
        {state.status === 'ready' && (
          <>
            <EmbedTabs role='tablist' aria-label='Embed views'>
              {tabs.map((tab) => (
                <EmbedTab
                  key={tab.id}
                  id={`embed-tab-${tab.id}`}
                  type='button'
                  role='tab'
                  aria-selected={view === tab.id}
                  aria-controls={`embed-${tab.id}`}
                  tabIndex={view === tab.id ? 0 : -1}
                  onKeyDown={handleTabKeyDown}
                  onClick={() => setView(tab.id)}>
                  {tab.label}
                </EmbedTab>
              ))}
            </EmbedTabs>
          </>
        )}
        {state.status === 'ready' && projectId && (
          <EmbedActions>
            <EmbedButton type='button' title='Restore the original code' onClick={() => showProject(state.project)}>Reset</EmbedButton>
            <EmbedLink href={projectShareUrl(projectId)} target='_blank' rel='noopener noreferrer' aria-label='Open in Frontend Fun'>
              <span className='long'>Open in Frontend Fun</span>
              <span className='short' aria-hidden='true'>Open</span>
            </EmbedLink>
          </EmbedActions>
        )}
      </EmbedHeader>
      {state.status === 'ready' ? (
        <EmbedBody>
          <section id='embed-code' data-active={view === 'code'} aria-label='Code'>
            <Suspense fallback={<PaneLoading role='status'>Loading editor...</PaneLoading>}><Editor /></Suspense>
          </section>
          <section id='embed-preview' data-active={view === 'preview'} aria-label='Preview'>
            <Suspense fallback={<PaneLoading role='status'>Loading preview...</PaneLoading>}><PreviewPane defaultDevtoolsCollapsed /></Suspense>
          </section>
        </EmbedBody>
      ) : (
        <EmbedMessage role={state.status === 'error' ? 'alert' : 'status'}>
          {state.status === 'error' ? state.message : 'Loading project...'}
        </EmbedMessage>
      )}
    </EmbedFrame>
  );
};

export default EmbedWorkbench;

import { FormEvent, MouseEvent, useReducer, useRef, useState } from 'react';
import { useAtomValue, useSetAtom, useStore } from 'jotai';
import { toast } from 'react-toastify';
import styled from 'styled-components';

import { DEFAULT_PROJECT_NAME, projectDependenciesAtom, projectFilesAtom, projectNameAtom, renameProjectAtom, resetProjectAtom } from '../../state/projectAtoms';
import {
  activeProjectIdAtom,
  byMostRecent,
  createProjectAtom,
  deleteProjectAtom,
  hasUnsavedChangesAtom,
  linkRemoteProjectAtom,
  openLocalProjectAtom,
  openRemoteProjectAtom,
  projectListAtom,
  projectRemoteAtom,
  refreshProjectListAtom,
} from '../../state/projectLibrary';
import { REMOTE_PROJECT_ID_PATTERN } from '../../state/projectStorage';
import { projectEmbedCode, projectShareUrl, saveRemoteProject, syncProjectUrl } from '../../state/remoteProject';
import { PROJECT_TEMPLATES, ProjectTemplate } from '../../state/templates';
import { defaultWorkbenchSettings, FONT_SIZES, WORKBENCH_THEMES, workbenchSettingsAtom } from '../../state/settings';
import { createZipBlob } from '../../utils/createZip';
import { WorkbenchTopBar } from '../../styles/GlobalContainer';
import { canHover, coarsePointer, pressFeedback } from '../../styles/interaction';
import { CompactMenuLabels, PopoverDetails, PopoverPanel } from '../../styles/Popover';
import Dependencies from '../dependencies';
import Icon from '../Icon';
import { DialogActions, DialogButton, DialogError, whenDialogHidden, WorkbenchDialog } from '../sidebar/Files';
import usePopoverDismiss from '../usePopoverDismiss';

const Identity = styled.div`
  display: flex;
  align-items: center;
  min-inline-size: 0;
  gap: 8px;
`;

const Brand = styled.span`
  color: var(--workbench-text);
  font-size: 0.75rem;
  font-weight: 650;
  white-space: nowrap;

  @media (max-width: 560px) { display: none; }
`;

const ProjectNameButton = styled.button`
  max-inline-size: min(260px, 30vw);
  min-block-size: 28px;
  padding-inline: 8px;
  overflow: hidden;
  border: 1px solid transparent;
  border-radius: 3px;
  background: transparent;
  color: var(--workbench-text);
  cursor: pointer;
  font-size: 0.75rem;
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;

  ${canHover} {
    &:hover { border-color: var(--workbench-border); background: var(--workbench-hover); }
  }

  @media (max-width: 560px) {
    max-inline-size: 18vw;
    padding-inline: 3px;
  }

  ${coarsePointer} { min-block-size: 36px; }
`;

const Controls = styled.div`
  display: flex;
  align-items: center;
  flex-shrink: 0;
  gap: 2px;
  min-inline-size: 0;
`;

const Menu = styled(PopoverDetails)`
  ${CompactMenuLabels}

  > summary {
    box-sizing: border-box;
    display: flex;
    align-items: center;
    justify-content: center;
    min-inline-size: 28px;
    block-size: 28px;
    padding-inline: 9px;
    border-radius: 3px;
    color: var(--workbench-muted);
    cursor: pointer;
    font-size: 0.75rem;
    line-height: 1;
    list-style: none;
    white-space: nowrap;
  }

  > summary::-webkit-details-marker { display: none; }

  ${canHover} {
    > summary:hover { background: var(--workbench-hover); color: var(--workbench-text); }
  }

  @media (max-width: 560px) {
    > summary { padding-inline: 6px; }
  }

  ${coarsePointer} {
    > summary { min-inline-size: 36px; block-size: 36px; }
  }
`;

const ProjectMenuPanel = styled(PopoverPanel).attrs({ $origin: 'top left' })`
  position: absolute;
  z-index: 30;
  inset-block-start: 34px;
  inset-inline-start: 0;
  display: grid;
  inline-size: 210px;
  padding: 5px;
  border: 1px solid var(--workbench-border);
  border-radius: 4px;
  background: var(--workbench-elevated);
  box-shadow: 0 12px 28px rgb(0 0 0 / 40%);

  button, label {
    display: flex;
    align-items: center;
    min-block-size: 30px;
    padding-inline: 9px;
    border: 0;
    border-radius: 3px;
    background: transparent;
    color: var(--workbench-text);
    cursor: pointer;
    font-size: 0.75rem;
    text-align: start;
  }

  button:hover, label:hover { background: var(--workbench-hover); }
  button:disabled { color: var(--workbench-muted); cursor: progress; }
  hr { inline-size: 100%; margin: 4px 0; border: 0; border-block-start: 1px solid var(--workbench-border); }
`;

const SettingsPanel = styled(PopoverPanel).attrs({ $origin: 'top right' })`
  position: absolute;
  z-index: 30;
  inset-block-start: 34px;
  inset-inline-end: 0;
  display: grid;
  gap: 10px;
  inline-size: 220px;
  padding: 12px;
  border: 1px solid var(--workbench-border);
  border-radius: 4px;
  background: var(--workbench-elevated);
  box-shadow: 0 12px 28px rgb(0 0 0 / 40%);

  label {
    display: grid;
    grid-template-columns: 1fr auto;
    align-items: center;
    gap: 10px;
    color: var(--workbench-text);
    font-size: 0.75rem;
  }

  select { max-inline-size: 120px; }

  /* On phones the panel spans the screen instead of hanging off the trigger. */
  @media (max-width: 560px) {
    position: fixed;
    inset-block-start: calc(var(--top-bar-height) + 2px);
    inset-inline: 8px;
    inline-size: auto;
  }
`;

const ShareButton = styled.button`
  /* Wide enough for "Saving..." so the top bar does not shift during a save. */
  min-inline-size: 82px;
  min-block-size: 28px;
  margin-inline-start: 6px;
  padding-inline: 14px;
  border: 1px solid color-mix(in srgb, var(--workbench-focus), #000 18%);
  border-radius: 3px;
  background: var(--workbench-focus);
  color: var(--workbench-on-accent);
  cursor: pointer;
  font-size: 0.75rem;
  font-weight: 600;
  ${pressFeedback}

  ${canHover} {
    &:hover:not(:disabled) { filter: brightness(1.12); }
  }

  &:disabled { opacity: 0.65; cursor: progress; }

  @media (max-width: 560px) {
    min-inline-size: 60px;
    margin-inline-start: 2px;
    padding-inline: 6px;
  }

  ${coarsePointer} { min-block-size: 36px; }
`;

const ResetButton = styled.button`
  min-block-size: 28px;
  margin-inline-start: 6px;
  padding-inline: 10px;
  border: 1px solid color-mix(in srgb, var(--workbench-danger), transparent 30%);
  border-radius: 3px;
  background: transparent;
  color: var(--workbench-danger);
  cursor: pointer;
  font-size: 0.75rem;
  font-weight: 500;
  ${pressFeedback}

  ${canHover} {
    &:hover { background: color-mix(in srgb, var(--workbench-danger), transparent 88%); }
  }

  @media (max-width: 560px) {
    margin-inline-start: 2px;
    padding-inline: 5px;
  }

  ${coarsePointer} { min-block-size: 36px; }
`;

const ProjectList = styled.ul`
  display: grid;
  gap: 2px;
  max-block-size: 260px;
  margin: 0;
  padding: 0;
  overflow: auto;
  list-style: none;

  li {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    border-radius: 3px;
  }

  li:hover, li:focus-within { background: var(--workbench-hover); }

  button {
    border: 0;
    background: transparent;
    color: var(--workbench-text);
    cursor: pointer;
    text-align: start;
  }

  li > button:first-child {
    display: grid;
    gap: 2px;
    min-inline-size: 0;
    padding: 7px 9px;
  }

  li > button:first-child span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  [aria-current='true'] span { font-weight: 600; }
  small { color: var(--workbench-muted); font-size: 0.6875rem; }

  li > button:last-child {
    padding: 7px 10px;
    color: var(--workbench-muted);
  }

  li > button:last-child:hover { color: var(--workbench-danger); }
`;

const TemplateList = styled.ul`
  display: grid;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;

  button {
    display: grid;
    gap: 3px;
    inline-size: 100%;
    padding: 9px 11px;
    border: 1px solid var(--workbench-border);
    border-radius: 4px;
    background: var(--workbench-editor);
    color: var(--workbench-text);
    cursor: pointer;
    text-align: start;
  }

  button:hover { border-color: var(--workbench-focus); }
  small { color: var(--workbench-muted); font-size: 0.6875rem; }
`;

type Dialog =
  | { kind: 'new-project' }
  | { kind: 'rename-project'; value: string; error: string }
  | { kind: 'open-project'; value: string; error: string }
  | { kind: 'reset-project' }
  | { kind: 'delete-project'; projectId: string; projectName: string }
  | { kind: 'replace-local-copy'; remoteId: string; projectId: string; projectName: string }
  | { kind: 'discard-changes'; proceed: () => void };

type DialogAction =
  | { type: 'open'; dialog: Dialog }
  | { type: 'change'; value: string }
  | { type: 'fail'; error: string }
  | { type: 'hidden' };

// One reducer owns which dialog is open and its form state.
const dialogReducer = (dialog: Dialog | null, action: DialogAction): Dialog | null => {
  switch (action.type) {
    case 'open':
      return action.dialog;
    case 'change':
      return dialog && 'value' in dialog ? { ...dialog, value: action.value } : dialog;
    case 'fail':
      return dialog && 'error' in dialog ? { ...dialog, error: action.error } : dialog;
    case 'hidden':
      return null;
  }
};

const errorMessage = (error: unknown, fallback: string) => (error instanceof Error ? error.message : fallback);

const relativeTime = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });

const formatEdited = (timestamp: number) => {
  const minutes = Math.round((timestamp - Date.now()) / 60_000);
  if (Math.abs(minutes) < 60) return `Edited ${relativeTime.format(minutes, 'minute')}`;
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 24) return `Edited ${relativeTime.format(hours, 'hour')}`;
  return `Edited ${relativeTime.format(Math.round(hours / 24), 'day')}`;
};

const copyText = async (value: string) => {
  if (window.isSecureContext && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(value);
      return true;
    } catch {
      // Fall back for browsers that lose clipboard permission after the save request.
    }
  }
  const textarea = document.createElement('textarea');
  textarea.value = value;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  try {
    return document.execCommand('copy');
  } finally {
    textarea.remove();
  }
};


const download = (blob: Blob, filename: string) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
};


const TopBar = () => {
  const projectName = useAtomValue(projectNameAtom);
  const projects = useAtomValue(projectListAtom);
  const activeProjectId = useAtomValue(activeProjectIdAtom);
  const settings = useAtomValue(workbenchSettingsAtom);
  const setSettings = useSetAtom(workbenchSettingsAtom);
  const renameProject = useSetAtom(renameProjectAtom);
  const resetProject = useSetAtom(resetProjectAtom);
  const createProject = useSetAtom(createProjectAtom);
  const openLocalProject = useSetAtom(openLocalProjectAtom);
  const openRemoteProject = useSetAtom(openRemoteProjectAtom);
  const deleteProject = useSetAtom(deleteProjectAtom);
  const linkRemoteProject = useSetAtom(linkRemoteProjectAtom);
  const refreshProjectList = useSetAtom(refreshProjectListAtom);
  const store = useStore();
  const menuRef = useRef<HTMLDetailsElement>(null);
  const settingsMenuRef = useRef<HTMLDetailsElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  // Where focus goes when the dialog closes. A menu item is hidden by then,
  // so dialogs opened from a menu return focus to the menu's summary.
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const [dialog, dispatchDialog] = useReducer(dialogReducer, null);
  const [isSaving, setIsSaving] = useState(false);
  const [isOpening, setIsOpening] = useState(false);
  const saveInFlight = useRef(false);

  usePopoverDismiss(menuRef);
  usePopoverDismiss(settingsMenuRef);

  const closeMenu = () => {
    if (menuRef.current) menuRef.current.open = false;
    if (settingsMenuRef.current) settingsMenuRef.current.open = false;
  };

  // Switching dialogs swaps the content of the one <dialog> element.
  const openDialog = (next: Dialog) => {
    if (!dialogRef.current?.open) {
      const active = document.activeElement;
      const menu = [menuRef.current, settingsMenuRef.current].find((details) => details?.contains(active));
      returnFocusRef.current = menu?.querySelector('summary') ?? (active instanceof HTMLElement ? active : null);
    }
    closeMenu();
    dispatchDialog({ type: 'open', dialog: next });
    if (!dialogRef.current?.open) dialogRef.current?.showModal();
  };

  // The content stays while the dialog fades out; whenDialogHidden clears it.
  const closeDialog = () => dialogRef.current?.close();

  const openProjectDialog = () => {
    openDialog({ kind: 'open-project', value: '', error: '' });
    void refreshProjectList();
  };

  // With auto-save off, replacing the open project would drop its unsaved
  // changes, so ask first. afterConfirm tells the action the dialog is gone.
  const replaceOpenProject = (action: (afterConfirm: boolean) => Promise<void>) => {
    if (!store.get(workbenchSettingsAtom).autoSave && store.get(hasUnsavedChangesAtom)) {
      openDialog({ kind: 'discard-changes', proceed: () => { closeDialog(); void action(true); } });
      return;
    }
    void action(false);
  };

  const createFromTemplate = (template: ProjectTemplate) => replaceOpenProject(async () => {
    closeDialog();
    try {
      await createProject({
        name: template.id === 'blank' ? DEFAULT_PROJECT_NAME : template.name,
        files: template.files,
        dependencies: template.dependencies,
        remote: null,
      });
      toast.success(`${template.name} project created.`);
    } catch (error) {
      toast.error(errorMessage(error, 'The project could not be created.'));
    }
  });

  const switchProject = (id: string) => {
    if (id === activeProjectId) {
      closeDialog();
      return;
    }
    replaceOpenProject(async () => {
      closeDialog();
      if (!await openLocalProject(id).catch(() => false)) toast.error('That project could not be opened.');
    });
  };

  const saveProject = async (showConfirmation = true) => {
    const projectId = store.get(activeProjectIdAtom);
    if (saveInFlight.current || !projectId) return null;
    saveInFlight.current = true;
    setIsSaving(true);
    try {
      const remote = await saveRemoteProject({
        filesData: store.get(projectFilesAtom),
        dependencies: store.get(projectDependenciesAtom),
        projectName: store.get(projectNameAtom),
      }, store.get(projectRemoteAtom));
      await linkRemoteProject({ projectId, remote });
      if (showConfirmation) toast.success('Project saved.');
      return remote.id;
    } catch (error) {
      toast.error(errorMessage(error, 'The project could not be saved.'));
      return null;
    } finally {
      saveInFlight.current = false;
      setIsSaving(false);
    }
  };

  // Saves first so the copied link always shows the current code.
  const copyProjectLink = async (kind: 'share' | 'embed') => {
    closeMenu();
    const id = await saveProject(false);
    if (!id) return;
    const text = kind === 'share' ? projectShareUrl(id) : projectEmbedCode(id, store.get(projectNameAtom));
    try {
      if (!await copyText(text)) throw new Error('Clipboard access was denied.');
      toast.success(kind === 'share' ? 'Share link copied.' : 'Embed code copied.');
    } catch {
      toast.error(kind === 'share'
        ? 'The project was saved. Copy the share link from the address bar.'
        : 'The project was saved, but the embed code could not be copied.');
    }
  };

  const confirmResetProject = (event: FormEvent) => {
    event.preventDefault();
    resetProject();
    store.set(projectRemoteAtom, null);
    syncProjectUrl(null);
    closeDialog();
    toast.success('Project reset.');
  };

  const confirmRenameProject = (event: FormEvent) => {
    event.preventDefault();
    if (dialog?.kind !== 'rename-project') return;
    if (!renameProject(dialog.value)) {
      dispatchDialog({ type: 'fail', error: 'Enter a project name between 1 and 60 characters.' });
      return;
    }
    closeDialog();
  };

  // Loads the latest saved version. Errors show inline in the Open dialog
  // while it is up, and as a toast once another dialog replaced it.
  const openSavedVersion = (remoteId: string, inline: boolean) => replaceOpenProject(async (afterConfirm) => {
    setIsOpening(true);
    try {
      await openRemoteProject({ remoteId, refresh: true });
      closeDialog();
      toast.success('Project opened.');
    } catch (error) {
      const message = errorMessage(error, 'The project could not be opened.');
      if (inline && !afterConfirm) {
        dispatchDialog({ type: 'fail', error: message });
      } else {
        closeDialog();
        toast.error(message);
      }
    } finally {
      setIsOpening(false);
    }
  });

  const confirmOpenRemoteProject = (event: FormEvent) => {
    event.preventDefault();
    if (dialog?.kind !== 'open-project') return;
    const remoteId = dialog.value.trim();
    if (!REMOTE_PROJECT_ID_PATTERN.test(remoteId)) {
      dispatchDialog({ type: 'fail', error: 'Enter a valid 32-character Project ID.' });
      return;
    }
    // Loading the saved version overwrites a local copy linked to it, which
    // may hold edits that never reached the server, so ask first.
    const localCopy = projects.find((project) => project.remoteId === remoteId);
    if (localCopy) {
      openDialog({ kind: 'replace-local-copy', remoteId, projectId: localCopy.id, projectName: localCopy.name });
      return;
    }
    openSavedVersion(remoteId, true);
  };

  const confirmDeleteProject = async (event: FormEvent) => {
    event.preventDefault();
    if (dialog?.kind !== 'delete-project') return;
    closeDialog();
    try {
      await deleteProject(dialog.projectId);
      toast.success('Project deleted.');
    } catch (error) {
      toast.error(errorMessage(error, 'The project could not be deleted.'));
    }
  };

  const exportZip = () => {
    closeMenu();
    const files = store.get(projectFilesAtom);
    const filename = `${projectName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'frontend-fun'}.zip`;
    download(createZipBlob(files), filename);
    toast.success('Project ZIP exported.');
  };

  const closeDialogOnBackdrop = (event: MouseEvent<HTMLDialogElement>) => {
    if (event.target === event.currentTarget) closeDialog();
  };

  const cancelButton = <DialogButton type='button' onClick={closeDialog}>Cancel</DialogButton>;

  return (
    <>
      <WorkbenchTopBar>
        <Identity>
          <Brand>Frontend Fun</Brand>
          <ProjectNameButton type='button' title='Rename project' onClick={() => openDialog({ kind: 'rename-project', value: projectName, error: '' })}>{projectName}</ProjectNameButton>
          <Menu ref={menuRef}>
            <summary>Project</summary>
            <ProjectMenuPanel>
              <button type='button' onClick={() => openDialog({ kind: 'new-project' })}>New project...</button>
              <button type='button' onClick={openProjectDialog}>Open project...</button>
              <button type='button' onClick={() => openDialog({ kind: 'rename-project', value: projectName, error: '' })}>Rename project</button>
              <hr />
              <button type='button' disabled={isSaving} onClick={() => { closeMenu(); void saveProject(); }}>{isSaving ? 'Saving...' : 'Save'}</button>
              <button type='button' disabled={isSaving} onClick={() => void copyProjectLink('share')}>Copy share link</button>
              <button type='button' disabled={isSaving} onClick={() => void copyProjectLink('embed')}>Copy embed code</button>
              <button type='button' onClick={exportZip}>Export ZIP</button>
              <hr />
              <button type='button' disabled={!activeProjectId} onClick={() => activeProjectId && openDialog({ kind: 'delete-project', projectId: activeProjectId, projectName })}>Delete project</button>
            </ProjectMenuPanel>
          </Menu>
        </Identity>
        <Controls>
          <Dependencies />
          <Menu ref={settingsMenuRef}>
            <summary title='Settings'><span className='full-label'>Settings</span><span className='compact-label'><Icon name='settings' size={16} /></span></summary>
            <SettingsPanel>
              <label>Theme<select value={settings.theme} onChange={(event) => setSettings((current) => ({ ...current, theme: event.target.value as typeof current.theme }))}>
                {WORKBENCH_THEMES.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
              </select></label>
              <label>Font size<select value={settings.fontSize} onChange={(event) => setSettings((current) => ({ ...current, fontSize: Number(event.target.value) }))}>
                {FONT_SIZES.map((size) => <option key={size} value={size}>{size}px</option>)}
              </select></label>
              <label>Word wrap<input type='checkbox' checked={settings.wordWrap} onChange={(event) => setSettings((current) => ({ ...current, wordWrap: event.target.checked }))} /></label>
              <label>Show terminal<input type='checkbox' checked={settings.showTerminal} onChange={(event) => setSettings((current) => ({ ...current, showTerminal: event.target.checked }))} /></label>
              <label>Auto-save<input type='checkbox' checked={settings.autoSave} onChange={(event) => setSettings((current) => ({ ...current, autoSave: event.target.checked }))} /></label>
              <DialogButton type='button' onClick={() => setSettings(defaultWorkbenchSettings)}>Reset settings</DialogButton>
            </SettingsPanel>
          </Menu>
          <ResetButton type='button' onClick={() => openDialog({ kind: 'reset-project' })}>Reset</ResetButton>
          <ShareButton type='button' disabled={isSaving} onClick={() => void copyProjectLink('share')}>{isSaving ? 'Saving...' : 'Share'}</ShareButton>
        </Controls>
      </WorkbenchTopBar>

      <WorkbenchDialog
        ref={dialogRef}
        onClick={closeDialogOnBackdrop}
        onClose={() => returnFocusRef.current?.focus()}
        {...whenDialogHidden(() => dispatchDialog({ type: 'hidden' }))}>
        {dialog?.kind === 'new-project' && (
          <form method='dialog'>
            <h2>New project</h2>
            <TemplateList aria-label='Project templates'>
              {PROJECT_TEMPLATES.map((template) => (
                <li key={template.id}>
                  <button type='button' onClick={() => createFromTemplate(template)}>
                    <strong>{template.name}</strong>
                    <small>{template.description}</small>
                  </button>
                </li>
              ))}
            </TemplateList>
            <DialogActions>{cancelButton}</DialogActions>
          </form>
        )}
        {dialog?.kind === 'reset-project' && (
          <form onSubmit={confirmResetProject}>
            <h2>Reset this project?</h2><p>This clears every file, removes dependencies, and disconnects the saved project. This cannot be undone.</p>
            <DialogActions>{cancelButton}<DialogButton $danger type='submit'>Reset project</DialogButton></DialogActions>
          </form>
        )}
        {dialog?.kind === 'rename-project' && (
          <form onSubmit={confirmRenameProject}>
            <h2>Rename project</h2><label htmlFor='project-name'>Project name<input id='project-name' autoFocus value={dialog.value} onChange={(event) => dispatchDialog({ type: 'change', value: event.target.value })} /></label>
            {dialog.error && <DialogError role='alert'>{dialog.error}</DialogError>}
            <DialogActions>{cancelButton}<DialogButton $primary type='submit'>Rename project</DialogButton></DialogActions>
          </form>
        )}
        {dialog?.kind === 'open-project' && (
          <form onSubmit={confirmOpenRemoteProject}>
            <h2>Open project</h2>
            <ProjectList aria-label='Projects in this browser'>
              {[...projects].sort(byMostRecent).map((project) => (
                <li key={project.id}>
                  <button type='button' aria-current={project.id === activeProjectId ? 'true' : undefined} onClick={() => switchProject(project.id)}>
                    <span>{project.name}</span>
                    <small>{project.id === activeProjectId ? 'Open now' : formatEdited(project.updatedAt)}</small>
                  </button>
                  <button type='button' aria-label={`Delete ${project.name}`} title={`Delete ${project.name}`} onClick={() => openDialog({ kind: 'delete-project', projectId: project.id, projectName: project.name })}>
                    <Icon name='delete' size={14} />
                  </button>
                </li>
              ))}
            </ProjectList>
            <label htmlFor='project-id'>Open a saved project by ID<input id='project-id' value={dialog.value} onChange={(event) => dispatchDialog({ type: 'change', value: event.target.value })} placeholder='32-character Project ID' /></label>
            {dialog.error && <DialogError role='alert'>{dialog.error}</DialogError>}
            <DialogActions>{cancelButton}<DialogButton $primary type='submit' disabled={isOpening}>{isOpening ? 'Opening...' : 'Open by ID'}</DialogButton></DialogActions>
          </form>
        )}
        {dialog?.kind === 'delete-project' && (
          <form onSubmit={(event) => void confirmDeleteProject(event)}>
            <h2>Delete {dialog.projectName}?</h2><p>This removes the project from this browser. Share links to a saved copy keep working.</p>
            <DialogActions>{cancelButton}<DialogButton $danger type='submit'>Delete project</DialogButton></DialogActions>
          </form>
        )}
        {dialog?.kind === 'replace-local-copy' && (
          <form onSubmit={(event) => { event.preventDefault(); openSavedVersion(dialog.remoteId, false); }}>
            <h2>{dialog.projectName} is already in this browser</h2>
            <p>Open your local copy, or replace it with the saved version. Replacing it loses edits that were not saved to the server.</p>
            <DialogActions>
              <DialogButton type='button' onClick={() => switchProject(dialog.projectId)}>Open local copy</DialogButton>
              <DialogButton $danger type='submit' disabled={isOpening}>{isOpening ? 'Opening...' : 'Replace with saved version'}</DialogButton>
            </DialogActions>
          </form>
        )}
        {dialog?.kind === 'discard-changes' && (
          <form onSubmit={(event) => { event.preventDefault(); dialog.proceed(); }}>
            <h2>Discard unsaved changes?</h2><p>Auto-save is off, so changes to {projectName} since it was last saved will be lost.</p>
            <DialogActions>{cancelButton}<DialogButton $danger type='submit'>Discard changes</DialogButton></DialogActions>
          </form>
        )}
      </WorkbenchDialog>
    </>
  );
};

export default TopBar;

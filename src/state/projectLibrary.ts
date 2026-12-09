import { atom, Getter, Setter } from 'jotai';

import { defaultFilesData } from './data';
import {
  DEFAULT_PROJECT_NAME,
  projectDependenciesAtom,
  projectFilesAtom,
  projectHydratedAtom,
  projectNameAtom,
  replaceProjectFilesAtom,
} from './projectAtoms';
import {
  deleteProject,
  ProjectContent,
  ProjectSummary,
  readActiveProjectId,
  readLegacyProject,
  readProject,
  readProjectIndex,
  RemoteLink,
  StoredProject,
  writeActiveProjectId,
  writeProject,
} from './projectStorage';
import { fetchRemoteProject, readProjectIdFromUrl, syncProjectUrl } from './remoteProject';

export const activeProjectIdAtom = atom<string | null>(null);
export const projectListAtom = atom<ProjectSummary[]>([]);
// API link of the open project. Replaces the old global localStorage keys.
export const projectRemoteAtom = atom<RemoteLink | null>(null);

interface ProjectSnapshot {
  name: string;
  files: StoredProject['files'];
  dependencies: StoredProject['dependencies'];
  remote: RemoteLink | null;
}

const currentSnapshot = (get: Getter): ProjectSnapshot => ({
  name: get(projectNameAtom),
  files: get(projectFilesAtom),
  dependencies: get(projectDependenciesAtom),
  remote: get(projectRemoteAtom),
});

// State updates always create new values, so comparing references is enough.
const sameSnapshot = (left: ProjectSnapshot, right: ProjectSnapshot) =>
  left.name === right.name && left.files === right.files &&
  left.dependencies === right.dependencies && left.remote === right.remote;

// The values last read from or written to storage.
const savedSnapshotAtom = atom<ProjectSnapshot | null>(null);

// The content of the last failed local save, for example with a full or
// unavailable database. Auto-save does not retry the same content, which
// would loop; the next edit tries again.
const failedSnapshotAtom = atom<ProjectSnapshot | null>(null);

export const hasUnsavedChangesAtom = atom((get) => {
  const saved = get(savedSnapshotAtom);
  return !saved || !sameSnapshot(saved, currentSnapshot(get));
});

export const localSaveFailedAtom = atom((get) => {
  const failed = get(failedSnapshotAtom);
  return failed !== null && sameSnapshot(failed, currentSnapshot(get));
});

export const byMostRecent = (left: ProjectSummary, right: ProjectSummary) => right.updatedAt - left.updatedAt;

export const blankProject = (): ProjectContent => ({
  name: DEFAULT_PROJECT_NAME,
  files: defaultFilesData,
  dependencies: [],
  remote: null,
});

const showProject = async (get: Getter, set: Setter, project: StoredProject) => {
  set(replaceProjectFilesAtom, project.files);
  set(projectDependenciesAtom, project.dependencies);
  set(projectNameAtom, project.name);
  set(projectRemoteAtom, project.remote);
  set(activeProjectIdAtom, project.id);
  set(savedSnapshotAtom, currentSnapshot(get));
  set(failedSnapshotAtom, null);
  syncProjectUrl(project.remote?.id ?? null);
  // Only decides which project opens next time, so a failure is not fatal.
  await writeActiveProjectId(project.id).catch((error: unknown) => console.warn('Failed to remember the open project', error));
};

// Saves the open project and its entry in the project list. Returns false
// when the save failed, null when there is no project to save.
export const persistActiveProjectAtom = atom(null, async (get, set) => {
  const id = get(activeProjectIdAtom);
  if (!id) return null;
  const snapshot = currentSnapshot(get);
  set(savedSnapshotAtom, snapshot);
  try {
    const index = await writeProject({ id, ...snapshot, updatedAt: Date.now() });
    set(failedSnapshotAtom, null);
    // The list feeds the top bar. Only its name and link show there (the
    // Open dialog refreshes edit times), so skip updates on plain edits.
    const listed = get(projectListAtom).find((entry) => entry.id === id);
    const saved = index.find((entry) => entry.id === id);
    if (!listed || listed.name !== saved?.name || listed.remoteId !== saved?.remoteId) set(projectListAtom, index);
    return true;
  } catch (error) {
    if (get(savedSnapshotAtom) === snapshot) set(savedSnapshotAtom, null);
    set(failedSnapshotAtom, snapshot);
    console.error('Failed to save the project locally', error);
    return false;
  }
});

// Records an API save. The request can finish after the user switched
// projects, so the link (and its edit token) goes to the project that was
// saved. It is written right away, even with auto-save off, so the edit
// token is never lost.
export const linkRemoteProjectAtom = atom(null, async (get, set, { projectId, remote }: { projectId: string; remote: RemoteLink }) => {
  if (get(activeProjectIdAtom) === projectId) {
    set(projectRemoteAtom, remote);
    syncProjectUrl(remote.id);
    await set(persistActiveProjectAtom);
    return;
  }
  const project = await readProject(projectId);
  if (project) set(projectListAtom, await writeProject({ ...project, remote }));
});

export const openLocalProjectAtom = atom(null, async (get, set, id: string) => {
  const project = await readProject(id);
  if (!project) return false;
  await showProject(get, set, project);
  return true;
});

// The project opens even when it cannot be stored (storage blocked or
// full). It then counts as unsaved, so auto-save retries and warns.
export const createProjectAtom = atom(null, async (get, set, content: ProjectContent) => {
  const project: StoredProject = { ...content, id: crypto.randomUUID(), updatedAt: Date.now() };
  let stored = true;
  try {
    set(projectListAtom, await writeProject(project));
  } catch (error) {
    stored = false;
    console.error('Failed to save the new project locally', error);
  }
  await showProject(get, set, project);
  if (!stored) set(savedSnapshotAtom, null);
});

// Deleting the open project opens the most recent remaining one, or a new
// blank project when none are left.
export const deleteProjectAtom = atom(null, async (get, set, id: string) => {
  const index = await deleteProject(id);
  set(projectListAtom, index);
  if (id !== get(activeProjectIdAtom)) return;
  for (const summary of [...index].sort(byMostRecent)) {
    if (await set(openLocalProjectAtom, summary.id)) return;
  }
  await set(createProjectAtom, blankProject());
});

// Picks up projects created in other tabs.
export const refreshProjectListAtom = atom(null, async (_get, set) => {
  set(projectListAtom, await readProjectIndex());
});

// Opens a project saved with the API without overwriting the open project.
// A local copy linked to it is reused so its local edits survive; refresh
// replaces that copy's content with the latest saved version.
export const openRemoteProjectAtom = atom(null, async (_get, set, { remoteId, refresh }: { remoteId: string; refresh: boolean }) => {
  // Without storage there are no local copies; the project still opens.
  const index = await readProjectIndex().catch((): ProjectSummary[] => []);
  const localCopy = index.find((entry) => entry.remoteId === remoteId);
  if (localCopy && !refresh && await set(openLocalProjectAtom, localCopy.id)) return;

  const remote = await fetchRemoteProject(remoteId);
  const existing = localCopy ? await readProject(localCopy.id) : null;
  const content: ProjectContent = {
    name: remote.name,
    files: remote.files,
    dependencies: remote.dependencies,
    remote: { id: remoteId, version: remote.version, editToken: existing?.remote?.editToken ?? null },
  };
  if (!existing) {
    await set(createProjectAtom, content);
    return;
  }
  const project = { ...existing, ...content, updatedAt: Date.now() };
  set(projectListAtom, await writeProject(project));
  await set(openLocalProjectAtom, project.id);
});

const hydrationStartedAtom = atom(false);

export type SharedLinkResult = { status: 'none' } | { status: 'opened' } | { status: 'failed'; message: string };

// Opens the last open project (upgrading the old single-project data on
// first run), then the ?project= share link if there is one. A blank project
// is created only when neither opened, so a first visit from a share link
// does not leave an empty extra project behind.
export const hydrateProjectsAtom = atom(null, async (get, set): Promise<SharedLinkResult> => {
  if (get(hydrationStartedAtom)) return { status: 'none' };
  set(hydrationStartedAtom, true);
  // Read before opening a project, which rewrites the address bar.
  const sharedId = readProjectIdFromUrl();
  try {
    const index = await readProjectIndex();
    set(projectListAtom, index);
    const candidates = [await readActiveProjectId(), ...[...index].sort(byMostRecent).map(({ id }) => id)];
    for (const id of candidates) {
      if (id && await set(openLocalProjectAtom, id)) break;
    }
    if (!get(activeProjectIdAtom) && index.length === 0) {
      const legacy = await readLegacyProject(DEFAULT_PROJECT_NAME);
      if (legacy) await set(createProjectAtom, legacy);
    }
  } catch (error) {
    // Storage can be blocked entirely. A share link still opens below.
    console.error('Failed to load local projects', error);
  }
  // Auto-save starts now, so edits made while a share link loads are kept.
  set(projectHydratedAtom, true);

  let shared: SharedLinkResult = { status: 'none' };
  if (sharedId && get(projectRemoteAtom)?.id !== sharedId) {
    try {
      await set(openRemoteProjectAtom, { remoteId: sharedId, refresh: false });
      shared = { status: 'opened' };
    } catch (error) {
      shared = { status: 'failed', message: error instanceof Error ? error.message : 'The shared project could not be opened.' };
    }
  }
  if (!get(activeProjectIdAtom)) await set(createProjectAtom, blankProject());
  return shared;
});

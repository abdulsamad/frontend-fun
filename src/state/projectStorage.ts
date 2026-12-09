import localforage from 'localforage';

import { PreviewDependency, ProjectFile } from './types';
import { isValidProjectName, validateDependencies, validateFiles } from './validation';

// Local projects live in IndexedDB:
//   projects          -> ProjectSummary[] (the index)
//   project:<id>      -> StoredProject
//   activeProjectId   -> id of the project open in the workbench

export const REMOTE_PROJECT_ID_PATTERN = /^[a-f0-9]{32}$/i;
export const PROJECT_EDIT_TOKEN_PATTERN = /^[a-f0-9]{64}$/i;

// Link to a project saved with the API. editToken is null when this browser
// only has read access (for example, a project opened from a share link).
export interface RemoteLink {
  id: string;
  version: string | null;
  editToken: string | null;
}

export interface StoredProject {
  id: string;
  name: string;
  files: ProjectFile[];
  dependencies: PreviewDependency[];
  remote: RemoteLink | null;
  updatedAt: number;
}

export interface ProjectSummary {
  id: string;
  name: string;
  updatedAt: number;
  remoteId: string | null;
}

export type ProjectContent = Pick<StoredProject, 'name' | 'files' | 'dependencies' | 'remote'>;

const INDEX_KEY = 'projects';
const ACTIVE_KEY = 'activeProjectId';
const recordKey = (id: string) => `project:${id}`;

export const parseRemoteLink = (value: unknown): RemoteLink | null => {
  if (!value || typeof value !== 'object') return null;
  const { id, version, editToken } = value as Record<string, unknown>;
  if (typeof id !== 'string' || !REMOTE_PROJECT_ID_PATTERN.test(id)) return null;
  return {
    id,
    version: typeof version === 'string' && version ? version : null,
    editToken: typeof editToken === 'string' && PROJECT_EDIT_TOKEN_PATTERN.test(editToken) ? editToken.toLowerCase() : null,
  };
};

const parseProject = (value: unknown): StoredProject | null => {
  if (!value || typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  const files = validateFiles(record.files);
  const dependencies = validateDependencies(record.dependencies);
  if (typeof record.id !== 'string' || !files || !dependencies || !isValidProjectName(record.name)) return null;
  return {
    id: record.id,
    name: record.name,
    files,
    dependencies,
    remote: parseRemoteLink(record.remote),
    updatedAt: typeof record.updatedAt === 'number' ? record.updatedAt : 0,
  };
};

const isSummary = (value: unknown): value is ProjectSummary => {
  if (!value || typeof value !== 'object') return false;
  const summary = value as ProjectSummary;
  return typeof summary.id === 'string' && isValidProjectName(summary.name) && typeof summary.updatedAt === 'number' &&
    (summary.remoteId === null || (typeof summary.remoteId === 'string' && REMOTE_PROJECT_ID_PATTERN.test(summary.remoteId)));
};

const toSummary = ({ id, name, updatedAt, remote }: StoredProject): ProjectSummary => ({ id, name, updatedAt, remoteId: remote?.id ?? null });

export const readProjectIndex = async () => {
  const value = await localforage.getItem<unknown>(INDEX_KEY);
  return Array.isArray(value) ? value.filter(isSummary) : [];
};

export const readProject = async (id: string) => parseProject(await localforage.getItem<unknown>(recordKey(id)));

export const readActiveProjectId = async () => {
  const id = await localforage.getItem<unknown>(ACTIVE_KEY);
  return typeof id === 'string' ? id : null;
};

export const writeActiveProjectId = (id: string) => localforage.setItem(ACTIVE_KEY, id);

// Index updates are read-modify-write, so they run one at a time. Reading the
// stored index each time also keeps projects that another tab added.
let indexUpdate: Promise<ProjectSummary[]> = Promise.resolve([]);
const updateIndex = (update: (index: ProjectSummary[]) => ProjectSummary[]) => {
  indexUpdate = indexUpdate.catch(() => []).then(async () => {
    const next = update(await readProjectIndex());
    await localforage.setItem(INDEX_KEY, next);
    return next;
  });
  return indexUpdate;
};

// Saves a project and its index entry. Returns the updated index.
export const writeProject = async (project: StoredProject) => {
  await localforage.setItem(recordKey(project.id), project);
  const summary = toSummary(project);
  return updateIndex((index) => index.some(({ id }) => id === project.id)
    ? index.map((entry) => entry.id === project.id ? summary : entry)
    : [...index, summary]);
};

// Removes the index entry before the record, so an interruption leaves an
// unlisted record rather than a listed project that cannot open.
export const deleteProject = async (id: string) => {
  const index = await updateIndex((current) => current.filter((entry) => entry.id !== id));
  await localforage.removeItem(recordKey(id));
  return index;
};

// Before multiple projects, one project lived in the filesData, dependencies,
// and projectName keys, with its API link in localStorage. These keys are
// read but never changed, so rolling back to the old build still works.
export const readLegacyProject = async (defaultName: string): Promise<ProjectContent | null> => {
  const [files, dependencies, name] = await Promise.all([
    localforage.getItem<unknown>('filesData'),
    localforage.getItem<unknown>('dependencies'),
    localforage.getItem<unknown>('projectName'),
  ]);
  const validFiles = validateFiles(files);
  if (!validFiles) return null;
  return {
    name: isValidProjectName(name) ? name.trim() : defaultName,
    files: validFiles,
    dependencies: validateDependencies(dependencies) || [],
    remote: parseRemoteLink({
      id: localStorage.getItem('id'),
      version: localStorage.getItem('projectVersion'),
      editToken: localStorage.getItem('projectEditToken'),
    }),
  };
};

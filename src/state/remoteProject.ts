import { FilesPayload, FilesResponse, MAX_PROJECT_SIZE } from '../shared/filesContract';
import { DEFAULT_PROJECT_NAME } from './projectAtoms';
import { parseRemoteLink, REMOTE_PROJECT_ID_PATTERN, RemoteLink } from './projectStorage';
import { PreviewDependency, ProjectFile } from './types';
import { isValidProjectName, validateDependencies, validateFiles } from './validation';

const API_HEADERS = { Accept: 'application/json', 'X-Frontend-Fun-Request': '1' };

export interface RemoteProject {
  name: string;
  files: ProjectFile[];
  dependencies: PreviewDependency[];
  version: string;
}

const readApiResponse = async (response: Response) => {
  const responseText = await response.text();
  try {
    return JSON.parse(responseText) as FilesResponse;
  } catch {
    throw new Error(response.status === 404 || response.headers.get('Content-Type')?.includes('text/html')
      ? 'The project API is unavailable. Use the Pages development server for Save and Share.'
      : `The project service returned an invalid response (${response.status}).`);
  }
};

const requestProject = (id: string) => fetch(`/api/getFilesData?id=${encodeURIComponent(id)}`, {
  headers: API_HEADERS,
  credentials: 'same-origin',
  cache: 'no-store',
});

export const fetchRemoteProject = async (id: string): Promise<RemoteProject> => {
  const response = await requestProject(id);
  const data = await readApiResponse(response);
  if (!response.ok) throw new Error(data.err || 'Project not found.');
  const files = validateFiles(data.filesData);
  const dependencies = validateDependencies(data.dependencies);
  if (!files || !dependencies || !data.version) throw new Error(data.err || 'Project not found.');
  return {
    name: isValidProjectName(data.projectName) ? data.projectName : DEFAULT_PROJECT_NAME,
    files,
    dependencies,
    version: data.version,
  };
};

// Updates the linked project when this browser holds its edit token.
// Otherwise saves a new project, which returns a new edit token.
export const saveRemoteProject = async (payload: FilesPayload, link: RemoteLink | null): Promise<RemoteLink> => {
  const serialized = JSON.stringify(payload);
  if (new TextEncoder().encode(serialized).byteLength > MAX_PROJECT_SIZE) {
    throw new Error('This project is larger than the 5 MiB remote save limit.');
  }

  let target = link?.editToken ? link : null;
  if (target && !target.version) {
    const existing = await requestProject(target.id);
    const existingData = await readApiResponse(existing);
    target = existing.ok && existingData.version ? { ...target, version: existingData.version } : null;
  }

  const response = await fetch(target ? `/api/saveFilesData?id=${encodeURIComponent(target.id)}` : '/api/saveFilesData', {
    method: 'POST',
    headers: target
      ? { ...API_HEADERS, 'Content-Type': 'application/json', 'If-Match': target.version!, Authorization: `Bearer ${target.editToken}` }
      : { ...API_HEADERS, 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    cache: 'no-store',
    body: serialized,
  });
  const data = await readApiResponse(response);
  if (!response.ok || !data.id || !data.version) {
    if (response.status === 409) throw new Error('This project changed elsewhere. Open it again before saving.');
    throw new Error(data.err || 'The project could not be saved.');
  }
  // The link is stored and put in the address bar, so check it like stored data.
  const saved = parseRemoteLink({ id: data.id, version: data.version, editToken: target ? target.editToken : data.editToken });
  if (!saved?.version) throw new Error('The project service returned an invalid response.');
  if (!saved.editToken) throw new Error('The project was saved without a valid ownership token.');
  return saved;
};

export const readProjectIdFromUrl = () => {
  const id = new URL(window.location.href).searchParams.get('project');
  return id && REMOTE_PROJECT_ID_PATTERN.test(id) ? id : null;
};

export const projectShareUrl = (id: string) => {
  const url = new URL(window.location.pathname, window.location.origin);
  url.searchParams.set('project', id);
  return url.toString();
};

// ?project=<id>&embed renders a minimal playground for other sites to
// iframe. Edits there are never saved.
export const isEmbedUrl = () => new URL(window.location.href).searchParams.has('embed');

const escapeAttribute = (value: string) => value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

export const projectEmbedCode = (id: string, name: string) => {
  const src = `${projectShareUrl(id)}&embed`;
  return `<iframe src="${escapeAttribute(src)}" title="${escapeAttribute(name)} - Frontend Fun" width="100%" height="480" style="border: 0; border-radius: 8px;" loading="lazy" allow="clipboard-write; fullscreen"></iframe>`;
};

// Keeps ?project= in the address bar in step with the open project.
export const syncProjectUrl = (remoteId: string | null) => {
  const url = new URL(window.location.href);
  if (remoteId) url.searchParams.set('project', remoteId);
  else url.searchParams.delete('project');
  window.history.replaceState({}, '', url);
};

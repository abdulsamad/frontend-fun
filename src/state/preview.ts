import { atom } from 'jotai';

// Each revision is a fresh preview document. Bumping it remounts the preview
// iframe, so any part of the workbench can reload the preview.
export const previewRevisionAtom = atom(0);

export const reloadPreviewAtom = atom(null, (get, set) => {
  set(previewRevisionAtom, get(previewRevisionAtom) + 1);
});

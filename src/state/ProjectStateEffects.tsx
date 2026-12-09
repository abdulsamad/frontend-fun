import { useEffect, useRef } from 'react';
import { useAtomValue, useSetAtom } from 'jotai';
import { toast } from 'react-toastify';

import { projectHydratedAtom } from './projectAtoms';
import { hasUnsavedChangesAtom, hydrateProjectsAtom, localSaveFailedAtom, persistActiveProjectAtom } from './projectLibrary';
import { workbenchSettingsAtom } from './settings';

const ProjectStateEffects = () => {
  const hydrated = useAtomValue(projectHydratedAtom);
  const unsaved = useAtomValue(hasUnsavedChangesAtom);
  const saveFailed = useAtomValue(localSaveFailedAtom);
  const autoSave = useAtomValue(workbenchSettingsAtom).autoSave;
  const hydrate = useSetAtom(hydrateProjectsAtom);
  const persist = useSetAtom(persistActiveProjectAtom);
  // Warn once per run of failed saves, not on every keystroke.
  const warnedAboutSaving = useRef(false);

  // Load local projects once, including a ?project= share link if present.
  useEffect(() => {
    void hydrate().then((shared) => {
      if (shared.status === 'opened') toast.success('Shared project opened.');
      if (shared.status === 'failed') toast.error(shared.message);
    });
  }, [hydrate]);

  // Persisting marks the project saved, so this runs once per change. A
  // failed save is not retried until the content changes again.
  useEffect(() => {
    if (!hydrated || !autoSave || !unsaved || saveFailed) return;
    void persist().then((saved) => {
      if (saved !== false) {
        warnedAboutSaving.current = false;
      } else if (!warnedAboutSaving.current) {
        warnedAboutSaving.current = true;
        toast.error('Changes are not being saved in this browser. Export a ZIP or use Share to keep them.', { autoClose: false });
      }
    });
  }, [autoSave, hydrated, persist, saveFailed, unsaved]);

  return null;
};

export default ProjectStateEffects;

import { useEffect } from 'react';
import { useAtomValue, useSetAtom } from 'jotai';
import { toast } from 'react-toastify';

import { projectHydratedAtom } from './projectAtoms';
import { hasUnsavedChangesAtom, hydrateProjectsAtom, persistActiveProjectAtom } from './projectLibrary';
import { workbenchSettingsAtom } from './settings';

const ProjectStateEffects = () => {
  const hydrated = useAtomValue(projectHydratedAtom);
  const unsaved = useAtomValue(hasUnsavedChangesAtom);
  const autoSave = useAtomValue(workbenchSettingsAtom).autoSave;
  const hydrate = useSetAtom(hydrateProjectsAtom);
  const persist = useSetAtom(persistActiveProjectAtom);

  // Load local projects once, including a ?project= share link if present.
  useEffect(() => {
    void hydrate().then((shared) => {
      if (shared.status === 'opened') toast.success('Shared project opened.');
      if (shared.status === 'failed') toast.error(shared.message);
    });
  }, [hydrate]);

  // Persisting marks the project saved, so this runs once per change.
  useEffect(() => {
    if (hydrated && autoSave && unsaved) void persist();
  }, [autoSave, hydrated, persist, unsaved]);

  return null;
};

export default ProjectStateEffects;

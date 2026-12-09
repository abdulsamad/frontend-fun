import { atom, SetStateAction } from 'jotai';

export const WORKBENCH_THEMES = [
  { id: 'one-dark', label: 'One Dark' },
  { id: 'one-dark-pro', label: 'One Dark Pro' },
  { id: 'vscode-dark', label: 'VS Code Dark' },
  { id: 'high-contrast', label: 'High Contrast' },
] as const;

export const FONT_SIZES = [12, 13, 14, 15, 16, 18] as const;

export type WorkbenchTheme = typeof WORKBENCH_THEMES[number]['id'];

export interface WorkbenchSettings {
  theme: WorkbenchTheme;
  wordWrap: boolean;
  fontSize: number;
  showTerminal: boolean;
  autoSave: boolean;
}

export const defaultWorkbenchSettings: WorkbenchSettings = {
  theme: 'one-dark',
  wordWrap: false,
  fontSize: 14,
  showTerminal: true,
  autoSave: true,
};

const SETTINGS_KEY = 'workbenchSettings';

export const isWorkbenchTheme = (value: unknown): value is WorkbenchTheme =>
  WORKBENCH_THEMES.some(({ id }) => id === value);

export const isFontSize = (value: unknown): value is number =>
  FONT_SIZES.some((size) => size === value);

export const parseWorkbenchSettings = (value: unknown): WorkbenchSettings => {
  const saved = (value && typeof value === 'object' ? value : {}) as Partial<Record<keyof WorkbenchSettings, unknown>>;
  const flag = (key: 'wordWrap' | 'showTerminal' | 'autoSave') =>
    typeof saved[key] === 'boolean' ? saved[key] : defaultWorkbenchSettings[key];
  return {
    theme: isWorkbenchTheme(saved.theme) ? saved.theme : defaultWorkbenchSettings.theme,
    fontSize: isFontSize(saved.fontSize) ? saved.fontSize : defaultWorkbenchSettings.fontSize,
    wordWrap: flag('wordWrap'),
    showTerminal: flag('showTerminal'),
    autoSave: flag('autoSave'),
  };
};

const readSavedSettings = () => {
  try {
    return parseWorkbenchSettings(JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null'));
  } catch {
    return defaultWorkbenchSettings;
  }
};

const settingsValueAtom = atom<WorkbenchSettings>(readSavedSettings());

// Settings persist when they are written, so no component needs a sync effect.
export const workbenchSettingsAtom = atom(
  (get) => get(settingsValueAtom),
  (get, set, update: SetStateAction<WorkbenchSettings>) => {
    const next = typeof update === 'function' ? update(get(settingsValueAtom)) : update;
    set(settingsValueAtom, next);
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
    } catch { /* Storage can be unavailable in private or embedded contexts. */ }
  },
);

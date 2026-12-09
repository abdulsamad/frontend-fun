import { FormEvent, useRef, useState } from 'react';
import { useAtom } from 'jotai';
import styled from 'styled-components';

import { projectDependenciesAtom } from '../../state/projectAtoms';
import { PreviewDependencyType } from '../../state/types';
import { canHover, coarsePointer } from '../../styles/interaction';
import { CompactMenuLabels, PopoverDetails, PopoverPanel } from '../../styles/Popover';
import Icon from '../Icon';
import usePopoverDismiss from '../usePopoverDismiss';

const Panel = styled(PopoverDetails)`
  ${CompactMenuLabels}

  summary { box-sizing: border-box; display: flex; align-items: center; justify-content: center; min-inline-size: 28px; block-size: 28px; padding-inline: 8px; border-radius: 3px; color: var(--workbench-muted); cursor: pointer; font-size: 0.75rem; line-height: 1; list-style: none; white-space: nowrap; }
  summary::-webkit-details-marker { display: none; }

  ${canHover} {
    summary:hover { background: var(--workbench-hover); color: var(--workbench-text); }
  }

  @media (max-width: 560px) {
    summary { padding-inline: 6px; }
  }

  ${coarsePointer} {
    summary { min-inline-size: 36px; block-size: 36px; }
  }
`;

const Content = styled(PopoverPanel).attrs({ $origin: 'top right' })`
  position: absolute;
  z-index: 30;
  inset-block-start: 34px;
  inset-inline-end: 0;
  box-sizing: border-box;
  display: grid;
  gap: 10px;
  inline-size: min(380px, calc(100vw - 24px));
  padding: 12px;
  border: 1px solid var(--workbench-border);
  border-radius: 4px;
  background: var(--workbench-elevated);
  box-shadow: 0 12px 28px rgb(0 0 0 / 35%);
  color: var(--workbench-text);
  font-size: 0.75rem;

  code { font-family: var(--font-code); }

  /* On phones the panel spans the screen instead of hanging off the trigger. */
  @media (max-width: 560px) {
    position: fixed;
    inset-block-start: calc(var(--top-bar-height) + 2px);
    inset-inline: 8px;
    inline-size: auto;
  }
`;

const DependencyRow = styled.div`
  display: grid;
  grid-template-columns: auto 1fr auto;
  align-items: center;
  gap: 7px;
  min-inline-size: 0;

  > span:first-of-type { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-family: var(--font-code); }
  > span:last-of-type { display: flex; }

  button {
    display: inline-grid;
    place-items: center;
    min-inline-size: 24px;
    min-block-size: 24px;
    padding: 0;
    border: 0;
    border-radius: 3px;
    background: transparent;
    color: var(--workbench-muted);
    cursor: pointer;
  }

  ${canHover} {
    button:hover { background: var(--workbench-hover); color: var(--workbench-text); }
  }
`;

const AddForm = styled.form`
  display: grid;
  grid-template-columns: 92px 1fr auto;
  gap: 6px;

  input, select { min-inline-size: 0; min-block-size: 28px; border: 1px solid var(--workbench-control-border); border-radius: 3px; background: var(--workbench-editor); color: var(--workbench-text); padding-inline: 6px; }
  button { padding-inline: 10px; border: 1px solid var(--workbench-control-border); border-radius: 3px; background: var(--workbench-hover); color: var(--workbench-text); cursor: pointer; }
`;

const Presets = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;

  span { color: var(--workbench-muted); }

  button {
    min-block-size: 24px;
    padding-inline: 8px;
    border: 1px solid var(--workbench-control-border);
    border-radius: 3px;
    background: var(--workbench-editor);
    color: var(--workbench-text);
    cursor: pointer;
  }

  ${canHover} {
    button:hover:not(:disabled) { background: var(--workbench-hover); }
  }

  button:disabled { color: var(--workbench-muted); cursor: default; }
`;

const presets = [
  { label: 'React', type: 'script' as const, url: 'https://unpkg.com/react@18/umd/react.development.js' },
  { label: 'React DOM', type: 'script' as const, url: 'https://unpkg.com/react-dom@18/umd/react-dom.development.js' },
  { label: 'Vue', type: 'script' as const, url: 'https://unpkg.com/vue@3/dist/vue.global.js' },
  { label: 'Alpine', type: 'script' as const, url: 'https://cdn.jsdelivr.net/npm/alpinejs@3.x.x/dist/cdn.min.js' },
  { label: 'Tailwind', type: 'script' as const, url: 'https://cdn.tailwindcss.com' },
];

const Dependencies = () => {
  const [dependencies, setDependencies] = useAtom(projectDependenciesAtom);
  const [type, setType] = useState<PreviewDependencyType>('script');
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const panelRef = useRef<HTMLDetailsElement>(null);
  usePopoverDismiss(panelRef);

  const addDependency = (event: FormEvent) => {
    event.preventDefault();
    try {
      const parsed = new URL(url.trim());
      if (parsed.protocol !== 'https:') throw new Error('Use an HTTPS URL.');
      if (dependencies.some((dependency) => dependency.url === parsed.href)) throw new Error('That URL is already added.');
      if (dependencies.length >= 20) throw new Error('You can add up to 20 dependencies.');
      setDependencies([...dependencies, { id: crypto.randomUUID(), type, url: parsed.href, enabled: true }]);
      setUrl('');
      setError('');
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : 'Enter a valid HTTPS URL.');
    }
  };

  const addPreset = (preset: typeof presets[number]) => {
    if (dependencies.some((dependency) => dependency.url === preset.url) || dependencies.length >= 20) return;
    setDependencies([...dependencies, { id: crypto.randomUUID(), type: preset.type, url: preset.url, enabled: true }]);
  };

  const move = (index: number, offset: number) => {
    const nextIndex = index + offset;
    if (nextIndex < 0 || nextIndex >= dependencies.length) return;
    const next = [...dependencies];
    [next[index], next[nextIndex]] = [next[nextIndex], next[index]];
    setDependencies(next);
  };

  return (
    <Panel ref={panelRef}>
      <summary title='Dependencies'>
        <span className='full-label'>Dependencies ({dependencies.filter(({ enabled }) => enabled).length})</span>
        <span className='compact-label'><Icon name='package' size={16} /></span>
      </summary>
      <Content>
        <strong>CDN dependencies</strong>
        <small>HTTPS resources load before your project code. External requests follow browser CORS rules.</small>
        <small>Using ES modules? Import npm packages by name in a JS file, like <code>import confetti from 'canvas-confetti'</code>. They load from esm.sh, no setup needed.</small>
        {dependencies.map((dependency, index) => (
          <DependencyRow key={dependency.id}>
            <input type='checkbox' checked={dependency.enabled} aria-label={`Enable ${dependency.url}`} onChange={() => setDependencies(dependencies.map((current) => current.id === dependency.id ? { ...current, enabled: !current.enabled } : current))} />
            <span title={dependency.url}>{dependency.type}: {dependency.url}</span>
            <span>
              <button type='button' aria-label='Move dependency up' onClick={() => move(index, -1)}>↑</button>
              <button type='button' aria-label='Move dependency down' onClick={() => move(index, 1)}>↓</button>
              <button type='button' aria-label='Remove dependency' onClick={() => setDependencies(dependencies.filter(({ id }) => id !== dependency.id))}>×</button>
            </span>
          </DependencyRow>
        ))}
        <AddForm onSubmit={addDependency}>
          <select aria-label='Dependency type' value={type} onChange={(event) => setType(event.target.value as PreviewDependencyType)}>
            <option value='script'>Script</option><option value='module'>Module</option><option value='style'>Style</option>
          </select>
          <input aria-label='Dependency URL' value={url} onChange={(event) => setUrl(event.target.value)} placeholder='https://cdn.example.com/library.js' />
          <button type='submit'>Add</button>
        </AddForm>
        {error && <span role='alert'>{error}</span>}
        <Presets>
          <span>Presets</span>
          {presets.map((preset) => (
            <button key={preset.label} type='button' disabled={dependencies.some(({ url }) => url === preset.url)} onClick={() => addPreset(preset)}>{preset.label}</button>
          ))}
        </Presets>
      </Content>
    </Panel>
  );
};

export default Dependencies;

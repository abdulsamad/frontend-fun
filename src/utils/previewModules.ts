import { parse } from 'es-module-lexer/minimal/js';

import { ProjectFile } from '../state/types';

// npm package names resolve through this CDN.
export const MODULE_CDN = 'https://esm.sh';

// Project files are imported through this reserved origin (.invalid never
// resolves). The preview's import map points each URL at a blob of the file.
// Rewriting is needed because a module loaded from a blob: URL cannot resolve
// relative specifiers like './utils.js' on its own.
export const PROJECT_MODULE_ORIGIN = 'https://project.frontend-fun.invalid';

export interface PreviewModule {
  name: string;
  code: string;
}

export interface PreviewModuleProblem {
  message: string;
  source: string;
  line: number;
  column: number;
}

export interface PreviewModuleGraph {
  modules: PreviewModule[];
  // Bare specifier -> CDN URL, added to the preview's import map.
  packages: Record<string, string>;
  // Extra script origins the preview's Content Security Policy must allow.
  origins: string[];
  problems: PreviewModuleProblem[];
}

type Resolution =
  | { kind: 'project'; url: string }
  | { kind: 'package'; url: string }
  | { kind: 'url'; origin: string }
  | { kind: 'problem'; message: string };

const lex = (code: string) => {
  try {
    return parse(code);
  } catch {
    // Leave syntax errors to the browser, which reports them with a location.
    return null;
  }
};

const position = (code: string, index: number) => {
  const lines = code.slice(0, index).split('\n');
  return { line: lines.length, column: lines[lines.length - 1].length + 1 };
};

const resolveSpecifier = (specifier: string, fileNames: Set<string>): Resolution => {
  if (specifier.startsWith('./')) {
    const name = specifier.slice(2);
    if (fileNames.has(name)) return { kind: 'project', url: `${PROJECT_MODULE_ORIGIN}/${name}` };
    if (/\.css$/i.test(name)) return { kind: 'problem', message: `CSS imports are not supported (${specifier}). CSS files apply to the preview automatically.` };
    return { kind: 'problem', message: `Cannot find ${specifier}. Import project files as ./name.js.` };
  }
  if (specifier.startsWith('/') || specifier.startsWith('../')) {
    return { kind: 'problem', message: `Cannot import ${specifier}. Project files are flat, so import them as ./name.js.` };
  }
  if (/^[a-z][a-z\d+.-]*:/i.test(specifier)) {
    try {
      const url = new URL(specifier);
      if (url.protocol === 'https:') return { kind: 'url', origin: url.origin };
    } catch { /* Reported below. */ }
    return { kind: 'problem', message: `Cannot import ${specifier}. Use an https:// URL, a ./project file, or an npm package name.` };
  }
  return { kind: 'package', url: `${MODULE_CDN}/${specifier}` };
};

// Returns null when no JavaScript file uses module syntax, so classic
// projects keep sharing one global scope exactly as before.
export const createModuleGraph = (files: ProjectFile[]): PreviewModuleGraph | null => {
  const scripts = files.filter((file) => file.language === 'javascript');
  const parsed = scripts.map((file) => lex(file.value));
  const usesModules = parsed.some((result) => result && (
    result[1].length > 0 || result[0].some(({ d }) => d < 0)
  ));
  if (!usesModules) return null;

  const fileNames = new Set(scripts.map(({ name }) => name));
  const packages: Record<string, string> = {};
  const origins = new Set([MODULE_CDN]);
  const problems: PreviewModuleProblem[] = [];

  const modules = scripts.map((file, index) => {
    const imports = parsed[index]?.[0] || [];
    let code = '';
    let copiedUntil = 0;
    for (const entry of imports) {
      // import.meta and non-literal dynamic imports have nothing to resolve.
      if (entry.n === undefined || entry.d === -2) continue;
      const dynamic = entry.d > -1;
      const literal = file.value.slice(entry.s, entry.e);
      if (dynamic && literal.startsWith('`') && literal.includes('${')) continue;

      const resolution = resolveSpecifier(entry.n, fileNames);
      if (resolution.kind === 'problem') {
        problems.push({ message: resolution.message, source: file.name, ...position(file.value, entry.s) });
      } else if (resolution.kind === 'package') {
        packages[entry.n] = resolution.url;
      } else if (resolution.kind === 'url') {
        origins.add(resolution.origin);
      } else {
        // Static specifiers exclude their quotes; dynamic ones include them.
        code += file.value.slice(copiedUntil, entry.s) + (dynamic ? JSON.stringify(resolution.url) : resolution.url);
        copiedUntil = entry.e;
      }
    }
    return { name: file.name, code: code + file.value.slice(copiedUntil) };
  });

  return { modules, packages, origins: [...origins], problems };
};

export const sameModuleGraph = (left: PreviewModuleGraph | null, right: PreviewModuleGraph | null) => {
  if (left === right) return true;
  if (!left || !right || left.modules.length !== right.modules.length) return false;
  return left.modules.every((module, index) => (
    module.name === right.modules[index].name && module.code === right.modules[index].code
  )) && JSON.stringify(left.problems) === JSON.stringify(right.problems);
};

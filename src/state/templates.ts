import { defaultFilesData } from './data';
import { PreviewDependency, ProjectFile } from './types';
import { validateDependencies, validateFiles } from './validation';

export interface ProjectTemplate {
  id: string;
  name: string;
  description: string;
  files: ProjectFile[];
  dependencies: PreviewDependency[];
}

const html = (name: string, value: string): ProjectFile => ({ name, language: 'html', value });
const css = (name: string, value: string): ProjectFile => ({ name, language: 'css', value });
const js = (name: string, value: string): ProjectFile => ({ name, language: 'javascript', value });

const landingPage: ProjectTemplate = {
  id: 'landing-page',
  name: 'Landing page',
  description: 'A responsive hero and feature grid styled with Tailwind CSS.',
  dependencies: [{ id: 'tailwind', type: 'script', url: 'https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4', enabled: true }],
  files: [
    html('index.html', `<header class="mx-auto max-w-5xl px-6 py-20 text-center">
  <p class="text-sm font-semibold uppercase tracking-widest text-indigo-600">New release</p>
  <h1 class="mt-3 text-4xl font-bold tracking-tight text-slate-900 sm:text-6xl">Ship ideas faster</h1>
  <p class="mx-auto mt-5 max-w-xl text-lg text-slate-600">Sketch an interface in plain HTML and see it live while you type.</p>
  <div class="mt-8 flex justify-center gap-3">
    <a href="#features" class="rounded-lg bg-indigo-600 px-5 py-3 font-semibold text-white hover:bg-indigo-500">Get started</a>
    <a href="#features" class="rounded-lg px-5 py-3 font-semibold text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50">Learn more</a>
  </div>
</header>

<section id="features" class="mx-auto grid max-w-5xl gap-6 px-6 pb-20 sm:grid-cols-3">
  <article class="rounded-xl border border-slate-200 p-6">
    <h2 class="font-semibold text-slate-900">Fast</h2>
    <p class="mt-2 text-slate-600">Changes reach the preview as you type.</p>
  </article>
  <article class="rounded-xl border border-slate-200 p-6">
    <h2 class="font-semibold text-slate-900">Responsive</h2>
    <p class="mt-2 text-slate-600">Check tablet and mobile widths from the toolbar.</p>
  </article>
  <article class="rounded-xl border border-slate-200 p-6">
    <h2 class="font-semibold text-slate-900">Shareable</h2>
    <p class="mt-2 text-slate-600">Save and copy a link when it is ready.</p>
  </article>
</section>
`),
    css('style.css', `body {
  font-family: system-ui, sans-serif;
}
`),
    js('script.js', ''),
  ],
};

const canvasAnimation: ProjectTemplate = {
  id: 'canvas-animation',
  name: 'Canvas animation',
  description: 'Particles that drift and connect, drawn on a full-page canvas.',
  dependencies: [],
  files: [
    html('index.html', `<canvas id="scene"></canvas>
`),
    css('style.css', `html, body {
  margin: 0;
  height: 100%;
  background: #0f172a;
}

canvas {
  display: block;
  width: 100vw;
  height: 100vh;
}
`),
    js('script.js', `const canvas = document.getElementById('scene');
const context = canvas.getContext('2d');
const particles = Array.from({ length: 70 }, () => ({
  x: Math.random(),
  y: Math.random(),
  vx: (Math.random() - 0.5) * 0.0015,
  vy: (Math.random() - 0.5) * 0.0015,
}));

function resize() {
  canvas.width = canvas.clientWidth * devicePixelRatio;
  canvas.height = canvas.clientHeight * devicePixelRatio;
}

function draw() {
  const { width, height } = canvas;
  context.clearRect(0, 0, width, height);
  for (const particle of particles) {
    particle.x = (particle.x + particle.vx + 1) % 1;
    particle.y = (particle.y + particle.vy + 1) % 1;
  }
  for (const a of particles) {
    for (const b of particles) {
      const distance = Math.hypot((a.x - b.x) * width, (a.y - b.y) * height);
      if (a === b || distance > 120 * devicePixelRatio) continue;
      context.strokeStyle = \`rgba(129, 140, 248, \${1 - distance / (120 * devicePixelRatio)})\`;
      context.beginPath();
      context.moveTo(a.x * width, a.y * height);
      context.lineTo(b.x * width, b.y * height);
      context.stroke();
    }
  }
  requestAnimationFrame(draw);
}

addEventListener('resize', resize);
resize();
draw();
`),
  ],
};

const modulesAndNpm: ProjectTemplate = {
  id: 'modules',
  name: 'ES modules + npm',
  description: 'Two files that import each other, plus an npm package loaded from esm.sh.',
  dependencies: [],
  files: [
    html('index.html', `<main>
  <h1>Modules without a build step</h1>
  <p id="greeting"></p>
  <button id="celebrate" type="button">Celebrate</button>
</main>
`),
    css('style.css', `body {
  display: grid;
  min-height: 100vh;
  margin: 0;
  place-items: center;
  font-family: system-ui, sans-serif;
  text-align: center;
}

button {
  padding: 10px 18px;
  border: 0;
  border-radius: 8px;
  background: #4f46e5;
  color: white;
  font: inherit;
  cursor: pointer;
}
`),
    js('script.js', `// npm packages need no install: import them by name and they load from esm.sh.
import confetti from 'canvas-confetti';
import { greet } from './greet.js';

document.getElementById('greeting').textContent = greet('modules');
document.getElementById('celebrate').addEventListener('click', () => {
  confetti({ particleCount: 120, spread: 70, origin: { y: 0.7 } });
});
`),
    js('greet.js', `export const greet = (name) => \`Hello from \${name}! This text came from greet.js.\`;
`),
  ],
};

const react: ProjectTemplate = {
  id: 'react',
  name: 'React',
  description: 'A React 19 counter written with htm, so it runs without JSX or a build step.',
  dependencies: [],
  files: [
    html('index.html', `<div id="root"></div>
`),
    css('style.css', `body {
  display: grid;
  min-height: 100vh;
  margin: 0;
  place-items: center;
  font-family: system-ui, sans-serif;
}

button {
  padding: 10px 18px;
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  background: white;
  font: inherit;
  cursor: pointer;
}
`),
    js('script.js', `import React, { useState } from 'react@19';
import { createRoot } from 'react-dom@19/client';
import htm from 'htm@3';

const html = htm.bind(React.createElement);

function Counter() {
  const [count, setCount] = useState(0);
  return html\`
    <button type="button" onClick=\${() => setCount(count + 1)}>
      Clicked \${count} \${count === 1 ? 'time' : 'times'}
    </button>
  \`;
}

createRoot(document.getElementById('root')).render(html\`<\${Counter} />\`);
`),
  ],
};

const blank: ProjectTemplate = {
  id: 'blank',
  name: 'Blank',
  description: 'Empty index.html, style.css, and script.js.',
  dependencies: [],
  files: defaultFilesData,
};

// Templates are checked like stored projects, so a mistake here fails loudly
// in development instead of creating a project that cannot be saved.
const checked = (template: ProjectTemplate) => {
  if (!validateFiles(template.files) || !validateDependencies(template.dependencies)) {
    throw new Error(`Invalid project template: ${template.id}`);
  }
  return template;
};

export const PROJECT_TEMPLATES = [blank, landingPage, canvasAnimation, modulesAndNpm, react].map(checked);

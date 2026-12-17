import './style.css';

import {
  codeBlock,
  countUp,
  createTabs,
  escapeHtml,
  query,
  REDUCED_MOTION,
  revealOnScroll,
} from './dom.js';
import { createPlayground } from './playground.js';
import { site } from './site.config.js';

const app = query<HTMLElement>('#app');

app.innerHTML = `
<header class="header">
  <div class="wrap header-in">
    <a class="brand" href="#top" aria-label="${site.name}, back to top">
      <svg width="28" height="28" viewBox="0 0 64 64" aria-hidden="true"><defs><linearGradient id="lg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7c5cff"/><stop offset="1" stop-color="#22d3b6"/></linearGradient></defs><rect width="64" height="64" rx="16" fill="url(#lg)"/><path d="M18 33l9 9 19-21" fill="none" stroke="#0b0b1a" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/></svg>
      <span>${site.name}</span>
    </a>
    <nav aria-label="Main" class="nav">
      <a href="#playground">Playground</a>
      <a href="#install">Install</a>
      <a href="#examples">Examples</a>
      <a href="#api">API</a>
    </nav>
    <div class="header-actions">
      <a class="icon-link" href="${site.repo}" rel="noopener">GitHub</a>
      <button class="theme-toggle" type="button" aria-label="Switch colour theme"></button>
    </div>
  </div>
</header>

<main id="main">
  <section class="hero" id="top">
    <div class="hero-bg" aria-hidden="true">
      <span class="blob b1"></span><span class="blob b2"></span><span class="blob b3"></span>
      <span class="grid"></span>
    </div>
    <div class="wrap hero-in">
      <div class="hero-copy">
        <p class="eyebrow"><span class="pulse" aria-hidden="true"></span> v${site.version} · ${site.badges.join(' · ')}</p>
        <h1>${site.tagline}</h1>
        <p class="lead">${site.description}</p>
        <div class="install-line" id="hero-install"></div>
        <div class="cta">
          <a class="btn btn-primary" href="#playground">Try the playground</a>
          <a class="btn btn-ghost" href="#install">Get started</a>
        </div>
      </div>
      <div class="hero-demo" aria-label="Example of the library in use">
        <div class="window">
          <div class="window-bar" aria-hidden="true"><i></i><i></i><i></i><span>demo.ts</span></div>
          <pre class="demo" tabindex="0"><code id="demo-code"></code></pre>
        </div>
      </div>
    </div>
  </section>

  <section class="stats" aria-label="At a glance">
    <div class="wrap stats-in">
      ${site.stats
        .map(
          (stat, index) =>
            `<div class="stat reveal"><span class="stat-num"><b data-count="${String(index)}">${String(stat.value)}</b>${stat.suffix}</span><span class="stat-label">${stat.label}</span></div>`,
        )
        .join('')}
    </div>
  </section>

  <section class="section" id="features">
    <div class="wrap">
      <h2 class="reveal">${site.featuresTitle}</h2>
      <p class="section-lead reveal">${site.featuresLead}</p>
      <div class="cards">
        ${site.features
          .map(
            (feature) =>
              `<article class="card reveal"><span class="card-icon" aria-hidden="true">${feature.icon}</span><h3>${feature.title}</h3><p>${feature.text}</p></article>`,
          )
          .join('')}
      </div>
    </div>
  </section>

  <section class="section section-alt" id="playground">
    <div class="wrap">
      <h2 class="reveal">Try it live</h2>
      <p class="section-lead reveal">This runs the real library in your browser. Nothing is sent anywhere.</p>
      <div class="reveal" id="playground-mount"></div>
    </div>
  </section>

  <section class="section" id="install">
    <div class="wrap narrow">
      <h2 class="reveal">Install</h2>
      <p class="section-lead reveal">${site.requirements}</p>
      <div class="reveal" id="install-mount"></div>
      <ol class="steps reveal">
        <li><strong>Install</strong> the package with your package manager.</li>
        <li><strong>Import</strong> what you need: <code>import { ${site.mainExport} } from '${site.packageName}'</code>.</li>
        <li><strong>Call it</strong> and read the typed result. See the API below.</li>
      </ol>
    </div>
  </section>

  <section class="section section-alt" id="examples">
    <div class="wrap narrow">
      <h2 class="reveal">Use it in your framework</h2>
      <p class="section-lead reveal">The library knows nothing about frameworks, so adapting it takes a few lines.</p>
      <div class="reveal" id="examples-mount"></div>
    </div>
  </section>

  <section class="section" id="api">
    <div class="wrap narrow">
      <h2 class="reveal">API</h2>
      <div class="api reveal">
        ${site.api
          .map(
            (item) =>
              `<article class="api-item"><h3><code>${escapeHtml(item.name)}</code></h3><p class="api-ret">returns <code>${escapeHtml(item.returns)}</code></p><p>${item.text}</p></article>`,
          )
          .join('')}
      </div>
    </div>
  </section>

  <section class="section" id="faq">
    <div class="wrap narrow">
      <h2 class="reveal">Questions</h2>
      <div class="faq reveal">
        ${site.faq.map((item) => `<details><summary>${item.q}</summary><p>${item.a}</p></details>`).join('')}
      </div>
    </div>
  </section>
</main>

<footer class="footer">
  <div class="wrap footer-in">
    <p><strong>${site.name}</strong> is MIT licensed.</p>
    <p>
      <a href="${site.repo}">GitHub</a> ·
      <a href="${site.npm}">npm</a> ·
      <a href="${site.repo}/blob/main/SECURITY.md">Security policy</a> ·
      <a href="${site.repo}/blob/main/CHANGELOG.md">Changelog</a>
    </p>
  </div>
</footer>`;

// Theme toggle
const toggle = query<HTMLButtonElement>('.theme-toggle');
const syncToggle = (): void => {
  const dark = document.documentElement.dataset['theme'] !== 'light';
  toggle.textContent = dark ? '☀' : '☾';
  toggle.setAttribute('aria-pressed', String(dark));
  toggle.title = dark ? 'Switch to light theme' : 'Switch to dark theme';
};
toggle.addEventListener('click', () => {
  const next = document.documentElement.dataset['theme'] === 'light' ? 'dark' : 'light';
  document.documentElement.dataset['theme'] = next;
  try {
    localStorage.setItem('theme', next);
  } catch {
    /* storage can be blocked: the theme just is not remembered */
  }
  syncToggle();
});
syncToggle();

// Hero install line
const installLine = query<HTMLElement>('#hero-install');
const firstInstall = site.install[0].code;
installLine.innerHTML = `<code><span aria-hidden="true">$</span> ${escapeHtml(firstInstall)}</code>`;
const heroCopy = document.createElement('button');
heroCopy.type = 'button';
heroCopy.className = 'copy';
heroCopy.textContent = 'Copy';
heroCopy.addEventListener('click', () => {
  void navigator.clipboard.writeText(firstInstall).then(() => {
    heroCopy.textContent = 'Copied';
    window.setTimeout(() => {
      heroCopy.textContent = 'Copy';
    }, 1600);
  });
});
installLine.append(heroCopy);

// Typed demo
const demoLines = site.demo;
const demo = query<HTMLElement>('#demo-code');
const renderDemo = (lines: readonly { text: string; kind: 'code' | 'ok' | 'bad' }[]): void => {
  demo.innerHTML = lines
    .map((line) =>
      line.kind === 'code'
        ? `<span class="demo-prompt" aria-hidden="true">›</span> ${escapeHtml(line.text)}`
        : `<span class="demo-out demo-${line.kind}">${line.kind === 'ok' ? '✓' : '✕'} ${escapeHtml(line.text)}</span>`,
    )
    .join('\n');
};
const staticLines = demoLines.flatMap((line) => [
  { text: line.code, kind: 'code' as const },
  { text: line.out, kind: line.ok ? ('ok' as const) : ('bad' as const) },
]);
if (REDUCED_MOTION) renderDemo(staticLines);
else {
  const sleep = (ms: number): Promise<void> =>
    new Promise((resolve) => window.setTimeout(resolve, ms));
  void (async () => {
    for (;;) {
      const shown: { text: string; kind: 'code' | 'ok' | 'bad' }[] = [];
      for (const line of demoLines) {
        for (let length = 1; length <= line.code.length; length++) {
          renderDemo([...shown, { text: line.code.slice(0, length), kind: 'code' }]);
          await sleep(28);
        }
        await sleep(280);
        shown.push(
          { text: line.code, kind: 'code' },
          { text: line.out, kind: line.ok ? 'ok' : 'bad' },
        );
        renderDemo(shown);
        await sleep(1500);
      }
      await sleep(1800);
    }
  })();
}

// Playground, install, examples
const playground = createPlayground();
query('#playground-mount').append(playground);

query('#install-mount').append(
  createTabs(
    site.install.map((entry) => {
      const panel = document.createElement('div');
      panel.append(
        codeBlock(entry.code, {
          file: entry.label === 'Browser' ? 'index.html' : 'terminal',
          highlighted: entry.label === 'Browser' ? true : false,
        }),
      );
      return { label: entry.label, panel };
    }),
    'Install method',
  ).element,
);

query('#examples-mount').append(
  createTabs(
    site.examples.map((example) => {
      const panel = document.createElement('div');
      panel.append(codeBlock(example.code, { file: example.file }));
      return { label: example.label, panel };
    }),
    'Framework',
  ).element,
);

// Stats count-up and reveal
for (const element of document.querySelectorAll<HTMLElement>('[data-count]')) {
  const stat = site.stats[Number(element.dataset['count'])];
  if (stat) countUp(element, stat.value, 'decimals' in stat ? stat.decimals : 0);
}
revealOnScroll();

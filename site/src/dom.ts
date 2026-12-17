export const REDUCED_MOTION = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- the caller chooses the element type
export function query<T extends Element>(selector: string, root: ParentNode = document): T {
  const found = root.querySelector<T>(selector);
  if (!found) throw new Error(`Missing element: ${selector}`);
  return found;
}

const KEYWORDS =
  /^(?:import|from|export|const|let|var|function|return|if|else|new|type|interface|async|await|as|of|in|true|false|null|undefined|default)$/;

/** Very small TypeScript/TSX/Vue highlighter: enough for the snippets on this site. */
export function highlight(code: string): string {
  const token =
    /(\/\/.*|\/\*[\s\S]*?\*\/)|('(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`)|(\b\d+(?:\.\d+)?\b)|(\b[A-Za-z_$][\w$]*\b)(\s*\()?|([\s\S])/g;
  let out = '';
  for (const match of code.matchAll(token)) {
    const [, comment, string, number, word, call, other] = match;
    if (comment !== undefined) out += `<span class="tok-c">${escapeHtml(comment)}</span>`;
    else if (string !== undefined) out += `<span class="tok-s">${escapeHtml(string)}</span>`;
    else if (number !== undefined) out += `<span class="tok-n">${number}</span>`;
    else if (word !== undefined) {
      if (KEYWORDS.test(word)) out += `<span class="tok-k">${word}</span>${call ?? ''}`;
      else if (call !== undefined) out += `<span class="tok-f">${word}</span>${call}`;
      else out += word;
    } else out += escapeHtml(other ?? '');
  }
  return out;
}

export interface Tab {
  readonly label: string;
  readonly panel: HTMLElement;
}

let tabCounter = 0;

/** Accessible tabs (WAI-ARIA tabs pattern, with arrow-key navigation). */
export function createTabs(
  tabs: readonly Tab[],
  label: string,
  onChange?: (index: number) => void,
): {
  readonly element: HTMLElement;
  select: (index: number) => void;
} {
  const id = `tabs-${String(++tabCounter)}`;
  const root = document.createElement('div');
  root.className = 'tabs';
  const list = document.createElement('div');
  list.className = 'tab-list';
  list.setAttribute('role', 'tablist');
  list.setAttribute('aria-label', label);
  root.append(list);

  const buttons: HTMLButtonElement[] = [];
  const select = (index: number, focus = false): void => {
    for (const [position, button] of buttons.entries()) {
      const active = position === index;
      button.setAttribute('aria-selected', String(active));
      button.tabIndex = active ? 0 : -1;
      const panel = tabs[position]?.panel;
      if (panel) panel.hidden = !active;
      if (active && focus) button.focus();
    }
    onChange?.(index);
  };

  for (const [index, tab] of tabs.entries()) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'tab';
    button.id = `${id}-tab-${String(index)}`;
    button.setAttribute('role', 'tab');
    button.setAttribute('aria-controls', `${id}-panel-${String(index)}`);
    button.textContent = tab.label;
    button.addEventListener('click', () => {
      select(index);
    });
    button.addEventListener('keydown', (event) => {
      const last = tabs.length - 1;
      const next =
        event.key === 'ArrowRight'
          ? index === last
            ? 0
            : index + 1
          : event.key === 'ArrowLeft'
            ? index === 0
              ? last
              : index - 1
            : event.key === 'Home'
              ? 0
              : event.key === 'End'
                ? last
                : -1;
      if (next >= 0) {
        event.preventDefault();
        select(next, true);
      }
    });
    list.append(button);
    buttons.push(button);
    tab.panel.id = `${id}-panel-${String(index)}`;
    tab.panel.setAttribute('role', 'tabpanel');
    tab.panel.setAttribute('aria-labelledby', button.id);
    tab.panel.tabIndex = 0;
    root.append(tab.panel);
  }
  select(0);
  return { element: root, select };
}

/** A code block with a copy button. */
export function codeBlock(
  code: string,
  options: { file?: string; highlighted?: boolean } = {},
): HTMLElement {
  const wrap = document.createElement('figure');
  wrap.className = 'code';
  const head = document.createElement('figcaption');
  head.className = 'code-head';
  const name = document.createElement('span');
  name.textContent = options.file ?? '';
  const copy = document.createElement('button');
  copy.type = 'button';
  copy.className = 'copy';
  copy.textContent = 'Copy';
  copy.addEventListener('click', () => {
    void navigator.clipboard.writeText(code).then(() => {
      copy.textContent = 'Copied';
      copy.dataset['done'] = 'true';
      window.setTimeout(() => {
        copy.textContent = 'Copy';
        delete copy.dataset['done'];
      }, 1600);
    });
  });
  head.append(name, copy);
  const pre = document.createElement('pre');
  const codeElement = document.createElement('code');
  codeElement.innerHTML = options.highlighted === false ? escapeHtml(code) : highlight(code);
  pre.tabIndex = 0;
  pre.append(codeElement);
  wrap.append(head, pre);
  return wrap;
}

/** Fades elements in as they scroll into view. */
export function revealOnScroll(): void {
  const items = document.querySelectorAll<HTMLElement>('.reveal');
  if (REDUCED_MOTION || !('IntersectionObserver' in window)) {
    for (const item of items) item.classList.add('in');
    return;
  }
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add('in');
          observer.unobserve(entry.target);
        }
      }
    },
    { threshold: 0.12 },
  );
  for (const item of items) observer.observe(item);
}

/** Counts a number up when it scrolls into view. */
export function countUp(element: HTMLElement, to: number, decimals: number): void {
  const render = (value: number): void => {
    element.textContent = value.toFixed(decimals);
  };
  if (REDUCED_MOTION || !('IntersectionObserver' in window)) {
    render(to);
    return;
  }
  render(0);
  const observer = new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    observer.disconnect();
    const start = performance.now();
    const duration = 1100;
    const tick = (now: number): void => {
      const progress = Math.min(1, (now - start) / duration);
      render(to * (1 - Math.pow(1 - progress, 3)));
      if (progress < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  observer.observe(element);
}

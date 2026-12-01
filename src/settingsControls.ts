/**
 * Settings control primitives for the tile grammar (UI rulebook rule 4, "The
 * settings look", standard since 2026-11-23). Self-contained: no imports.
 * Everything here plus the `kbc-set-*` block in styles.css is the liftable
 * surface for the shared kit; the "kbc-" prefix is the only thing to change.
 *
 * Ported from TMS 2026-11-25 (its src/ui/settingsControls.ts at 3988ff5, merged as ed34a96) as a copy-verbatim kit seed. Copied into KB Converter 2026-11-25 from the kit seed in obsidian-ui-kit-demo 10672f3 (its src/, plus the settings block of its styles.css), with the prefix changed to "kbc-" and nothing else.
 *
 * Grammar: sections with quiet mono headers and a trailing rule, which fold
 * on a large page and show a computed summary while folded; inside, a
 * two-column grid of tiles, each with its label above the control and its
 * description below; segmented pickers for small closed choices; pill
 * switches whose sentence is their label; sliders with a live readout; a
 * live line under a field that states its consequence.
 *
 * Every control updates itself in place. Nothing here asks the page to
 * rebuild, so a change never costs keyboard focus or scroll position.
 * Icons are drawn by the caller through a callback, so this file stays free
 * of any icon system.
 */

type Draw = (el: HTMLElement) => void;

let uid = 0;
const nextId = (stem: string): string => `kbc-set-${stem}-${++uid}`;

export interface StSection {
  /** The whole section. */
  el: HTMLElement;
  /** The container to fill. */
  body: HTMLElement;
  /** Recompute the folded summary from the current settings. */
  refresh(): void;
  setOpen(open: boolean): void;
  isOpen(): boolean;
}

/**
 * A titled section. With `fold`, the header is the button that folds it, and
 * `summary` is what the header says while folded: a function, re-run by
 * `refresh()` after any change, never fixed text.
 */
export function stSection(
  root: HTMLElement,
  title: string,
  fold?: { open: boolean; summary: () => string; onToggle: (open: boolean) => void; chevron?: Draw }
): StSection {
  const el = root.createDiv({ cls: 'kbc-set-sec' });
  const body = createDiv({ cls: 'kbc-set-body' });
  if (!fold) {
    const head = el.createDiv({ cls: 'kbc-set-head' });
    head.createSpan({ cls: 'kbc-set-title', text: title });
    head.createDiv({ cls: 'kbc-set-rule' });
    el.appendChild(body);
    return { el, body, refresh: () => undefined, setOpen: () => undefined, isOpen: () => true };
  }
  body.id = nextId('body');
  const h = el.createEl('h3', { cls: 'kbc-set-h' });
  const head = h.createEl('button', { cls: 'kbc-set-head is-fold', attr: { type: 'button', 'aria-controls': body.id } });
  const chev = head.createSpan({ cls: 'kbc-set-chev', attr: { 'aria-hidden': 'true' } });
  if (fold.chevron) fold.chevron(chev);
  else chev.setText('›');
  head.createSpan({ cls: 'kbc-set-title', text: title });
  const sum = head.createSpan({ cls: 'kbc-set-sum' });
  head.createSpan({ cls: 'kbc-set-rule' });
  el.appendChild(body);
  let open = fold.open;
  const apply = () => {
    head.setAttribute('aria-expanded', String(open));
    el.toggleClass('is-closed', !open);
    body.hidden = !open;
  };
  const refresh = () => sum.setText(fold.summary());
  head.addEventListener('click', () => {
    open = !open;
    apply();
    fold.onToggle(open);
  });
  apply();
  refresh();
  return {
    el,
    body,
    refresh,
    setOpen(v: boolean) {
      open = v;
      apply();
    },
    isOpen: () => open,
  };
}

/** A note about the whole section. Descriptions of one field go in its tile. */
export function stNote(parent: HTMLElement, text: string): HTMLElement {
  return parent.createEl('p', { cls: 'kbc-set-note', text });
}

/** The two-column tile grid; it drops to one column in a narrow pane. */
export function stGrid(parent: HTMLElement): HTMLElement {
  return parent.createDiv({ cls: 'kbc-set-grid' });
}

/**
 * A tile: label above, control(s) in the middle, description below. `full`
 * spans both columns. A lone input, slider or picker is named by the tile's
 * label; switches name themselves by their sentence.
 */
export function stField(grid: HTMLElement, label: string, controls: HTMLElement | HTMLElement[], opts: { full?: boolean; desc?: string } = {}): HTMLElement {
  const tile = grid.createDiv({ cls: 'kbc-set-field' + (opts.full ? ' is-full' : '') });
  const lab = tile.createSpan({ cls: 'kbc-set-label', text: label });
  lab.id = nextId('label');
  for (const c of Array.isArray(controls) ? controls : [controls]) {
    tile.appendChild(c);
    const named = c.matches('input, [role="radiogroup"]') ? c : c.querySelector('input[type="range"]');
    if (named && !named.hasAttribute('aria-labelledby')) named.setAttribute('aria-labelledby', lab.id);
  }
  if (opts.desc) tile.createEl('p', { cls: 'kbc-set-desc', text: opts.desc });
  return tile;
}

/**
 * Segmented picker for a small closed set: a radio group. Arrow keys move
 * the choice, and only the chosen option is in the Tab order.
 */
export function stSegmented<T extends string>(options: Array<[T, string]>, value: T, onChange: (v: T) => void): HTMLElement {
  const seg = createDiv({ cls: 'kbc-set-seg', attr: { role: 'radiogroup' } });
  const btns: HTMLButtonElement[] = [];
  const choose = (i: number, focus: boolean, fire: boolean) => {
    btns.forEach((b, j) => {
      b.setAttribute('aria-checked', String(i === j));
      b.toggleClass('is-active', i === j);
      b.tabIndex = i === j ? 0 : -1;
    });
    if (focus) btns[i].focus();
    if (fire) onChange(options[i][0]);
  };
  options.forEach(([, label], i) => {
    const btn = seg.createEl('button', { text: label, attr: { type: 'button', role: 'radio' } });
    btns.push(btn);
    btn.addEventListener('click', () => choose(i, false, btn.getAttribute('aria-checked') !== 'true'));
    btn.addEventListener('keydown', (e) => {
      const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
      if (step === 0) return;
      e.preventDefault();
      choose((i + step + btns.length) % btns.length, true, true);
    });
  });
  choose(Math.max(0, options.findIndex(([v]) => v === value)), false, false);
  return seg;
}

/**
 * Pill switch with its sentence. One button: the sentence is inside it, so
 * clicking the words toggles and the words are the accessible name. An
 * optional description sits under it.
 */
export function stSwitchLabeled(label: string, value: boolean, onChange: (v: boolean) => void, desc?: string): HTMLElement {
  const item = createDiv({ cls: 'kbc-set-item' });
  const sw = item.createEl('button', { cls: 'kbc-set-sw', attr: { type: 'button', role: 'switch', 'aria-checked': String(value) } });
  sw.createSpan({ cls: 'kbc-set-sw-track', attr: { 'aria-hidden': 'true' } });
  sw.createSpan({ cls: 'kbc-set-sw-text', text: label });
  let on = value;
  sw.addEventListener('click', () => {
    on = !on;
    sw.setAttribute('aria-checked', String(on));
    onChange(on);
  });
  if (desc) {
    const d = item.createEl('p', { cls: 'kbc-set-desc', text: desc });
    d.id = nextId('desc');
    sw.setAttribute('aria-describedby', d.id);
  }
  return item;
}

/** Text input; commits on change (blur or Enter), not per keystroke. `onInput` sees every keystroke, for a live line. */
export function stText(value: string, placeholder: string, onCommit: (v: string) => void, opts: { mono?: boolean; onInput?: (v: string) => void } = {}): HTMLInputElement {
  const input = createEl('input', { cls: 'kbc-set-text' + (opts.mono ? ' is-mono' : ''), attr: { type: 'text', placeholder, spellcheck: 'false' } });
  input.value = value;
  input.addEventListener('change', () => onCommit(input.value.trim()));
  if (opts.onInput) input.addEventListener('input', () => opts.onInput?.(input.value));
  return input;
}

/** Slider with a live mono readout. `zero` is what the readout says at 0 ("Off"). */
export function stSlider(min: number, max: number, step: number, value: number, unit: string, onChange: (v: number) => void, zero?: string): HTMLElement {
  const wrap = createDiv({ cls: 'kbc-set-slider' });
  const range = wrap.createEl('input', { attr: { type: 'range', min: String(min), max: String(max), step: String(step) } });
  range.value = String(value);
  const say = (v: number) => (v === 0 && zero ? zero : v + unit);
  const readout = wrap.createSpan({ cls: 'kbc-set-slider-val', text: say(value) });
  range.addEventListener('input', () => {
    readout.setText(say(Number(range.value)));
    onChange(Number(range.value));
  });
  return wrap;
}

export interface StLive {
  el: HTMLElement;
  /** Say something. `fault` turns the line red: only for a real fault, never a default or an empty optional field. */
  set(text: string, fault?: boolean): void;
}

/** A live line: what a field's current value does ("14 notes in this folder", "valid, matches INC0012345"). */
export function stLive(text = '…'): StLive {
  const el = createSpan({ cls: 'kbc-set-live', text, attr: { 'aria-live': 'polite' } });
  return {
    el,
    set(t: string, fault = false) {
      el.setText(t);
      el.toggleClass('is-fault', fault);
    },
  };
}

/**
 * Settings governed by a switch: while it is off they dim and stop
 * responding, in place. They never disappear, so the page keeps its shape,
 * and nothing but the dimming marks them (no bar, no indent).
 */
export function stDependents(els: HTMLElement[], enabled: boolean): void {
  for (const el of els) {
    el.toggleClass('is-dim', !enabled);
    el.toggleAttribute('inert', !enabled);
    if (enabled) el.removeAttribute('aria-disabled');
    else el.setAttribute('aria-disabled', 'true');
  }
}

export interface StCard {
  el: HTMLElement;
  /** The name input, in the card's head. */
  name: HTMLInputElement;
  /** Child rows go here. */
  body: HTMLElement;
  /** Destruction goes here, apart from the fields. */
  foot: HTMLElement;
}

/** An object card: one named, configured object with child rows. Its name is an inline input; removing it lives in the footer. */
export function stCard(parent: HTMLElement, name: string, nameLabel: string, onRename: (v: string) => void): StCard {
  const el = parent.createDiv({ cls: 'kbc-set-card' });
  const input = el.createEl('input', { cls: 'kbc-set-card-name', attr: { type: 'text', placeholder: nameLabel, spellcheck: 'false' } });
  input.value = name;
  input.addEventListener('change', () => {
    const v = input.value.trim();
    if (v.length > 0) onRename(v);
    else input.value = name;
  });
  const body = el.createDiv({ cls: 'kbc-set-rows' });
  const foot = el.createDiv({ cls: 'kbc-set-card-foot' });
  return { el, name: input, body, foot };
}

/** One child row of a card: an icon, a borderless input, then whatever the caller appends (live line, badge, remove). */
export function stRow(parent: HTMLElement, value: string, placeholder: string, onCommit: (v: string) => void, icon?: Draw): { el: HTMLElement; input: HTMLInputElement } {
  const el = parent.createDiv({ cls: 'kbc-set-row' });
  const mark = el.createSpan({ cls: 'kbc-set-row-icon', attr: { 'aria-hidden': 'true' } });
  if (icon) icon(mark);
  const input = el.createEl('input', { attr: { type: 'text', placeholder, spellcheck: 'false' } });
  input.value = value;
  input.addEventListener('change', () => onCommit(input.value.trim()));
  return { el, input };
}

/** The add affordance: a ghost row inside the collection it adds to. `big` is the dashed full-width form for adding a whole card. */
export function stGhost(parent: HTMLElement, label: string, onClick: () => void, opts: { big?: boolean; icon?: Draw } = {}): HTMLButtonElement {
  const btn = parent.createEl('button', { cls: 'kbc-set-ghost' + (opts.big ? ' is-big' : ''), attr: { type: 'button' } });
  const mark = btn.createSpan({ cls: 'kbc-set-row-icon', attr: { 'aria-hidden': 'true' } });
  if (opts.icon) opts.icon(mark);
  else mark.setText('+');
  btn.createSpan({ text: label });
  btn.addEventListener('click', onClick);
  return btn;
}

/** A bare icon button at a row's end (remove). The label is its accessible name and its hint. */
export function stIconButton(parent: HTMLElement, label: string, onClick: () => void, icon?: Draw): HTMLButtonElement {
  const btn = parent.createEl('button', { cls: 'kbc-set-iconbtn', attr: { type: 'button', 'aria-label': label } });
  const mark = btn.createSpan({ attr: { 'aria-hidden': 'true' } });
  if (icon) icon(mark);
  else mark.setText('×');
  btn.addEventListener('click', onClick);
  return btn;
}

/** The danger strip at the bottom: what it does on the left, the red-outlined action on the right. */
export function stDanger(parent: HTMLElement, text: string, action: string, onClick: () => void): HTMLButtonElement {
  const strip = parent.createDiv({ cls: 'kbc-set-danger' });
  strip.createEl('p', { cls: 'kbc-set-desc', text });
  const btn = strip.createEl('button', { cls: 'kbc-set-btn-warn', text: action, attr: { type: 'button' } });
  btn.addEventListener('click', onClick);
  return btn;
}

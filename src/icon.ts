/*
 * One icon, three ways to draw it (UI rulebook rule 8 as amended 2026-11-24):
 *   - a Nerd Font glyph, when the plugin's Nerd Font switch is on;
 *   - Obsidian's own icon (Lucide, through setIcon), when the switch is off;
 *   - a plain-text marker, only when no Lucide name in the list resolves.
 *
 * Lucide is the fallback, never the first choice. A setIcon name that does not resolve draws
 * nothing and throws nothing, and Lucide renames icons between releases, so each icon carries a
 * LIST of names (newest first) and a draw only counts when it leaves an svg behind.
 *
 * Kept free of plugin imports so it can be lifted as a kit piece; the "kbc-" class names are the
 * only thing to change. Glyphs are written as escapes, never as raw private-use characters.
 *
 * Ported from TMS 2026-11-25 (its src/ui/icon.ts at 3988ff5, merged as ed34a96) as a copy-verbatim kit seed. Copied into KB Converter 2026-11-25 from the kit seed in obsidian-ui-kit-demo 10672f3 (its src/, plus the settings block of its styles.css), with the prefix changed to "kbc-" and nothing else.
 */

import { setIcon } from 'obsidian';

export interface IconDef {
  /** The Nerd Font glyph, as an escape. */
  glyph: string;
  /** Lucide names to try in order; the first that draws an svg wins. */
  lucide: readonly string[];
  /** The last resort, when no Lucide name resolves. */
  text: string;
}

export type IconMode = 'glyph' | 'lucide' | 'text';

export const ICON_CLS = { glyph: 'kbc-nf', lucide: 'kbc-lc', text: 'kbc-nf-text' } as const;

/**
 * Draw `def` into `el` (an empty span the caller owns) and say which form was used. Safe to call
 * again on the same element: it clears what it drew before.
 */
export function drawIcon(el: HTMLElement, def: IconDef, nerd: boolean): IconMode {
  el.classList.remove(ICON_CLS.glyph, ICON_CLS.lucide, ICON_CLS.text);
  el.textContent = '';
  if (nerd) {
    el.classList.add(ICON_CLS.glyph);
    el.textContent = def.glyph;
    return 'glyph';
  }
  for (const name of def.lucide) {
    setIcon(el, name);
    if (el.querySelector('svg')) {
      // The glyph class carries the box (width, alignment) every icon site was laid out for.
      el.classList.add(ICON_CLS.glyph, ICON_CLS.lucide);
      return 'lucide';
    }
    el.textContent = '';
  }
  el.classList.add(ICON_CLS.text);
  el.textContent = def.text;
  return 'text';
}

/** A new decorative icon span appended to `parent`. */
export function iconSpan(parent: HTMLElement, def: IconDef, nerd: boolean): HTMLElement {
  const span = parent.ownerDocument.createElement('span');
  span.setAttribute('aria-hidden', 'true');
  parent.appendChild(span);
  drawIcon(span, def, nerd);
  return span;
}

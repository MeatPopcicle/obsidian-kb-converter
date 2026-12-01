/**
 * Path suggestions for a settings text field: the vault's own folders or markdown files, offered as you
 * type, in the app's own suggest popover (rulebook: autocomplete uses `AbstractInputSuggest` on a plain
 * input and takes no styling of ours). Added 2026-11-25 after the user typed a scope path by hand in the
 * main vault and could not tell whether it was misspelt.
 *
 * Picking a suggestion fills the field and fires `change`, which is what the settings controls commit on,
 * so a pick saves the same way as typing and leaving the field.
 *
 * The kind 'any' (folders, shown and filled with a trailing /, and markdown files in one list, for a path that may be either) came from obsidian-mcp 2026-11-30, checked live in Vault-Test.
 *
 * Ported from TMS 2026-11-25 (its src/ui/pathSuggest.ts and pathMatch.ts at d594747, merged as 72c5292) as a copy-verbatim kit seed; the optional folder limit (`under`) added 2026-11-30 from TMS da9dd9a.
 *
 * Copied verbatim from the shared kit (obsidian-ui-kit-demo 011c4f4) 2026-11-30. Federation is by copy: fix it in the kit, then recopy.
 */
import { AbstractInputSuggest, App, TFile, TFolder } from 'obsidian';
import { matchPaths } from './pathMatch';

export type PathKind = 'folder' | 'file' | 'any';

export class PathSuggest extends AbstractInputSuggest<string> {
  /** `under`, when given, limits suggestions to paths inside one of the folders it returns (a subscope's paths must sit inside its parent's folders). */
  constructor(app: App, private input: HTMLInputElement, private kind: PathKind, private under?: () => string[]) {
    super(app, input);
  }

  /** In 'any' mode, which suggested paths are folders (matched bare, shown and filled with a trailing /). */
  private folders = new Set<string>();

  protected getSuggestions(query: string): string[] {
    const all: string[] = [];
    this.folders.clear();
    for (const f of this.app.vault.getAllLoadedFiles()) {
      const folder = f instanceof TFolder && !f.isRoot();
      const note = f instanceof TFile && f.extension === 'md';
      if (this.kind === 'any' && folder) this.folders.add(f.path);
      if (this.kind === 'any' ? folder || note : this.kind === 'folder' ? folder : note) all.push(f.path);
    }
    const roots = this.under?.().map((d) => d.replace(/\/+$/, '') + '/').filter((d) => d.length > 1);
    const pool = roots ? all.filter((p) => roots.some((r) => p.startsWith(r))) : all;
    return matchPaths(pool, query.replace(/\/+$/, ''));
  }

  renderSuggestion(value: string, el: HTMLElement): void {
    el.setText(this.kind === 'folder' || this.folders.has(value) ? value + '/' : value);
  }

  selectSuggestion(value: string): void {
    this.input.value = this.kind === 'any' && this.folders.has(value) ? value + '/' : value;
    this.input.dispatchEvent(new Event('input'));
    this.input.dispatchEvent(new Event('change'));
    this.close();
  }
}

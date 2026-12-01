/**
 * Pure matching for the path suggestions on settings fields. No imports, so it can be tested without Obsidian.
 *
 * Every word typed must appear somewhere in the path, in any order and any case, so "cli tas" finds
 * "20 Clients/Acme/Tasks.md". A match in the last part of the path (the file or folder's own name) ranks
 * above a match further up, then shallower paths, then shorter ones, then alphabetical. With nothing
 * typed the shallowest paths come first, which lists the vault's top level.
 *
 * Copied verbatim from the shared kit (obsidian-ui-kit-demo 011c4f4) 2026-11-30. Federation is by copy: fix it in the kit, then recopy.
 */
export function matchPaths(paths: readonly string[], query: string, max = 20): string[] {
  const words = query.toLowerCase().split(/[\s]+/).filter((w) => w.length > 0);
  const depth = (p: string) => p.split('/').length;
  const scored: { p: string; inName: number }[] = [];
  for (const p of paths) {
    const low = p.toLowerCase();
    if (!words.every((w) => low.includes(w))) continue;
    const name = low.slice(low.lastIndexOf('/') + 1);
    scored.push({ p, inName: words.length > 0 && words.every((w) => name.includes(w)) ? 0 : 1 });
  }
  scored.sort((a, b) => a.inName - b.inName || depth(a.p) - depth(b.p) || a.p.length - b.p.length || a.p.localeCompare(b.p));
  return scored.slice(0, max).map((s) => s.p);
}

import type { OriginRow } from './data';

const clean = (s: string) => s.trim().replace(/^["']|["']$/g, '').trim();
export function parseOrigins(text: string, json: boolean): OriginRow[] {
  // Reject raw genotype reports even if a header or comment resembles an ancestry row.
  if (/(^|\n)\s*["']?(rs\d+|i\d+)["']?[\s,;]+["']?(\d+|X|Y|MT)["']?[\s,;]+["']?\d+["']?[\s,;]+["']?[ACGTDI-]{1,4}/im.test(text))
    throw new Error('dnaRawUnsupported');
  const rows: OriginRow[] = [];
  function add(country: string, percentage: unknown) {
    const c = clean(country);
    const raw = String(percentage).trim().replace(/%$/, '').trim().replace(',', '.');
    const p = Number(raw);
    if (!c || c.length > 120 || /[\x00-\x1f]/.test(c) || !/^\d+(?:\.\d+)?$/.test(raw) || !Number.isFinite(p) || p < 0 || p > 100)
      throw new Error('dnaInvalidOrigins');
    if (p > 0) rows.push({c, p: Math.round(p * 100) / 100});
  }
  if (json) {
    let data: unknown;
    try { data = JSON.parse(text); } catch { throw new Error('dnaReadError'); }
    function visit(item: unknown, depth = 0) {
      if (depth > 20) throw new Error('dnaInvalidOrigins');
      if (Array.isArray(item)) { item.forEach(x => visit(x, depth + 1)); return; }
      if (!item || typeof item !== 'object') return;
      const r = item as Record<string,unknown>;
      const c = r.country ?? r.region ?? r.population ?? r.ethnicity ?? r.origine ?? r.pays;
      const p = r.percentage ?? r.percent ?? r.pourcentage;
      if (typeof c === 'string' && (typeof p === 'number' || typeof p === 'string')) add(c,p);
      else Object.values(r).forEach(x => visit(x,depth + 1));
    }
    visit(data);
  } else {
    for (const line of text.split(/\r?\n/)) {
      const s = line.trim();
      if (!s || s.startsWith('#') || /^(country|region|population|ethnicity|origine|pays)\s*[,;\t:]\s*(percentage|percent|pourcentage|%)/i.test(s)) continue;
      const m = s.match(/^"?([^,;\t:%]+?)"?\s*[,;\t:]\s*([+-]?[0-9]+(?:[.,][0-9]+)?)\s*%?\s*$/)
        || s.match(/^(.+?)\s+([+-]?[0-9]+(?:[.,][0-9]+)?)\s*%\s*$/);
      if (!m) throw new Error('dnaInvalidOrigins');
      add(m[1],m[2]);
    }
  }
  if (!rows.length) throw new Error('dnaNoOriginsFound');
  const names = new Set(rows.map(r => r.c.normalize('NFKC').toLocaleLowerCase()));
  if (rows.length > 100 || names.size !== rows.length || rows.reduce((s,r)=>s+r.p,0) > 100.5)
    throw new Error('dnaInvalidOrigins');
  return rows.sort((a,b)=>b.p-a.p);
}

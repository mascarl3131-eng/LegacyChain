import { ISO_CODES, getCountryOptions } from './countries';
import { LANGS, type LangCode } from './i18n';
import type { Feature, Geometry, MultiPolygon, Polygon } from 'geojson';
import { geoArea, geoCentroid } from 'd3-geo';

/** Exact labels from the publisher, Intl's region names, and known legacy country names.
 * The stored label is retained for querying — aliases are never silently merged. */
const normalize = (label: string) => label.normalize('NFKC').trim().toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, ' ');
const knownCodes = new Set(ISO_CODES);
const canonicalNames = new Map(getCountryOptions('en').map(item => [normalize(item.canonicalName), item.code]));
const legacyAliases = new Map<string, string>(Object.entries({
  USA: 'US', 'United States of America': 'US', UK: 'GB', 'Great Britain': 'GB',
  'Republic of the Congo': 'CG', 'Democratic Republic of the Congo': 'CD', 'DR Congo': 'CD',
  'Ivory Coast': 'CI', 'Côte d’Ivoire': 'CI', 'Côte d\'Ivoire': 'CI',
  Burma: 'MM', Turkey: 'TR', Macedonia: 'MK', Swaziland: 'SZ', Palestine: 'PS',
  'Vatican City': 'VA', 'Cape Verde': 'CV', 'East Timor': 'TL',
}).map(([name, code]) => [normalize(name), code]));

let regionalNames: Map<string, Set<string>> | undefined;
function getRegionNames() {
  if (regionalNames) return regionalNames;
  const names = new Map<string, Set<string>>();
  for (const lang of Object.keys(LANGS) as LangCode[]) {
    for (const country of getCountryOptions(lang)) {
      const key = normalize(country.name);
      const matches = names.get(key) ?? new Set<string>();
      matches.add(country.code);
      names.set(key, matches);
    }
  }
  regionalNames = names;
  return names;
}

export function voiceCountryCode(label: string): string | undefined {
  const country = label.trim();
  if (knownCodes.has(country.toUpperCase()) && /^[A-Za-z]{2}$/.test(country)) return country.toUpperCase();
  const key = normalize(country);
  const canonical = canonicalNames.get(key) ?? legacyAliases.get(key);
  if (canonical) return canonical;
  const names = getRegionNames().get(key);
  return names?.size === 1 ? names.values().next().value : undefined;
}

/** Exact Natural Earth labels from world-atlas 2.0.2 countries-110m.
 * Features without an ISO region (e.g. N. Cyprus) deliberately remain unassigned. */
const atlasAliases: Record<string, string> = {
  'W. Sahara': 'EH', 'United States of America': 'US', 'Dem. Rep. Congo': 'CD',
  'Dominican Rep.': 'DO', 'Falkland Is.': 'FK', 'Fr. S. Antarctic Lands': 'TF',
  "Côte d'Ivoire": 'CI', 'Central African Rep.': 'CF', Congo: 'CG',
  'Eq. Guinea': 'GQ', eSwatini: 'SZ', Palestine: 'PS', Myanmar: 'MM',
  Turkey: 'TR', 'Solomon Is.': 'SB', 'Bosnia and Herz.': 'BA', Macedonia: 'MK',
  'Trinidad and Tobago': 'TT', 'S. Sudan': 'SS',
};

export function atlasCountryCode(shape: Feature<Geometry>): string | undefined {
  // The package documents feature.id as the ISO numeric country identifier.
  // Unnumbered/disputed features are not attributed to an adjacent country.
  if (!/^\d{3}$/.test(String(shape.id ?? ''))) return undefined;
  const name = shape.properties?.name;
  if (typeof name !== 'string') return undefined;
  return atlasAliases[name] ?? canonicalNames.get(normalize(name));
}

/** Use the spherical centroid of the largest polygon, derived solely from
 * the geometry; avoid placing France etc. midway between overseas areas. */
export function atlasCountryCenter(shape: Feature<Geometry>): [number, number] | undefined {
  let principal: Polygon | MultiPolygon | undefined;
  if (shape.geometry.type === 'Polygon') principal = shape.geometry;
  if (shape.geometry.type === 'MultiPolygon') {
    const pieces = shape.geometry.coordinates.map(coordinates => ({ type: 'Polygon', coordinates }) as Polygon);
    principal = pieces.reduce<Polygon | undefined>((largest, polygon) =>
      !largest || geoArea(polygon) > geoArea(largest) ? polygon : largest, undefined);
  }
  if (!principal) return undefined;
  const center = geoCentroid(principal);
  return Number.isFinite(center[0]) && Number.isFinite(center[1]) ? center : undefined;
}

export function positiveVoiceCounts(counts: Record<string, number>) {
  return Object.entries(counts).filter(([country, count]) => country.trim() && Number.isSafeInteger(count) && count > 0);
}

export function voiceCountryLabel(label: string, lang: LangCode, code?: string | null) {
  const resolved = code && knownCodes.has(code) ? code : voiceCountryCode(label);
  return resolved ? new Intl.DisplayNames([lang], { type: 'region' }).of(resolved) ?? label : label;
}
import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Globe2, Minus, Plus, RotateCcw, ChevronDown, MapPin } from 'lucide-react';
import { geoEqualEarth, geoPath, geoGraticule10 } from 'd3-geo';
import { feature } from 'topojson-client';
import type { FeatureCollection, Geometry } from 'geojson';
import type { Topology, GeometryCollection } from 'topojson-specification';
import worldAtlas from 'world-atlas/countries-110m.json';
import { t, type LangCode } from '@/lib/i18n';
import { atlasCountryCode, atlasCountryCenter, positiveVoiceCounts, voiceCountryCode, voiceCountryLabel } from '@/lib/voiceMapCountries';
import { voiceMapLabels } from '@/lib/voiceMapLabels';
import './humanity-world-map.css';

type AtlasTopology = Topology<{ countries: GeometryCollection }>;
type CountryRow = { raw: string; name: string; code?: string; count: number };
type Point = { code: string; coords: [number, number]; rows: CountryRow[]; count: number };
const atlas = worldAtlas as unknown as AtlasTopology;
const shapes = (feature(atlas, atlas.objects.countries) as FeatureCollection<Geometry>).features.map(shape => ({
  shape, code: atlasCountryCode(shape), center: atlasCountryCenter(shape),
}));
const shapeCodes = new Set(shapes.filter(item => item.code && item.center).map(item => item.code));
const minZoom = 1;
const maxZoom = 4;

export default function HumanityWorldMap({
  counts, selectedCountry, onSelect, lang, sampleMode = false,
}: {
  counts: Record<string, number>;
  selectedCountry: string;
  onSelect: (country: string) => void;
  lang: LangCode;
  sampleMode?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(480);
  const [zoom, setZoom] = useState(minZoom);
  const [pan, setPan] = useState<[number, number]>([0, 0]);
  const [variants, setVariants] = useState<string | null>(null);
  const [listOpen, setListOpen] = useState(false);
  const pointer = useRef<{ x: number; y: number; pan: [number, number] } | null>(null);
  const [title, explanation, empty, listTitle, unmappedLabel, variantsLabel] = voiceMapLabels(lang);
  const nf = useMemo(() => new Intl.NumberFormat(lang), [lang]);

  useEffect(() => {
    if (!ref.current) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(160, Math.round(entry.contentRect.width))));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);

  const rows = useMemo<CountryRow[]>(() => positiveVoiceCounts(counts)
    .map(([raw, count]) => ({ raw, count, code: voiceCountryCode(raw), name: voiceCountryLabel(raw, lang) }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, lang)), [counts, lang]);
  const groups = useMemo(() => {
    const grouped = new Map<string, CountryRow[]>();
    for (const row of rows) if (row.code) grouped.set(row.code, [...(grouped.get(row.code) ?? []), row]);
    return grouped;
  }, [rows]);
  const points = useMemo<Point[]>(() => shapes.flatMap(({ code, center }) => {
    const entries = code ? groups.get(code) : undefined;
    return code && center && entries?.length
      ? [{ code, coords: center, rows: entries, count: entries.reduce((n, row) => n + row.count, 0) }]
      : [];
  }), [groups]);
  const total = useMemo(() => rows.reduce((n, row) => n + row.count, 0), [rows]);
  const active = rows.find(row => row.raw === selectedCountry);
  const activeCode = active?.code;
  const nameDuplicates = useMemo(() => new Set(rows.filter((row, _, list) => list.some(other => other.raw !== row.raw && other.name === row.name)).map(row => row.name)), [rows]);
  const height = Math.round(Math.max(196, Math.min(336, width * 0.54)));
  const projection = useMemo(() => {
    const p = geoEqualEarth().fitExtent([[9, 10], [width - 9, height - 10]], { type: 'Sphere' });
    const [cx, cy] = p.translate();
    return p.scale(p.scale() * zoom).translate([cx + pan[0], cy + pan[1]]);
  }, [width, height, zoom, pan]);
  const path = geoPath(projection);
  const reset = () => { setZoom(minZoom); setPan([0, 0]); };
  const updateZoom = (value: number) => {
    const next = Math.min(maxZoom, Math.max(minZoom, value));
    setZoom(next);
    // Preserve the map center while zooming, and restore the world view at 100%.
    setPan(([x, y]) => next === minZoom ? [0, 0] : [x * next / zoom, y * next / zoom]);
  };
  const select = (row: CountryRow) => {
    setVariants(null);
    onSelect(row.raw === selectedCountry ? '' : row.raw);
  };
  const selectPoint = (point: Point) => {
    // Legacy spelling variants remain exact filters, matching the API contract.
    // The map totals them only geographically and asks which stored label to open.
    if (point.rows.length === 1) select(point.rows[0]);
    else setVariants(current => current === point.code ? null : point.code);
  };
  const pointByCode = new Map(points.map(point => [point.code, point]));
  const dragStart = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (zoom === minZoom || (event.target as Element).closest('button,[data-voice-shape-active="true"]')) return;
    if (event.button !== 0) return;
    pointer.current = { x: event.clientX, y: event.clientY, pan };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const dragMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!pointer.current) return;
    const start = pointer.current;
    const boundX = width * (zoom - 1) / 2;
    const boundY = height * (zoom - 1) / 2;
    setPan([
      Math.max(-boundX, Math.min(boundX, start.pan[0] + event.clientX - start.x)),
      Math.max(-boundY, Math.min(boundY, start.pan[1] + event.clientY - start.y)),
    ]);
  };
  const stopDrag = () => { pointer.current = null; };
  const rowLabel = (row: CountryRow) => nameDuplicates.has(row.name) ? row.name + ' (' + row.raw + ')' : row.name;
  const numberLabels = (row: CountryRow) => rowLabel(row) + ' · ' + nf.format(row.count);
  const variantRows = variants ? groups.get(variants) : undefined;

  return (
    <section className="voice-map" aria-label={title}>
      <header className="voice-map-heading">
        <div className="voice-map-title"><Globe2 size={17} aria-hidden="true" /><h2>{title}</h2></div>
        <div className="voice-map-total" data-voice-map-total={total}>{nf.format(total)} {t('voices', lang)}</div>
      </header>
      <p className="voice-map-explanation">{explanation}{sampleMode && <> {t('sampleVoicesNotice', lang)}</>}</p>
      <div ref={ref} className="voice-map-stage" data-zoom={zoom} data-zoomed={zoom > minZoom} style={{ height }}
        onPointerDown={dragStart} onPointerMove={dragMove} onPointerUp={stopDrag} onPointerCancel={stopDrag} onLostPointerCapture={stopDrag}>
        <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={title}>
          <path d={path({ type: 'Sphere' }) ?? ''} className="voice-map-sphere" />
          <path d={path(geoGraticule10()) ?? ''} className="voice-map-grid" />
          {shapes.map(({ shape, code }, index) => {
            const point = code ? pointByCode.get(code) : undefined;
            return <path key={index} d={path(shape) ?? ''} className="voice-map-land" data-voice-shape-active={!!point}
              data-selected={!!code && code === activeCode} onClick={point ? () => selectPoint(point) : undefined} />;
          })}
        </svg>
        {points.map(point => {
          const projected = projection(point.coords);
          if (!projected) return null;
          const [x, y] = projected;
          if (x < 0 || y < 0 || x > width || y > height) return null;
          const selected = activeCode === point.code;
          const name = new Intl.DisplayNames([lang], { type: 'region' }).of(point.code) ?? point.rows[0].name;
          const label = name + ' · ' + nf.format(point.count);
          return <button key={point.code} type="button" className="voice-map-marker" data-voice-map-marker={point.code}
            data-count={point.count} aria-label={label} title={label} aria-pressed={selected}
            aria-expanded={point.rows.length > 1 ? variants === point.code : undefined}
            onClick={() => selectPoint(point)}
            style={{ left: x, top: y, ['--marker-size' as string]: Math.min(36, 23 + Math.sqrt(point.count) * 2) + 'px', zIndex: selected ? 3 : 1 }}>
            <span aria-hidden="true">{nf.format(point.count)}</span>
          </button>;
        })}
      </div>
      <div className="voice-map-toolbar">
      <div className="voice-map-selection">
        <div role="status">{active ? <><MapPin size={15} aria-hidden="true" /> <strong>{rowLabel(active)}</strong><span>· {nf.format(active.count)} {t('voices', lang)}</span></>
          : <><Globe2 size={15} aria-hidden="true" /> <strong>{t('allCountries', lang)}</strong></>}</div>
        {selectedCountry && <button type="button" className="voice-map-clear" onClick={() => { setVariants(null); onSelect(''); reset(); }}>{t('allCountries', lang)}</button>}
      </div>
        <div className="voice-map-controls">
          <button type="button" title={t('zoomIn', lang)} aria-label={t('zoomIn', lang)} onClick={() => updateZoom(zoom + .5)} disabled={zoom >= maxZoom}><Plus size={17} aria-hidden="true" /></button>
          <button type="button" title={t('zoomOut', lang)} aria-label={t('zoomOut', lang)} onClick={() => updateZoom(zoom - .5)} disabled={zoom <= minZoom}><Minus size={17} aria-hidden="true" /></button>
          <button type="button" title={t('treeReset', lang)} aria-label={t('treeReset', lang)} onClick={reset}><RotateCcw size={15} aria-hidden="true" /></button>
        </div>
      </div>
      {variantRows && <div className="voice-map-variants"><strong>{variantsLabel}</strong><div className="voice-map-list">{variantRows.map(row =>
        <button type="button" key={row.raw} aria-pressed={row.raw === selectedCountry} onClick={() => select(row)}>{numberLabels(row)}</button>)}</div></div>}
      {rows.length ? <details className="voice-map-countries" open={listOpen} onToggle={event => setListOpen(event.currentTarget.open)}>
        <summary>{listTitle} <span>· {nf.format(rows.length)}</span><ChevronDown className="voice-map-chevron" size={16} aria-hidden="true" /></summary>
        <div className="voice-map-list">
          {rows.map(row => <button key={row.raw} type="button" data-voice-country={row.raw}
            data-mapped={!!row.code && shapeCodes.has(row.code)} aria-pressed={selectedCountry === row.raw}
            onClick={() => select(row)}>
            <span>{numberLabels(row)}{(!row.code || !shapeCodes.has(row.code)) && <small>{unmappedLabel}</small>}</span>
          </button>)}
        </div>
      </details> : <p className="voice-map-empty">{empty}</p>}
    </section>
  );
}
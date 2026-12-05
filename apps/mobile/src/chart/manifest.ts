/**
 * ChartManifest as emitted by tools/chartpack/pack.py (docs/build/04 §1). The app trusts
 * nothing it has not checked: an unparseable or incomplete manifest keeps the pack unready.
 */
export interface PackFile {
  readonly path: string;
  readonly sha256: string;
  readonly size: number;
}

export interface CodeName {
  readonly code: number | null;
  readonly name: string;
}

export interface DatumGroup extends CodeName {
  readonly cells: readonly string[];
}

export interface SourceCell {
  readonly name: string;
  readonly title: string;
  readonly band: number;
  readonly cscale: number;
  readonly edition: number;
  readonly update: number;
  readonly issueDate: string;
  readonly updateApplicationDate: string;
}

export interface ScaleBand {
  readonly band: number;
  readonly name: string;
  readonly compilationScales: readonly number[];
  readonly minzoom: number;
  readonly maxzoom: number;
}

export interface ChartManifest {
  readonly schemaVersion: 1;
  readonly id: string;
  readonly name: string;
  readonly version: string;
  readonly label: string;
  readonly bounds: readonly [number, number, number, number];
  readonly sourceCells: readonly SourceCell[];
  readonly rejectedCells: readonly { readonly name: string; readonly reason: string }[];
  readonly generatedAt: string;
  readonly sourceRetrievedAt: string;
  readonly horizontalDatum: readonly DatumGroup[];
  readonly verticalReference: {
    readonly soundingDatum: readonly DatumGroup[];
    readonly soundingDatumOverrides: readonly CodeName[];
    readonly heightDatum: readonly DatumGroup[];
    readonly depthUnits: CodeName;
  };
  readonly supportedScales: readonly ScaleBand[];
  readonly attribution: readonly string[];
  readonly portrayalLimitations: readonly string[];
  readonly files: readonly PackFile[];
  readonly totalBytes: number;
  readonly verification: { readonly result: string; readonly verifiedAt?: string };
}

export type ParseResult = { readonly ok: true; readonly manifest: ChartManifest } | { readonly ok: false; readonly errors: readonly string[] };

const HEX64 = /^[0-9a-f]{64}$/;

/** A relative path that stays inside the pack directory. */
export function isSafePackPath(p: string): boolean {
  return p !== '' && !p.startsWith('/') && !p.includes('\\') && !p.split('/').some((s) => s === '' || s === '.' || s === '..');
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string';
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

export function parseManifest(raw: unknown): ParseResult {
  const errors: string[] = [];
  if (!isObj(raw)) return { ok: false, errors: ['manifest is not a JSON object'] };
  if (raw['schemaVersion'] !== 1) errors.push(`unsupported schemaVersion ${String(raw['schemaVersion'])}`);
  for (const k of ['id', 'name', 'version', 'label', 'generatedAt', 'sourceRetrievedAt']) if (!isStr(raw[k])) errors.push(`${k} missing`);
  const b = raw['bounds'];
  if (!Array.isArray(b) || b.length !== 4 || !b.every(isNum)) errors.push('bounds missing');
  for (const k of ['sourceCells', 'rejectedCells', 'horizontalDatum', 'supportedScales', 'attribution', 'portrayalLimitations']) {
    if (!Array.isArray(raw[k])) errors.push(`${k} missing`);
  }
  if (Array.isArray(raw['sourceCells']) && raw['sourceCells'].length === 0) errors.push('no source cells');
  const vr = raw['verticalReference'];
  if (!isObj(vr) || !Array.isArray(vr['soundingDatum']) || !isObj(vr['depthUnits'])) errors.push('verticalReference missing');
  if (!isObj(raw['verification']) || !isStr(raw['verification']['result'])) errors.push('verification missing');
  const files = raw['files'];
  if (!Array.isArray(files) || files.length === 0) {
    errors.push('files missing');
  } else {
    const seen = new Set<string>();
    for (const f of files) {
      if (!isObj(f) || !isStr(f['path']) || !isStr(f['sha256']) || !isNum(f['size'])) {
        errors.push('malformed file entry');
        continue;
      }
      if (!isSafePackPath(f['path'])) errors.push(`unsafe path ${f['path']}`);
      if (!HEX64.test(f['sha256'])) errors.push(`bad sha256 for ${f['path']}`);
      if (f['size'] < 0 || !Number.isInteger(f['size'])) errors.push(`bad size for ${f['path']}`);
      if (seen.has(f['path'])) errors.push(`duplicate ${f['path']}`);
      seen.add(f['path']);
    }
    for (const needed of ['style.json', 'feature-index.sqlite', 'coverage.geojson']) {
      if (!seen.has(needed)) errors.push(`pack lacks ${needed}`);
    }
  }
  if (!isNum(raw['totalBytes'])) errors.push('totalBytes missing');
  return errors.length > 0 ? { ok: false, errors } : { ok: true, manifest: raw as unknown as ChartManifest };
}

/** Earliest and latest issue date over the source cells, e.g. "2026-01-27 – 2026-09-21". */
export function editionDates(m: ChartManifest): string {
  const dates = m.sourceCells.map((c) => c.issueDate).filter((d) => d !== '').sort();
  if (dates.length === 0) return 'unknown';
  const first = dates[0]!;
  const last = dates[dates.length - 1]!;
  return first === last ? first : `${first} – ${last}`;
}

export function datumSummary(m: ChartManifest): { horizontal: string; sounding: string; units: string } {
  const names = (g: readonly CodeName[]) => (g.length === 0 ? 'unknown' : g.map((d) => d.name).join(' / '));
  const overrides = m.verticalReference.soundingDatumOverrides;
  return {
    horizontal: names(m.horizontalDatum),
    sounding: names(m.verticalReference.soundingDatum) + (overrides.length > 0 ? ` (local areas: ${names(overrides)})` : ''),
    units: m.verticalReference.depthUnits.name,
  };
}

/** The pack's primary sounding datum: the one most cells declare in DSPM. */
export function primarySoundingDatum(m: ChartManifest): DatumGroup | undefined {
  return [...m.verticalReference.soundingDatum].sort((a, b) => b.cells.length - a.cells.length)[0];
}

/**
 * Why depth-based checks (route clearance, corridor screening) must not run on this pack, or
 * null. The app computes positions on WGS 84 and compares depths in metres against one known
 * sounding datum; a pack stating anything else is shown, but its depths are not compared.
 */
export function datumProblem(m: ChartManifest): string | null {
  const off = m.horizontalDatum.filter((d) => d.code !== 2);
  if (off.length > 0) return `Horizontal datum ${off.map((d) => `${d.name} (${d.cells.join(', ')})`).join('; ')} is not WGS 84, which the app assumes for positions.`;
  if (m.verticalReference.depthUnits.code !== 1) return `Depth units are ${m.verticalReference.depthUnits.name}, not metres.`;
  const sounding = primarySoundingDatum(m);
  if (sounding === undefined || sounding.code === null) return 'The sounding datum is unknown.';
  return null;
}

const deg = (v: number, pos: string, neg: string) => `${Math.abs(v).toFixed(2)}°${v >= 0 ? pos : neg}`;

/** One line from the manifest's own coverage values: cells, bands and bounding box. */
export function coverageSummary(m: ChartManifest): string {
  const [w, s, e, n] = m.bounds;
  const bands = m.supportedScales.map((b) => b.name).join(', ');
  return `${m.sourceCells.length} NOAA ENC cells (${bands === '' ? 'no bands' : bands}); ${deg(s, 'N', 'S')}–${deg(n, 'N', 'S')}, ${deg(w, 'E', 'W')}–${deg(e, 'E', 'W')}`;
}

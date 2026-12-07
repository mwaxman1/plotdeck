import type { SqlDb } from './db/driver';
import type { ShareContent } from './ui/SharePreview';

/**
 * Diagnostic bundle (F-OPS-03): what a person can send when something is wrong. It holds
 * the build, the schema version and COUNTS of what is stored. It never holds a library
 * row's content, a position, a name, a note, a photo or a token. Every field is a number,
 * an enumerated word, or a short plain identifier that passed `plain`.
 */

/** Tables counted, label and table name. Counts only: no column other than COUNT(*) is read. */
export const DIAGNOSTIC_COUNTS = [
  ['Marks', 'marks'],
  ['Routes', 'routes'],
  ['Route revisions', 'route_revisions'],
  ['Trips', 'trips'],
  ['Catches', 'catches'],
  ['Catch photos', 'catch_media'],
  ['Track fixes', 'track_points'],
  ['Sonar bundles', 'sonar_bundles'],
] as const;

export const OUTBOX_STATES = ['pending', 'sent', 'failed'] as const;

export interface DiagnosticInput {
  readonly appVersion: string;
  readonly buildVariant: string;
  readonly schemaVersion: number | null;
  /** null = the table could not be read */
  readonly counts: Readonly<Record<string, number | null>>;
  readonly outbox: Readonly<Record<(typeof OUTBOX_STATES)[number], number | null>>;
  readonly pack: { readonly id: string; readonly version: string } | null;
}

const count = (db: SqlDb, sql: string, params: readonly string[] = []): number | null => {
  try {
    const n = db.get(sql, params)?.['n'];
    return typeof n === 'number' && Number.isInteger(n) && n >= 0 ? n : null;
  } catch {
    return null;
  }
};

/** Reads counts only. `meta` comes from the app config, never from user data. */
export function readDiagnosticInput(db: SqlDb, meta: { readonly appVersion: string; readonly buildVariant: string }): DiagnosticInput {
  const counts: Record<string, number | null> = {};
  for (const [label, table] of DIAGNOSTIC_COUNTS) counts[label] = count(db, `SELECT COUNT(*) AS n FROM ${table}`);
  const outbox = Object.fromEntries(OUTBOX_STATES.map((s) => [s, count(db, `SELECT COUNT(*) AS n FROM sync_outbox WHERE state = ?`, [s])])) as DiagnosticInput['outbox'];
  let pack: DiagnosticInput['pack'] = null;
  try {
    const row = db.get(`SELECT region_id, version FROM chart_packs WHERE active = 1`);
    if (row !== undefined && typeof row['region_id'] === 'string' && typeof row['version'] === 'string') pack = { id: row['region_id'], version: row['version'] };
  } catch {
    pack = null;
  }
  let schemaVersion: number | null = null;
  try {
    schemaVersion = db.getVersion();
  } catch {
    schemaVersion = null;
  }
  return { appVersion: meta.appVersion, buildVariant: meta.buildVariant, schemaVersion, counts, outbox, pack };
}

/** A degrees-and-decimals number such as 35.2271 or -75.6340 (three or more decimals). */
export const COORDINATE_LIKE = /-?\d{1,3}\.\d{3,}/;
/** A run of 24 or more letters and digits, as a key, token or hash would be. */
export const TOKEN_LIKE = /[A-Za-z0-9]{24,}/;

/** A short plain identifier, or `unknown` when it could be a position, a token or free text. */
export function plain(value: string): string {
  if (!/^[A-Za-z0-9._-]{1,40}$/.test(value) || COORDINATE_LIKE.test(value) || TOKEN_LIKE.test(value)) return 'unknown';
  return value;
}

const num = (n: number | null): string => (n === null ? 'unknown' : String(n));

export interface DiagnosticBundle {
  /** the exact file text; what the preview shows is built from the same fields */
  readonly text: string;
  readonly fields: readonly { readonly label: string; readonly value: string }[];
}

export const NO_ERROR_LOG_LINE = 'none: this build keeps no error log';

export function buildDiagnosticBundle(input: DiagnosticInput): DiagnosticBundle {
  const fields: { label: string; value: string }[] = [
    { label: 'App version', value: plain(input.appVersion) },
    { label: 'Build variant', value: plain(input.buildVariant) },
    { label: 'Schema version', value: num(input.schemaVersion) },
    ...DIAGNOSTIC_COUNTS.map(([label]) => ({ label: `${label} (count)`, value: num(input.counts[label] ?? null) })),
    ...OUTBOX_STATES.map((s) => ({ label: `Outbox ${s} (count)`, value: num(input.outbox[s]) })),
    { label: 'Chart pack id', value: input.pack === null ? 'none installed' : plain(input.pack.id) },
    { label: 'Chart pack version', value: input.pack === null ? '—' : plain(input.pack.version) },
    { label: 'Recent errors', value: NO_ERROR_LOG_LINE },
  ];
  const text = ['PlotDeck diagnostic bundle', ...fields.map((f) => `${f.label}: ${f.value}`)].join('\n') + '\n';
  return { text, fields };
}

/** Rows' contents are never read, so the preview can say they are withheld and be true. */
export const DIAGNOSTIC_WITHHELD = [
  'The content of every library row (names, notes, tags)',
  'Every position, track and photo',
  'Boat name and dimensions',
  'Tokens, keys and crew identity',
] as const;

export function diagnosticShare(bundle: DiagnosticBundle): ShareContent {
  return {
    audience: 'A file you choose where to send; the share sheet opens after you confirm',
    leaving: bundle.fields,
    withheld: DIAGNOSTIC_WITHHELD,
    precision: 'No positions are included; the active chart pack region name is',
    action: 'Share diagnostic file',
  };
}

export const diagnosticFileName = (nowIso: string): string => `plotdeck-diagnostics-${nowIso.slice(0, 10)}.txt`;

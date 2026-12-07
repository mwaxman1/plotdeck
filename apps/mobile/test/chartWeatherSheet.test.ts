import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import glyphmap from '@expo/vector-icons/build/vendor/react-native-vector-icons/glyphmaps/Ionicons.json';
import { openSheet } from '../src/chart/chartUi';
import { NO_CACHED_CONDITIONS, weatherSheetModel } from '../src/chart/weatherSheet';
import { DEFAULT_STATIONS, loadCoastal } from '../src/weather/coastal';
import { parseStations } from '../src/weather/coops';

const fixture = (name: string): unknown => JSON.parse(readFileSync(new URL(`fixtures/weather/${name}`, import.meta.url), 'utf8'));
const read = (p: string) => readFileSync(join(__dirname, p), 'utf8');
const chart = read('../app/(tabs)/chart.tsx');
const chrome = read('../src/chart/ui/ChartChrome.tsx');
const model = read('../src/chart/weatherSheet.ts');

const JENNETTE = parseStations(fixture('stations-tidepredictions-obx.json'), 'tide').find((s) => s.id === '8652226')!;
const NOW = new Date('2026-09-28T15:00:00Z');
const TZ = 'America/New_York';
const providers = (alerts: unknown = fixture('nws-alerts-obx-empty.json')) => async (url: string) => {
  const table: [string, () => unknown][] = [
    ['/points/', () => fixture('nws-point-obx.json')],
    ['/gridpoints/', () => fixture('nws-grid-mhx-94-112.json')],
    ['/products/types/CWF', () => fixture('cwf-list-mhx.json')],
    ['/products/', () => fixture('cwf-mhx.json')],
    ['/alerts/', () => alerts],
    ['product=predictions', () => fixture('tides-8652226-mllw.json')],
    ['currents_predictions', () => fixture('currents-act6271-bin1.json')],
  ];
  const hit = table.find(([key]) => url.includes(key));
  if (hit === undefined) throw new Error(`unexpected ${url}`);
  return hit[1]();
};
const snapshot = () => loadCoastal(providers(), { tide: JENNETTE, current: null }, NOW);

describe('weather sheet model (F-WEA-04)', () => {
  it('says the Coastal conditions S01 sentence with nothing cached, and nothing else', () => {
    const m = weatherSheetModel(null, DEFAULT_STATIONS, NOW.getTime(), TZ);
    expect(m.empty).toBe(NO_CACHED_CONDITIONS);
    expect(m.empty).toBe('No cached conditions yet. Connect to the internet and refresh. No forecast or all-clear is implied.');
    expect([m.alerts, m.zone, m.conditions, m.tides]).toEqual([null, [], [], []]);
  });

  it('an empty alert response is NO ALERTS RETURNED and explicitly not an all-clear', async () => {
    const m = weatherSheetModel(await snapshot(), { tide: JENNETTE, current: null }, NOW.getTime(), TZ);
    expect(m.alerts?.kind).toBe('none returned');
    expect(m.alerts?.text).toContain('NO ALERTS RETURNED');
    expect(m.alerts?.text).toContain('not an all-clear');
  });

  it('a stale alert response reads unknown, not clear', async () => {
    const later = Date.parse('2026-09-28T16:00:00Z');
    const m = weatherSheetModel(await snapshot(), { tide: JENNETTE, current: null }, later, TZ);
    expect(m.alerts?.kind).toBe('stale');
    expect(m.alerts?.text).toContain('Alert status unknown');
  });

  it('every value line carries its age and provider; wind, wave and the zone are present', async () => {
    const m = weatherSheetModel(await snapshot(), { tide: JENNETTE, current: null }, NOW.getTime(), TZ);
    expect(m.conditions.map((l) => l.split(':')[0])).toEqual(['Wind speed', 'Wind direction', 'Wave height']);
    for (const l of m.conditions) expect(l).toMatch(/NWS · \d+ (min|h|d) old/);
    expect(m.zone[0]).toMatch(/NWS · \d+ (min|h|d) old/);
    expect(m.tides[0]).toMatch(/NOAA CO-OPS · \d+ (min|h|d) old/);
    expect(m.tides.length).toBe(3);
    expect(m.tides[1]).toMatch(/^(High|Low) water · .* MLLW$/);
  });

  it('a value outside its own period is withheld, never shown as current', async () => {
    const wk = Date.parse('2027-01-01T00:00:00Z');
    const m = weatherSheetModel(await snapshot(), { tide: JENNETTE, current: null }, wk, TZ);
    for (const l of m.conditions) expect(l).toContain('— (no current period)');
    expect(m.zone.join(' ')).toContain('the forecast text is withheld');
    expect(m.tides[0]).toContain('All cached tide predictions are in the past');
  });

  it('cached tides for another station are refused, not shown', async () => {
    const m = weatherSheetModel(await snapshot(), DEFAULT_STATIONS, NOW.getTime(), TZ);
    expect(m.tides[0]).toContain('Tide predictions unavailable');
  });
});

describe('weather sheet wiring', () => {
  it('reads the local cache only and cannot reach the network', () => {
    expect(chart).toContain('createCoastalCache(openLocalDb())');
    expect(chart).toContain('cache.get()');
    for (const src of [model, chrome]) {
      expect(src).not.toMatch(/\bfetch\b|boundedJson|loadCoastal|XMLHttpRequest|WebSocket/);
    }
  });

  it('opens Coastal conditions from a button named Open conditions, and closes first', () => {
    expect(chrome).toContain('label="Open conditions"');
    expect(chart).toContain("router.push('/weather')");
    expect(chart.indexOf('setSheetOpen(null);\n        router.push(\'/weather\')')).toBeGreaterThan(0);
  });

  it('one sheet at a time: legend and weather share one state and a closed-first guard', () => {
    expect(openSheet(null, 'weather')).toBe('weather');
    expect(openSheet('legend', 'weather')).toBe('legend');
    expect(openSheet('weather', 'legend')).toBe('weather');
    expect(chart).toContain('useState<ChartSheet | null>(null)');
    expect(chart).toContain("openSheet(s, 'legend')");
    expect(chart).toContain('if (sheetOpen !== null) return;');
    expect(chart).not.toContain('setLegendOpen');
  });

  it('weather and the microphone live in the context bar, not as extra floating tools', () => {
    expect(chart).toContain("contextTools('YOUR POSITION')");
    expect(chart).toContain('contextTools(`TRIP IN PROGRESS');
    expect(chrome.match(/position: 'absolute'/g)).toHaveLength(3);
  });

  it('the glyphs exist in the installed Ionicons map', () => {
    for (const g of ['mic-outline', 'partly-sunny-outline', 'partly-sunny']) expect(g in (glyphmap as Record<string, number>), g).toBe(true);
  });
});

describe('microphone entry (F-VOC-02, R13)', () => {
  it('only navigates to /command; starting to listen stays on that screen', () => {
    expect(chart).toContain("onMic={() => router.push('/command')}");
    expect(chrome).toContain('label="Local commands" icon="mic-outline"');
    expect(chart).not.toMatch(/expo-speech|speech-recognition|requestPermissions|startListening|useActivity/);
    expect(chrome).not.toMatch(/expo-speech|speech-recognition|requestPermissions|startListening/);
  });
});

import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { advertised, answered, wifi } from './fixtures/garmin/advertisements';
import { initialDiscovery, reduceDiscovery } from '../src/garmin/discovery';

const root = join(__dirname, '..');
const native = join(root, 'modules/plotdeck-network-diagnostics');
const sources = [
  'src/garmin/discovery.ts', 'modules/plotdeck-network-diagnostics/index.ts',
  'modules/plotdeck-network-diagnostics/android/src/main/java/app/plotdeck/network/PlotdeckNetworkDiagnosticsModule.kt',
  'modules/plotdeck-network-diagnostics/ios/PlotdeckNetworkDiagnosticsModule.swift',
].map(path => readFileSync(join(root, path), 'utf8'));

function events(...items: Parameters<typeof reduceDiscovery>[1][]) {
  return items.reduce(reduceDiscovery, initialDiscovery);
}

describe('Garmin D0 evidence tiers', () => {
  it('keeps association alone in tier 1', () => {
    const result = events(wifi);
    expect(result.association.observed).toBe(true);
    expect(result.reachability.observed).toBe(false);
    expect(result.data.observed).toBe(false);
    expect(result.sonar.observed).toBe(false);
  });
  it('does not promote an advertisement without a protocol response', () => {
    const result = events(wifi, advertised);
    expect(result.services).toHaveLength(1);
    expect(result.reachability.observed).toBe(false);
  });
  it('requires a matching advertisement for a response and never promotes decoding', () => {
    expect(events(wifi, answered).reachability.observed).toBe(false);
    const result = events(wifi, advertised, answered);
    expect(result.reachability.observed).toBe(true);
    expect(result.reachability.evidence).toContain('HTTP status line');
    expect(result.reachability.at).toBe('2026-09-28T12:00:00.000Z');
    expect(result.data.observed).toBe(false);
    expect(result.sonar.observed).toBe(false);
  });
  it('does not keep stale observations after a new run', () => {
    expect(reduceDiscovery(events(wifi, advertised, answered), { kind: 'reset' }).reachability.observed).toBe(false);
  });
});

describe('D0 source boundaries', () => {
  it('has no invented host, address, port or URL literal in discovery source', () => {
    for (const source of sources) {
      expect(source).not.toMatch(/(?:https?:\/\/|\b(?:\d{1,3}\.){3}\d{1,3}\b|\b(?:host|address|port)\s*[:=]\s*["']|InetSocketAddress\s*\(\s*["']|NWEndpoint\.Host\s*\(\s*["'])/i);
    }
  });
  it('can start native browsing only through a screen tap and stops on exit', () => {
    const screen = readFileSync(join(root, 'app/boat/garmin.tsx'), 'utf8');
    expect(screen).toMatch(/onPress=\{\(\) => void start\(\)\}/);
    expect(screen).toContain('useFocusEffect');
    expect(screen).toContain('stopDiscovery()');
    expect(sources[2]).toContain('AsyncFunction("start")');
    expect(sources[3]).toContain('AsyncFunction("start")');
    for (const source of sources.slice(2)) expect(source).not.toMatch(/OnCreate|onCreate\s*\(|OnActivityEntersForeground/);
  });
  it('autolinks the module and never writes to an advertised service', () => {
    const config = readFileSync(join(native, 'expo-module.config.json'), 'utf8');
    expect(config).toContain('PlotdeckNetworkDiagnosticsModule');
    for (const source of sources.slice(2)) expect(source).not.toMatch(/["\'](?:POST|PUT|PATCH|DELETE) |sendCommand|upload/i);
    expect(readdirSync(native)).toContain('android');
  });
});

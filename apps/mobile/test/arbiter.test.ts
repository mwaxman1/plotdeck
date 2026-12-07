import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as arbiterModule from '../src/motor/arbiter';
import {
  ARBITER_PROFILE,
  AUTHORITY_SOURCES,
  CommandArbiter,
  NON_AUTHORITY_SOURCES,
  RESULT_STATES,
  TRANSACTIONS,
  evaluate,
  type CommandRequest,
  type CommandResult,
  type LinkState,
  type PolicyContext,
} from '../src/motor/arbiter';
import * as engineModule from '../src/routeEngine';
import { parseLocalIntent } from '../src/voice/localIntent';

const root = join(__dirname, '..');
const read = (rel: string) => readFileSync(join(root, rel), 'utf8');

function filesUnder(rel: string): string[] {
  const abs = join(root, rel);
  if (statSync(abs).isFile()) return [rel];
  return readdirSync(abs).flatMap((name) => filesUnder(join(rel, name)));
}

const request = (over: Partial<CommandRequest> = {}): CommandRequest => ({
  requestId: 'r1',
  transaction: 'stop',
  source: 'operator-local',
  authorityEpoch: 1,
  createdAtMs: 1_000,
  ...over,
});

/** A hypothetical qualified profile, used ONLY to exercise the pure policy guards in isolation. */
const qualifiedCtx = (over: Partial<PolicyContext> = {}): PolicyContext => ({
  profile: { ...ARBITER_PROFILE, transport: 'qualified', maxHoldMs: 500 },
  authorityEpoch: 1,
  outstanding: 0,
  seenRequestIds: new Set(),
  link: 'connected-unverified',
  nowMs: 1_050,
  ...over,
});

function expectFailClosed(result: CommandResult): void {
  expect(result.status).toBe('rejected');
  expect(result.reason).toBe('transport-unqualified');
  expect(result.violations[0]).toBe('transport-unqualified');
}

/** Any byte-shaped value anywhere in a result: typed arrays, buffers, or arrays of octets. */
function findBytes(value: unknown, path = '$'): string | null {
  if (value instanceof ArrayBuffer || ArrayBuffer.isView(value)) return path;
  if (Array.isArray(value)) {
    if (value.length > 0 && value.every((v) => Number.isInteger(v) && v >= 0 && v <= 255)) return path;
    for (const [i, v] of value.entries()) { const hit = findBytes(v, `${path}[${i}]`); if (hit) return hit; }
    return null;
  }
  if (value !== null && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) { const hit = findBytes(v, `${path}.${k}`); if (hit) return hit; }
  }
  return null;
}

describe('arbiter fails closed: no transport is bound', () => {
  it('the capability profile is versioned, frozen and entirely unqualified', () => {
    expect(ARBITER_PROFILE.version).toBe(1);
    expect(ARBITER_PROFILE.transport).toBe('unqualified');
    expect(Object.values(ARBITER_PROFILE.capabilities).every((q) => q === 'unqualified')).toBe(true);
    expect(ARBITER_PROFILE.maxHoldMs).toBeNull();
    expect(Object.isFrozen(ARBITER_PROFILE) && Object.isFrozen(ARBITER_PROFILE.capabilities)).toBe(true);
  });

  it('declares five distinct result states', () => {
    expect([...RESULT_STATES]).toEqual(['accepted', 'written', 'acknowledged', 'observed', 'rejected']);
  });

  it('every transaction from every source over every link state resolves rejected: transport-unqualified', () => {
    const arbiter = new CommandArbiter();
    const links: LinkState[] = ['disconnected', 'connected-unverified', 'fault-takeover-required'];
    let n = 0;
    for (const link of links) {
      arbiter.linkChanged(link);
      const epoch = arbiter.snapshot().authorityEpoch;
      for (const transaction of [...TRANSACTIONS, 'prop-toggle', 'raw-bytes', '']) {
        for (const source of [...AUTHORITY_SOURCES, ...NON_AUTHORITY_SOURCES, 'cloud']) {
          const result = arbiter.submit(request({ requestId: `q${n++}`, transaction, source, authorityEpoch: epoch, createdAtMs: 5_000, holdMs: 100 }), 5_010);
          expectFailClosed(result);
        }
      }
    }
    expect(n).toBeGreaterThan(200);
  });

  it('even a request that passes every other guard is rejected for the transport alone', () => {
    const arbiter = new CommandArbiter();
    arbiter.linkChanged('connected-unverified');
    const result = arbiter.submit(request({ authorityEpoch: arbiter.snapshot().authorityEpoch }), 1_050);
    expectFailClosed(result);
    expect(result.violations).toEqual(['transport-unqualified']);
    expect(arbiter.snapshot().journal).toEqual([result]);
  });

  it('malformed requests still resolve rejected: transport-unqualified with the reason recorded', () => {
    const arbiter = new CommandArbiter();
    for (const bad of [request({ requestId: '' }), request({ authorityEpoch: 1.5 }), request({ createdAtMs: Number.NaN })]) {
      const result = arbiter.submit(bad, 1_050);
      expectFailClosed(result);
      expect(result.violations).toContain('invalid-request');
    }
  });
});

describe('arbiter policy guards (pure, with a hypothetical qualified profile)', () => {
  it('the real profile always yields transport-unqualified first', () => {
    expect(evaluate(request(), qualifiedCtx({ profile: ARBITER_PROFILE }))).toEqual(['transport-unqualified']);
  });

  it('a well-formed request from the operator passes the policy with no violations', () => {
    expect(evaluate(request(), qualifiedCtx())).toEqual([]);
  });

  it('rejects unknown transactions explicitly instead of interpreting them', () => {
    for (const transaction of ['prop-toggle', 'sendBytes', 'STOP', 'navigate']) {
      expect(evaluate(request({ transaction }), qualifiedCtx())).toEqual(['unknown-transaction']);
    }
  });

  it('a new authority epoch invalidates requests made under the old one', () => {
    expect(evaluate(request({ authorityEpoch: 1 }), qualifiedCtx({ authorityEpoch: 2 }))).toEqual(['authority-epoch-superseded']);
    const arbiter = new CommandArbiter();
    const before = arbiter.snapshot().authorityEpoch;
    expect(arbiter.submit(request({ requestId: 'a', authorityEpoch: before }), 1_050).violations).not.toContain('authority-epoch-superseded');
    arbiter.newAuthorityEpoch();
    expect(arbiter.submit(request({ requestId: 'b', authorityEpoch: before }), 1_050).violations).toContain('authority-epoch-superseded');
  });

  it('stale and future-dated requests expire', () => {
    const expiry = ARBITER_PROFILE.intentExpiryMs;
    expect(evaluate(request(), qualifiedCtx({ nowMs: 1_000 + expiry }))).toEqual([]);
    expect(evaluate(request(), qualifiedCtx({ nowMs: 1_001 + expiry }))).toEqual(['expired']);
    expect(evaluate(request(), qualifiedCtx({ nowMs: 999 }))).toEqual(['expired']);
  });

  it('enforces the outstanding-transaction queue bound', () => {
    expect(ARBITER_PROFILE.maxOutstanding).toBe(1);
    expect(evaluate(request(), qualifiedCtx({ outstanding: 1 }))).toEqual(['queue-full']);
  });

  it('rejects a reused request id', () => {
    expect(evaluate(request(), qualifiedCtx({ seenRequestIds: new Set(['r1']) }))).toEqual(['duplicate-request-id']);
    const arbiter = new CommandArbiter();
    arbiter.submit(request(), 1_050);
    expect(arbiter.submit(request(), 1_060).violations).toContain('duplicate-request-id');
  });

  it('disconnected and faulted links refuse commands; a fault latches until cleared', () => {
    expect(evaluate(request(), qualifiedCtx({ link: 'disconnected' }))).toEqual(['link-not-ready']);
    expect(evaluate(request(), qualifiedCtx({ link: 'fault-takeover-required' }))).toEqual(['fault-latched']);
    const arbiter = new CommandArbiter();
    arbiter.linkChanged('fault-takeover-required');
    arbiter.linkChanged('connected-unverified');
    expect(arbiter.snapshot().link).toBe('fault-takeover-required');
    arbiter.clearFault();
    expect(arbiter.snapshot().link).toBe('disconnected');
  });

  it('every link change starts a new authority epoch', () => {
    const arbiter = new CommandArbiter();
    const seen = [arbiter.snapshot().authorityEpoch];
    for (const link of ['connected-unverified', 'disconnected', 'fault-takeover-required'] as const) {
      arbiter.linkChanged(link);
      seen.push(arbiter.snapshot().authorityEpoch);
    }
    expect(new Set(seen).size).toBe(4);
  });

  it('steering holds need a measured hold limit and a bounded duration', () => {
    expect(evaluate(request({ transaction: 'steer-left-hold', holdMs: 200 }), qualifiedCtx())).toEqual([]);
    expect(evaluate(request({ transaction: 'steer-left-hold', holdMs: 900 }), qualifiedCtx())).toEqual(['hold-out-of-bounds']);
    expect(evaluate(request({ transaction: 'steer-right-hold' }), qualifiedCtx())).toEqual(['hold-out-of-bounds']);
    const unmeasured = qualifiedCtx({ profile: { ...ARBITER_PROFILE, transport: 'qualified' } });
    expect(evaluate(request({ transaction: 'steer-left-hold', holdMs: 200 }), unmeasured)).toEqual(['hold-limit-unmeasured']);
  });

  it('declares a native-owned release deadline and owns no JS timer', () => {
    const result = new CommandArbiter().submit(request({ transaction: 'steer-right-hold', holdMs: 300 }), 1_050);
    expectFailClosed(result);
    expect(result.releaseDeadline).toEqual({ owner: 'native', atMs: 1_300 });
    expect(result.violations).toContain('hold-limit-unmeasured');
    expect(read('src/motor/arbiter.ts')).not.toMatch(/setTimeout|setInterval|requestAnimationFrame/);
  });
});

/** The static half of every negative test: the input's modules cannot even reach the arbiter or engine. */
function expectNoMotorImport(paths: string[]): void {
  const files = paths.flatMap(filesUnder).filter((f) => /\.(ts|tsx)$/.test(f));
  expect(files.length).toBeGreaterThan(0);
  for (const file of files) {
    expect(read(file), file).not.toMatch(/motor\/arbiter|routeEngine/);
  }
}

function expectSourceCannotArm(source: string): void {
  const arbiter = new CommandArbiter();
  arbiter.linkChanged('connected-unverified');
  const epoch = arbiter.snapshot().authorityEpoch;
  for (const transaction of TRANSACTIONS) {
    const result = arbiter.submit(request({ requestId: `${source}-${transaction}`, transaction, source, authorityEpoch: epoch, holdMs: 100 }), 1_050);
    expectFailClosed(result);
    expect(result.violations).toContain('source-has-no-authority');
  }
  expect(evaluate(request({ transaction: 'arm', source }), qualifiedCtx())).toEqual(['source-has-no-authority']);
}

describe('inputs with no actuator authority cannot arm or execute', () => {
  it('voice cannot arm or execute', () => {
    expectSourceCannotArm('voice');
    expectNoMotorImport(['src/voice']);
    expect(parseLocalIntent('arm the motor')).toEqual({ kind: 'unavailable', reason: expect.stringContaining('Motor and navigation commands are not available') });
  });

  it('weather cannot arm or execute', () => {
    expectSourceCannotArm('weather');
    expectNoMotorImport(['src/weather', 'app/weather.tsx']);
  });

  it('crew and sync cannot arm or execute', () => {
    expectSourceCannotArm('crew');
    expectNoMotorImport(['src/sync', 'src/crew', 'src/state/CrewSession.tsx', 'app/(tabs)/crew.tsx', 'app/crew']);
  });

  it('GPX import cannot arm or execute', () => {
    expectSourceCannotArm('gpx-import');
    expectNoMotorImport(['src/gpx.ts', 'src/garmin', 'app/import.tsx']);
  });

  it('route editing cannot arm or execute', () => {
    expectSourceCannotArm('route-edit');
    expectNoMotorImport(['src/routeDraft.ts', 'src/routeGuidance.ts', 'app/route']);
    // The engine takes a frozen revision; editing the source array afterwards changes nothing.
    expect(engineModule.LIVE_EXECUTION.available).toBe(false);
  });

  it('UI events cannot arm or execute', () => {
    expectSourceCannotArm('ui-event');
    expectNoMotorImport(['app']);
  });
});

describe('no-bytes guard for the policy layer', () => {
  const newFiles = ['src/motor/arbiter.ts', 'src/routeEngine.ts'];

  it('new files have no byte, frame, stream, network or native surface', () => {
    for (const file of newFiles) {
      const text = read(file);
      expect(text, file).not.toMatch(/Uint8Array|ArrayBuffer|DataView|Buffer\b|\.write\s*\(|OutputStream|send[A-Z(]|encode|serialize|fromCharCode|charCodeAt/);
      expect(text, file).not.toMatch(/0x[0-9a-f]{2}/i);
      expect(text, file).not.toMatch(/\/frames'|motorState|observations|plotdeck-motor|expo-modules|requireNativeModule|fetch\(|WebSocket|XMLHttpRequest/);
    }
  });

  it('export surfaces are exactly the policy and simulator allowlists', () => {
    expect(Object.keys(arbiterModule).sort()).toEqual(
      ['ARBITER_PROFILE', 'AUTHORITY_SOURCES', 'CommandArbiter', 'NON_AUTHORITY_SOURCES', 'RESULT_STATES', 'TRANSACTIONS', 'evaluate'].sort());
    expect(Object.keys(engineModule).sort()).toEqual(
      ['DEFAULT_ENGINE_POLICY', 'LIVE_EXECUTION', 'planRoute', 'simulate', 'step'].sort());
    expect(Object.getOwnPropertyNames(CommandArbiter.prototype).sort()).toEqual(
      ['clearFault', 'constructor', 'linkChanged', 'newAuthorityEpoch', 'snapshot', 'submit']);
  });

  it('no arbiter output carries byte-shaped data', () => {
    const arbiter = new CommandArbiter();
    arbiter.linkChanged('connected-unverified');
    const epoch = arbiter.snapshot().authorityEpoch;
    for (const [i, transaction] of TRANSACTIONS.entries()) {
      const result = arbiter.submit(request({ requestId: `b${i}`, transaction, authorityEpoch: epoch, holdMs: 100 }), 1_050);
      expect(findBytes(result)).toBeNull();
    }
    expect(findBytes(arbiter.snapshot())).toBeNull();
    expect(findBytes(ARBITER_PROFILE)).toBeNull();
    expect(findBytes({ bytes: [0xdb, 0xff] })).toBe('$.bytes'); // the scanner itself detects bytes
  });
});

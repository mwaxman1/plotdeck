import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BUILD_VARIANTS, presentBuildMode } from '../src/buildmode';
import { MOTOR_TRANSPORT_STATUS } from '../src/motor/motorState';

const read = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8');
const panel = read('app/boat/motor.tsx');
const diagnostics = read('app/boat/motor-diagnostics.tsx');

/** Everything in the module wrapper that opens a link or writes bytes. */
const TRANSMITTING = ['sendMotorSessionHandshake', 'connectMotorDiagnostic', 'disconnectMotorDiagnostic', 'addMotorDiagnosticListener'];

describe('decision D3: the Motor panel transmits nothing; diagnostics live on their own route', () => {
  it('the Motor panel imports no link or send function, so its read-only entry label is true', () => {
    for (const name of TRANSMITTING) expect(panel, name).not.toContain(name);
    expect(panel).not.toMatch(/HandshakeProbe|Send session handshake/);
  });

  it('the Boat tab still enters it as read-only, and it links to diagnostics', () => {
    // the Boat tab's Motor area row (src/boatAreas.ts) says read-only / no control and enters /boat/motor
    const row = read('src/boatAreas.ts');
    expect(row).toContain("title: 'Motor panel'");
    expect(row).toContain('Read-only, no control.');
    expect(read('app/(tabs)/boat.tsx')).toContain("motor: () => router.push('/boat/motor')");
    expect(panel).toContain("router.push('/boat/motor-diagnostics')");
  });

  it('link inspection, the handshake probe and capture replay are on screen 28, which is registered', () => {
    for (const name of ['sendMotorSessionHandshake', 'connectMotorDiagnostic', 'CAPTURE REPLAY — not live bytes', 'Inspect bonded devices']) {
      expect(diagnostics, name).toContain(name);
    }
    expect(read('app/_layout.tsx')).toContain('<Stack.Screen name="boat/motor-diagnostics" />');
  });
});

describe('decision D1, option B: no handshake in the simulated build', () => {
  it('only non-simulated builds carry the probe', () => {
    expect(presentBuildMode('preview-sim').handshakeProbe).toBe(false);
    expect(presentBuildMode('development').handshakeProbe).toBe(true);
    expect(presentBuildMode('preview-live').handshakeProbe).toBe(true);
  });

  it('every send path refuses before doing anything when the build has no probe', () => {
    // offer, Frame A send, and the computed Frame B effect each return first.
    expect(diagnostics).toContain('function offerHandshakeSend() {\n    if (!mode.handshakeProbe || active === null) return;');
    expect(diagnostics).toContain('async function sendEmptyHandshake() {\n    if (!mode.handshakeProbe || active === null) return;');
    expect(diagnostics).toMatch(/useEffect\(\(\) => \{\n\s*if \(!mode\.handshakeProbe\) return;\n\s*if \(!hand\.armed/);
  });

  it('the probe panel is not rendered at all without it', () => {
    expect(diagnostics).toContain("{!mode.handshakeProbe || Platform.OS !== 'android' || active === null ? null : (");
  });

  it('the standing notice never claims a transmit the build cannot make, nor denies one it can', () => {
    expect(diagnostics).toContain('mode.handshakeProbe ? DIAGNOSTICS_NOTICE.transmits : DIAGNOSTICS_NOTICE.receiveOnly');
    expect(diagnostics).toMatch(/receiveOnly: '[^']*cannot transmit/);
    expect(diagnostics).toMatch(/transmits: 'Developer tool\. This screen can transmit the session handshake/);
  });

  it('build labels and the transport note say what can be transmitted (rule R11)', () => {
    expect(MOTOR_TRANSPORT_STATUS).not.toContain('no byte sender');
    expect(MOTOR_TRANSPORT_STATUS).toContain('simulated builds cannot transmit');
    for (const variant of BUILD_VARIANTS) {
      const mode = presentBuildMode(variant);
      if (mode.handshakeProbe) expect(mode.motorLine, variant).toContain('session handshake');
      else expect(mode.motorLine, variant).not.toMatch(/transmit|handshake/);
    }
  });
});

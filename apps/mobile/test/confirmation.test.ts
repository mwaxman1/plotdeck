import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CONFIRMATION_WINDOW_MS, confirmationProblem, previewLocalCommand } from '../src/voice/confirmation';

const now = Date.parse('2026-09-27T20:00:00Z');
const fix = { lat: 35.795, lon: -75.5483, accuracyM: 8, observedAt: new Date(now).toISOString() };

describe('local command confirmation', () => {
  it('pins the speech call site to on-device recognition and no audio persistence', () => {
    const screen = readFileSync(join(process.cwd(), 'app', 'command.tsx'), 'utf8');
    expect(screen).toContain('requiresOnDeviceRecognition: true');
    expect(screen).toContain('requestMicrophonePermissionsAsync');
    expect(screen).not.toContain('recordingOptions');
  });
  it('keeps motor, negation and ambiguous speech inert', () => {
    expect(previewLocalCommand('start motor', fix, now).kind).toBe('rejected');
    expect(previewLocalCommand("don't mark catch", fix, now).kind).toBe('rejected');
    expect(previewLocalCommand('maybe mark catch', fix, now).kind).toBe('rejected');
  });
  it('freezes request-time fix and rejects stale spot position', () => {
    const preview = previewLocalCommand('mark spot', fix, now);
    expect(preview.kind).toBe('pending');
    if (preview.kind === 'pending') expect(preview.command.fixAtRequest).toEqual(fix);
    expect(previewLocalCommand('mark spot', fix, now + 60_000).kind).toBe('rejected');
  });
  it('allows catch without a location, but never silently claims one', () => {
    const preview = previewLocalCommand('mark catch', null, now);
    expect(preview.kind).toBe('pending');
    if (preview.kind === 'pending') expect(preview.command.fixAtRequest).toBeNull();
  });
  it('expires and invalidates changed transcripts', () => {
    const preview = previewLocalCommand('mark catch', fix, now);
    if (preview.kind !== 'pending') throw new Error('fixture failed');
    expect(confirmationProblem(preview.command, 'mark catch', now + CONFIRMATION_WINDOW_MS)).toBeNull();
    expect(confirmationProblem(preview.command, 'mark catch', now + CONFIRMATION_WINDOW_MS + 1)).toMatch(/expired/);
    expect(confirmationProblem(preview.command, 'mark spot', now + 100)).toMatch(/changed/);
    expect(confirmationProblem(preview.command, 'log catch', now + 100)).toMatch(/changed/);
    expect(confirmationProblem({ ...preview.command, kind: 'spot' }, 'mark catch', now + 100)).toMatch(/changed/);
    expect(confirmationProblem({ ...preview.command, fixAtRequest: null }, 'mark catch', now + 100)).toMatch(/changed/);
    expect(confirmationProblem(preview.command, 'mark catch', now - 1)).toMatch(/expired/);
  });
});


describe('confirmation countdown (F-VOC-01)', () => {
  it('counts whole seconds down to 0 and never below', async () => {
    const { secondsLeft, CONFIRMATION_WINDOW_MS } = await import('../src/voice/confirmation');
    const pending = { phrase: 'mark catch', kind: 'catch' as const, issuedAtMs: 1_000_000, fixAtRequest: null, argumentHash: 'x' };
    expect(secondsLeft(pending, 1_000_000)).toBe(15);
    expect(secondsLeft(pending, 1_000_000 + 14_001)).toBe(1);
    expect(secondsLeft(pending, 1_000_000 + CONFIRMATION_WINDOW_MS)).toBe(0);
    expect(secondsLeft(pending, 1_000_000 + 60_000)).toBe(0);
  });

  it('the screen fills only one action: Listen while nothing is pending, Confirm while a preview is', async () => {
    const { readFileSync } = await import('node:fs');
    const { join } = await import('node:path');
    const screen = readFileSync(join(__dirname, '../app/command.tsx'), 'utf8');
    expect(screen).toContain("tone={pending === null ? 'primary' : 'default'}");
    expect(screen).toContain('label={`Confirm ${pending.kind} within ${secondsLeft(pending, now)} s`}');
    expect(screen).toContain('label="Preview again"');
  });
});

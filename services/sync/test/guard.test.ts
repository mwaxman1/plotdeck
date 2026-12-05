import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { describe, expect, it } from 'vitest';
import { routeSpecs } from '../src/app.ts';
import { DevAuthDisabled, createState, devAllowed } from '../src/state.ts';

const root = fileURLToPath(new URL('..', import.meta.url));

describe('safety boundary', () => {
  it('router has no actuation reachability', () => {
    const specs = routeSpecs();
    expect(specs).toHaveLength(18);
    for (const spec of specs) {
      const value = spec.join(' ').toLowerCase();
      for (const forbidden of ['motor', 'actuat', 'command', 'execute', 'send_bytes', 'forward_bytes']) {
        expect(value, `forbidden route: ${value}`).not.toContain(forbidden);
      }
    }
    // Route handlers, the shared contract and the mobile uploader may not import an actuation module.
    for (const dir of [join(root, 'src'), join(root, '../../packages/sync-contract/src'), join(root, '../../apps/mobile/src/sync')]) {
      for (const name of readdirSync(dir)) {
        const lines = readFileSync(join(dir, name), 'utf8').split('\n');
        for (const line of lines.filter((l) => !l.trimStart().startsWith('//') && !l.trimStart().startsWith('*'))) {
          for (const forbidden of ['motor', 'actuat', 'route_engine', 'route_execution', 'send_bytes', 'forward_bytes']) {
            expect(line.toLowerCase(), `forbidden sync source: ${join(dir, name)}`).not.toContain(forbidden);
          }
        }
      }
    }
  });

  it('dev auth fails closed', () => {
    expect(devAllowed('development')).toBe(true);
    const pool = new pg.Pool({ connectionString: 'postgres://dev:dev@localhost/dev' });
    for (const env of ['production', 'preview', '', 'Development']) {
      expect(devAllowed(env)).toBe(false);
      expect(() => createState(pool, env, 'dev-only-placeholder-secret-32-bytes')).toThrow(DevAuthDisabled);
    }
    expect(() => createState(pool, 'development', 'short')).toThrow(DevAuthDisabled);
  });
});

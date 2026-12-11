// Copies of the design system's built files live in each app, pinned to one mwaxman1/design commit.
// The app's design.lock.json records that commit and, for each copied file, where it came from and
// its SHA-256. This script is the canonical copy: an app keeps it at tools/design_sync.mjs and the
// lock at its repo root (docs/consuming-tokens.md).
//
//   node tools/design_sync.mjs                         check the copies against the lock
//   node tools/design_sync.mjs --upstream <design>     also check the lock against a design checkout at
//                                                      the pinned commit, and say whether those files
//                                                      have changed since
//   node tools/design_sync.mjs --update <design> [rev] copy every locked file again from rev (default
//                                                      HEAD) and rewrite the lock
//
// The default check needs nothing but the app repo, so its CI runs it. A local edit to a copy fails it:
// change the token in mwaxman1/design, then --update.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = process.env.DESIGN_SYNC_ROOT ?? fileURLToPath(new URL('..', import.meta.url));
const LOCK = join(ROOT, 'design.lock.json');
const sha = (buf) => createHash('sha256').update(buf).digest('hex');
const show = (dir, rev, path) => execFileSync('git', ['-C', dir, 'show', `${rev}:${path}`]);

const lock = JSON.parse(readFileSync(LOCK, 'utf8'));
const args = process.argv.slice(2);

if (args[0] === '--update') {
  const dir = args[1];
  const commit = execFileSync('git', ['-C', dir, 'rev-parse', args[2] ?? 'HEAD']).toString().trim();
  for (const [dest, entry] of Object.entries(lock.files)) {
    const buf = show(dir, commit, entry.from);
    mkdirSync(dirname(join(ROOT, dest)), { recursive: true });
    writeFileSync(join(ROOT, dest), buf);
    entry.sha256 = sha(buf);
  }
  lock.commit = commit;
  writeFileSync(LOCK, JSON.stringify(lock, null, 2) + '\n');
  console.log(`copied ${Object.keys(lock.files).length} file(s) from mwaxman1/design ${commit}`);
  process.exit(0);
}

const errors = [];
for (const [dest, entry] of Object.entries(lock.files)) {
  const path = join(ROOT, dest);
  if (!existsSync(path)) errors.push(`${dest}: missing (copy of ${entry.from})`);
  else if (sha(readFileSync(path)) !== entry.sha256)
    errors.push(`${dest}: differs from mwaxman1/design ${lock.commit.slice(0, 7)} ${entry.from} (change the token in the design repo, then --update)`);
}

if (args[0] === '--upstream') {
  const dir = args[1];
  for (const [dest, entry] of Object.entries(lock.files)) {
    if (sha(show(dir, lock.commit, entry.from)) !== entry.sha256) errors.push(`${dest}: the lock does not match ${entry.from} at ${lock.commit}`);
    const newer = execFileSync('git', ['-C', dir, 'log', '--oneline', `${lock.commit}..HEAD`, '--', entry.from]).toString().trim();
    if (newer !== '') console.log(`note: ${entry.from} has changed since ${lock.commit.slice(0, 7)}:\n${newer}`);
  }
}

if (errors.length > 0) {
  console.error(errors.join('\n'));
  process.exit(1);
}
console.log(`design: ${Object.keys(lock.files).length} file(s) match mwaxman1/design ${lock.commit.slice(0, 7)}`);

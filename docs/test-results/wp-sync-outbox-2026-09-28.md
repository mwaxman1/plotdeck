# WP-08 mobile outbox — 2026-09-28

## Feature status

| Files | Test | Status |
| --- | --- | --- |
| `apps/mobile/src/db/migrations.ts`, `apps/mobile/src/sync/outbox.ts` | `apps/mobile/test/outbox.test.ts`: op replay, restart persistence, retry cap and bounded backoff | PASS, real SQLite files |
| `apps/mobile/src/sync/outbox.ts`, `apps/mobile/src/db/migrations.ts` | `apps/mobile/test/outbox.test.ts`: tombstone survives restart, rejects remote resurrection; geometry conflict creates one new reviewable draft and preserves the local draft and revision | PASS, real SQLite files |
| `apps/mobile/src/sync/outbox.ts` | `apps/mobile/test/outbox.test.ts`: fixed data-only entity types; rejects motor entity and extra command fields, including inside route points | PASS; no motor path |
| `apps/mobile/src/state/AppState.tsx`, `apps/mobile/app/(tabs)/crew.tsx` | `apps/mobile/test/outbox.test.ts`: terminal failures retain a reason; `apps/mobile/test/routes.test.ts`: five-tab pin | PASS; failed operations shown on Crew screen |
| `apps/mobile/src/backup.ts` | `apps/mobile/test/backup.test.ts`: pending delete and tombstone survive replace; merge keeps this phone's sync queue | PASS, real SQLite backup files |

## Local commands and results

| Command | Result |
| --- | --- |
| `npm test -w @plotdeck/mobile -- test/outbox.test.ts` before implementation | FAIL: module absent (tests first) |
| `npm test -w @plotdeck/mobile -- test/outbox.test.ts` | PASS: 7/7 |
| `npm test -w @plotdeck/mobile -- test/backup.test.ts` | PASS: 10/10 |
| `npm run typecheck` | PASS, exit 0 |
| `npm test` | PASS: 446/446, 36/36 files; includes five-tab pin |
| `git diff --check` | PASS |

Mutation checks: ten temporary source mutations, each restored after its targeted `npm test -w @plotdeck/mobile -- <test-file> -t <case>` failed: duplicate replay, acknowledgment replay, retry cap, backoff bound, offline pending state, conflict fork, tombstone gate, entity allowlist, payload-field allowlist, and backup merge isolation. All ten were caught.

## NOT RUN

- Live server round-trip and two-client consent/revocation test: slice 16.
- Phone sharing/device test: account and sharing flow is not enabled.
- GitHub Actions CI: blocked by the repository account billing problem; local gates above are the available evidence. No workflow push trigger was changed.
- Rust `cargo test`: `services/sync` was not touched in this slice.

Status: changed; committed and pushed to `slice15-outbox`; unfinished: live round-trip and device tests (slice 16).

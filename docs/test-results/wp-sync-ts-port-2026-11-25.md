# Sync service ported from Rust to TypeScript (PD-D15)

November 25, 2026. Branch `claude/sync-ts`, based on `027dcec` (`origin/main`). Node 22.23.4. Local database: disposable `postgis/postgis:16-3.4` (PostGIS 3.4) with placeholder credentials and synthetic data; nothing private is committed. **This is NOT a production security pass**: the dev-only HMAC identity fixture is unchanged in purpose and still refuses anything but `APP_ENV=development`.

## What changed

- `services/sync` is now a Node workspace (`@plotdeck/sync`): `src/state.ts` (state, dev identity, transactions), `src/app.ts` (router, entity routes, `/live` upgrade, migrations, expiry), `src/crew.ts` (consent and sharing), `src/main.ts` (`migrate-up | migrate-down | prune-positions | serve`). It runs with Node's built-in type stripping; there is no build step. Dependencies: `pg`, `ws`.
- `packages/sync-contract` (`@plotdeck/sync-contract`) is new and dependency-free. It holds the precision and category lists, limits, request/response types and the share/position validators. The service enforces them; `apps/mobile/src/sync/crew.ts` imports the same limits and checks every payload it builds with the service's validator before upload. This replaces the hand-copied Rust/TypeScript pair.
- Same `/v1` routes (18), same SQL and the same migration files, unchanged. The Rust crate, `Cargo.toml` and `Cargo.lock` are removed; the `sync-service` CI job runs `npm` instead of `cargo`.
- Size: 965 lines of Rust source became 780 lines of TypeScript (service plus contract); the 1,284-line Rust test file became 432 lines of tests.

## Behaviour differences, deliberate

| Area | Rust | TypeScript |
| --- | --- | --- |
| Share label limit | 120 UTF-8 bytes on the server, 120 UTF-16 units on the phone | 120 UTF-16 units on both, from one definition |
| Production build guard | `option_env!("APP_ENV")` also checked at compile time | No compile step; the runtime check (`APP_ENV === 'development'` and a 16-byte secret) is the guard, tested in `guard.test.ts` |
| Publisher grant to an inactive member | Refused by an extra lookup and again by the `UPDATE ... WHERE` | Refused by the `UPDATE ... WHERE` alone (the lookup was redundant; mutation proved no test could tell them apart) |

Request rejections keep axum's shape: unknown path 404, wrong method 405, malformed UUID path parameter 400, bad JSON 400, non-JSON content type 415, wrong typed-body shape 422.

## Tests

`services/sync/test/service.test.ts` ports every Rust integration test, against the real database, over real HTTP and real WebSockets. It adds four checks the Rust suite did not have:

- a member cannot grant itself publisher, and an owner who has left the crew cannot grant;
- a revoked recipient's open socket receives no later **position** (the Rust suite only covered shares);
- malformed requests (bad UUID, wrong method, extra body field, bad JSON, unknown path).

`services/sync/test/guard.test.ts` keeps the route and source guard (no motor, actuation or byte-forwarding route or import in the service, the contract or `apps/mobile/src/sync`) and the dev-auth fail-closed test. `apps/mobile/test/sync-contract.test.ts` proves every position and share the phone can build, for every category and precision, passes the service's validator.

## Mutation checks (each applied alone, suite run, file restored)

| Guard removed | Result |
| --- | --- |
| `publisher` required to share | killed |
| category flag-off withdraws that category's shares | killed |
| later member sees no history (`created_at >= joined_at`) | killed |
| coarse-point check for approximate/delayed | killed |
| delayed precision holds fixes 15 min | killed |
| exact payload keys (refuses EXIF and extra fields) | killed |
| recipient membership rechecked for live positions | survived the ported Rust tests; killed after the added test |
| only the crew owner grants publisher | survived the ported Rust tests; killed after the added test |
| an owner who left cannot grant publisher | survived; killed after the added test |
| share immutability (changed body on a used id is 409) | killed |
| entity read scoped to owner (IDOR) | killed |
| dev auth allowed outside `development` | killed |
| forbidden route added to the table | killed |
| forbidden word in service source | killed |
| phone stops rounding approximate points | killed by the phone's own contract check (12 tests) |

## Commands and results

| Command | Result |
| --- | --- |
| `node src/main.ts migrate-up` (in `services/sync`, disposable `DATABASE_URL`) | PASS |
| `npm run test -w @plotdeck/sync` | PASS, 23 tests in 2 files |
| `npm run typecheck` (mobile and sync) | PASS |
| `npm test` (mobile) | PASS, see the final run in the PR description |
| `npx expo export --platform android` (apps/mobile) | PASS; the bundle contains the contract module, so Metro resolves the workspace package |
| `npx expo export --platform ios` | NOT RUN locally (CI runs it) |
| EAS/native build, S22, iPhone | NOT RUN |
| Two real phones against a running service | NOT RUN |

## Local environment note

On this host, Docker's default AppArmor profile denies signals between processes inside a container (`sleep & kill` fails with "Permission denied" under `docker-default` and succeeds unconfined). Every PostGIS container started under the default profile hangs in its entrypoint, including the long-running local ones. The test database here was run with `--security-opt apparmor=unconfined`, bound to `127.0.0.1` and removed afterwards. The self-hosted runner's `sync-service` service container is subject to the same fault; it is a host problem and is independent of the service language.

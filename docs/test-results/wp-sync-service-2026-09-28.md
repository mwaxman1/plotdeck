# WP-08 slice 14 — private sync service skeleton

September 28, 2026. Branch `slice14-sync`, based on `7184c2c`. Rust 1.98.1. Local database: disposable `postgis/postgis:17-3.5` with placeholder credentials and synthetic geometry. No private positions or secrets are committed.

## Feature and test evidence

| Entity | `/v1` routes | Automated test |
| --- | --- | --- |
| Accounts | `GET/PUT/DELETE /v1/accounts/{id}` | `database_contract`: owner A read/write/tombstone; B guessed ID read/write/delete denied; replay unchanged |
| Devices | `GET/PUT/DELETE /v1/devices/{id}` | Same per-entity IDOR, replay and tombstone loop |
| Memberships | `GET/PUT/DELETE /v1/memberships/{id}` | Same loop; schema defaults publisher grant to false |
| Invitations | `GET/PUT/DELETE /v1/invitations/{id}` | Same loop; expiry/revocation columns |
| Share grants | `GET/PUT/DELETE /v1/share-grants/{id}` | Same loop; category flags and precision enum in schema |
| Mark shares | `GET/PUT/DELETE /v1/mark-shares/{id}` | Same loop; PostGIS point round-trip |
| Catch shares | `GET/PUT/DELETE /v1/catch-shares/{id}` | Same loop |
| Route revision shares | `GET/PUT/DELETE /v1/route-revision-shares/{id}` | Same loop; PostGIS line round-trip |
| Live positions | `GET/PUT/DELETE /v1/live-positions/{id}` | Same loop; expired read denied and TTL deletion |
| Outbox receipts | `GET/PUT/DELETE /v1/outbox-receipts/{id}` | Same loop; unique `(owner_id, client_op_id)` |
| Health | `GET /v1/health` | `database_contract`: HTTP 200 |

`services/sync/migrations/0001_init.up.sql` and `.down.sql` apply, roll back, then reapply against PostGIS. The binary accepts `migrate-up`, `migrate-down`, `prune-positions`, and `serve`. Serving prunes expired positions every minute; reads reject expired rows immediately. The SQLx query layer uses runtime-checked, bound queries because table names are selected from a fixed allowlist and PostGIS tests require a live database. CI runs the same queries against a disposable PostGIS service.

The dev fixture uses one-hour HMAC-signed bearer tokens with a local `DEV_AUTH_SECRET`; the server binds to loopback and refuses `serve` unless `APP_ENV=development`. A test asserts non-development environments cannot construct the fixture. **This is NOT a production security pass.** No production identity provider is chosen.

## Router guard

`route_specs()` is the router's registration source: one health route and three versioned entity methods. `router_has_no_actuation_reachability` checks every registered method/path/handler and every service source file for forbidden control modules or byte-forwarding code. Mutation check: appending a forbidden module marker to `services/sync/src/lib.rs` made the guard fail (exit 101, `forbidden reachable source: lib.rs`); the file was restored. There is no cloud control endpoint or route execution handler.

## Commands and results

| Command | Result |
| --- | --- |
| `cargo run -p plotdeck-sync -- migrate-down` then `migrate-up` with disposable `DATABASE_URL` | PASS |
| `APP_ENV=development DATABASE_URL=<disposable local PostGIS> cargo test -p plotdeck-sync` | PASS, 3 integration tests |
| `APP_ENV=production cargo test -p plotdeck-sync dev_auth_fails_closed` | PASS; compile-time production build rejects the dev fixture |
| `cargo fmt --check` | PASS |
| `APP_ENV=development cargo clippy -p plotdeck-sync --all-targets -- -D warnings` | PASS |
| `npm run typecheck` | PASS after restoring two lockfile-declared packages missing from the shared local `node_modules` symlink; no package files changed |
| `npm test` | PASS, 438 tests in 35 files |
| `python -m unittest discover -s tests -p 'test_*.py'` | PASS, 52 tests |
| `python3.12` venv with `tools/chartpack/requirements.txt`; `python -m unittest discover -s tools/chartpack/tests -p 'test_*.py'` | PASS, 28 tests |
| GitHub Actions `sync-service` | **NOT RUN**: [run 36479687716](https://github.com/mwaxman1/plotdeck/actions/runs/36479687716) ended before any job started. GitHub reported failed account payments or spending limit for `sync-service`, `checks`, and `chartpack`; `android-native` was skipped. CI is not green. |

## NOT RUN / unfinished

Production identity, deployment, real invitees, two-phone consent, WebSocket delivery/revocation, recipient sharing, private object storage, mobile outbox integration, and production load tests. Those are later WP-08 slices. This service currently stores owner-scoped records; it does not deliver them to friends.

Status: changed and committed as one slice; pushed to `slice14-sync`; unfinished CI execution (account billing block), production identity and live sharing.

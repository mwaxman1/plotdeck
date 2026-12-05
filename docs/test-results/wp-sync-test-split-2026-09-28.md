# WP-08 slice 22b: split the nested sync service tests

September 28, 2026. Branch `slice22b-split-tests`, based on `fcf2f3b`. Rust 1.98.1 (stable). Database: local disposable container `plotdeck-sync-pg` (`postgis/postgis:16-3.4`) at `127.0.0.1:55432/plotdeck_test` with placeholder credentials and synthetic data. This slice changes tests only. `services/sync/src/` and the migrations are unchanged.

**CI: NOT RUN.** GitHub Actions is blocked by the billing-cycle limit until October 1. Every result below comes from local runs on this machine.

## Defect

On `fcf2f3b`, `services/sync/tests/service.rs` had three test functions. `database_contract` held the migration checks, the generic sync routes, PostGIS, and (through the `two_clients` helper) the whole crew, consent, privacy, IDOR, socket and TTL suite. The first failing assertion stopped all later ones, and the report named only `database_contract`.

## Before and after

| | Test functions (`#[tokio::test]` + `#[test]`) | `grep -c assert tests/service.rs` |
| --- | --- | --- |
| Before (`fcf2f3b`) | 3 | 86 |
| After | 21 | 90 |

No assertion was removed or weakened. Each original assertion keeps its expected status or value and its message, and appears in the test that owns it. The count rose by 4 for two reasons. Setup steps that some tests share now run through helpers (`create_invite`, `join`, `put_ok`, `post_ok`), and those helpers assert the status that the original inline code asserted. The consent test also ends with one extra check: once every gate is chosen, the same mark share returns 200. Without it, a server that always refused would pass the test.

| New test | Original content (line numbers from `fcf2f3b`) |
| --- | --- |
| `migrations_round_trip_schema` | 48–55: down/up, `share_grants` exists, down removes it, up again |
| `health_open_and_forged_token_refused` | 65–77 |
| `sync_kinds_are_idempotent_owner_scoped_and_tombstoned` | 78–130: per-kind replay, duplicate op, cross-user IDOR, tombstone |
| `postgis_geometries_round_trip` | 132–150 |
| `expired_live_position_is_hidden_and_swept` | 151–166 |
| `crew_invites_refuse_strangers_expired_and_revoked` | 174–273 |
| `generic_sync_routes_do_not_bypass_crew` | 275–300 |
| `joining_publishes_nothing_and_consent_gates_are_independent` | 306–453 (publisher, category flag, precision, join publishes nothing, empty inbox) |
| `approximate_precision_refuses_unrounded_points` | 454–489: exact point and EXIF GPS refused, only the coarse point stored |
| `selected_shares_start_off_and_are_immutable` | 490–532 |
| `later_member_sees_no_history` | 533–565 |
| `every_crew_route_refuses_a_third_party` | 566–621 |
| `live_share_reaches_socket_once_and_ack_is_per_recipient` | 622–715: outsider socket refused, one frame, no duplicate on replay, per-recipient ack |
| `category_revocation_hides_shares_and_reenabling_does_not_resurrect` | 716–765 |
| `live_position_reaches_socket_and_reconnect_replays_no_trail` | 766–836 |
| `membership_revocation_stops_delivery_on_an_open_socket` | 837–867 |
| `crew_positions_expire_by_ttl` | 868–879 |
| `delayed_precision_holds_fresh_fixes_and_refuses_exact_points` | 880–937 |
| `expired_session_blocks_upload` | 938–951 |
| `dev_auth_fails_closed`, `router_has_no_actuation_reachability` | unchanged |

## Shared setup

- `migrated_pool()` returns a pool and a guard from a static `tokio::sync::Mutex<bool>`. The first database test in a process rebuilds the schema (down, then up, as the original did); later tests reuse it. The guard also serializes the database tests. They share one disposable database, `migrations_round_trip_schema` drops the schema, and `delete_expired_positions` is global, so two tests running at once could interfere. A tokio mutex does not poison, so one failing test does not fail the ones after it.
- `fixture()` returns `migrated_pool()` plus a dev `AppState`.
- `two_clients(state)` keeps its original meaning: a crew owner `a` and a joined member `b`, with every publishing gate still off. `open_gates()` then enables publisher, marks, position and approximate precision for `a`.
- `serve`, `live` and `next_text` wrap the WebSocket server and client setup the original repeated inline.

Each test creates its own users (`Uuid::new_v4()`), crew and shares, so no test reads another test's rows.

## Independence (shuffled order)

The stable libtest has no `--shuffle` (it is nightly-only). As a substitute, each of the 21 tests ran alone in its own process, in `shuf` order, for two rounds. Every solo process starts with the schema flag unset, so every test also proved it builds its own schema from scratch:

```
BIN=target/debug/deps/service-10552f18a2904abc
for t in $($BIN --list | sed -n 's/: test$//p' | shuf); do $BIN --exact "$t"; done
```

All 42 solo runs reported `1 passed; 0 failed`. For example, round 1 started with `category_revocation_hides_shares_and_reenabling_does_not_resurrect` and ran `migrations_round_trip_schema` 14th. Round 2 started with `health_open_and_forged_token_refused` and ran the migration test 19th. The full binary then ran three more times in a row: `21 passed; 0 failed` each time.

## Commands and results

```
$ export DATABASE_URL="postgres://postgres:postgres@127.0.0.1:55432/plotdeck_test"
$ cargo fmt --check            # (in services/sync)
fmt: clean (exit 0)
$ CARGO_BUILD_JOBS=2 cargo test --offline -p plotdeck-sync
     Running unittests src/lib.rs
test result: ok. 0 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s
     Running unittests src/main.rs
test result: ok. 0 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s
     Running tests/service.rs
test dev_auth_fails_closed ... ok
test category_revocation_hides_shares_and_reenabling_does_not_resurrect ... ok
test delayed_precision_holds_fresh_fixes_and_refuses_exact_points ... ok
test router_has_no_actuation_reachability ... ok
test approximate_precision_refuses_unrounded_points ... ok
test crew_invites_refuse_strangers_expired_and_revoked ... ok
test crew_positions_expire_by_ttl ... ok
test expired_live_position_is_hidden_and_swept ... ok
test every_crew_route_refuses_a_third_party ... ok
test expired_session_blocks_upload ... ok
test generic_sync_routes_do_not_bypass_crew ... ok
test joining_publishes_nothing_and_consent_gates_are_independent ... ok
test health_open_and_forged_token_refused ... ok
test later_member_sees_no_history ... ok
test live_position_reaches_socket_and_reconnect_replays_no_trail ... ok
test live_share_reaches_socket_once_and_ack_is_per_recipient ... ok
test membership_revocation_stops_delivery_on_an_open_socket ... ok
test migrations_round_trip_schema ... ok
test postgis_geometries_round_trip ... ok
test selected_shares_start_off_and_are_immutable ... ok
test sync_kinds_are_idempotent_owner_scoped_and_tombstoned ... ok
test result: ok. 21 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 2.27s
   Doc-tests plotdeck_sync
test result: ok. 0 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s
$ cargo test --offline -p plotdeck-sync 2>&1 | grep -c "^test "
25
```

The 25 is 21 `test … ok` lines plus 4 `test result:` summary lines (lib, main, service, doc-tests). The same count on `fcf2f3b` is 3 + 4 = 7.

`cargo clippy --tests` reports one warning, `collapsible_if` at `src/crew.rs:542`. That line is product code and already existed before this slice, so it is left alone here. The test file itself produces no warnings.

## Mutation: a failure now names the area

Temporary mutation in `src/crew.rs` `valid_point`: `(!coarse || …rounded…)` became `(true || !coarse || …)`. The server then accepts unrounded approximate points.

After (this branch):

```
test approximate_precision_refuses_unrounded_points ... FAILED
test delayed_precision_holds_fresh_fixes_and_refuses_exact_points ... FAILED
test migrations_round_trip_schema ... ok
(all 19 other tests ok)
thread 'approximate_precision_refuses_unrounded_points' panicked at services/sync/tests/service.rs:641:5:
  left: 200
 right: 400
thread 'delayed_precision_holds_fresh_fixes_and_refuses_exact_points' panicked at services/sync/tests/service.rs:1179:5:
  left: 200
 right: 400
test result: FAILED. 19 passed; 2 failed; …
```

Before (the `fcf2f3b` test file, same mutation):

```
test dev_auth_fails_closed ... ok
test router_has_no_actuation_reachability ... ok
test database_contract ... FAILED
thread 'database_contract' panicked at services/sync/tests/service.rs:456:5:
test result: FAILED. 2 passed; 1 failed; …
```

Before the split, the failure was reported only as `database_contract`, and none of the 41 assertion lines after line 456 ran. After the split, the two failing tests name the privacy rule that broke, and every other area still runs and passes. `git checkout src/crew.rs` restored the mutation, and `git status` then showed only `tests/service.rs` modified.

## Not run

- CI: NOT RUN (GitHub Actions billing limit).
- `--shuffle` / `-Z unstable-options`: NOT RUN (nightly only). The solo-process shuffled runs above stand in for it.
- No device, emulator or physical test applies to this slice.
- `docs/test-results/wp-sync-service-2026-09-28.md` still refers to `database_contract`. That report is a historical record and was not edited. Its assertions now live in the tests mapped above.

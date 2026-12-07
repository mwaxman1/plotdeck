# WP-08 crew consent — local development fixture, 2026-09-28

**Scope:** `services/sync/` development-auth service, `apps/mobile/src/sync/crew.ts`, and `apps/mobile/app/(tabs)/crew.tsx`. This is a **dev-auth test, NOT a production security pass**. No production identity provider or real invitee has been qualified.

| Separate decision / feature | Routes | Evidence |
|---|---|---|
| Invitation → membership; joining publishes nothing | `POST /v1/crew/invites`, `POST /v1/crew/invites/{id}/join`, `DELETE /v1/crew/invites/{id}` | Two-client test: recipient binding, leaked/expired/revoked invite refusal, empty inbox and viewer upload refusal after join. |
| Publisher grant | `PUT /v1/crew/{crew}/publishers/{member}` | Upload refused before grant; owner-only grant and removal; viewer publishing refused. |
| Independent position, mark, catch, route revision, check-in and rendezvous flags | `PUT /v1/crew/{crew}/flags/{category}` | Each share category refused until its own flag; disabling a flag hides prior shares and re-enabling does not resurrect them. |
| Precision exact / approximate / delayed | `PUT /v1/crew/{crew}/precision`; uploads below | Mobile test checks rounding before transport, including every immutable route point and catch metadata omission. Service refuses unrounded approximate/delayed points and fresh delayed points. |
| Session expiry / revocation | `PUT /v1/crew/{crew}/session`, `DELETE /v1/crew/{crew}/membership`, `GET /v1/crew/{crew}/consent` | Expired session cannot upload. Revoked recipient with an open socket receives no later share; future inbox access stops. Changes atomically revoke prior durable shares. |
| Selected immutable shares, check-ins, rendezvous, delivery states | `POST /v1/crew/{crew}/shares/{category}/{id}`, `GET /v1/crew/{crew}/inbox`, `POST /v1/crew/{crew}/shares/{id}/ack`, `GET /v1/crew/{crew}/live` | Two clients exercise every category, immutable/idempotent share IDs, offline inbox catch-up, per-recipient pending → delivered → acknowledged, and new-member history exclusion. |
| Ephemeral boat markers | `POST /v1/crew/{crew}/positions`, `GET /v1/crew/{crew}/live` | Age in socket payload, one row per publisher, five-minute TTL deletion, no position replay on reconnect. Mobile starts foreground publishing only after a separate tap. |
| No actuation path / IDOR | Fixed route table, strict share payload schema | Route count/name/source guard; unauthorized access on every crew share category and consent route; generic share CRUD is closed. |

## Privacy evidence

The mobile upload test starts with `41.123456, -70.987654` and prepares `41.12, -70.99` before calling the transport. The two-client service test starts with the same exact point, sends only its coarse form, and directly queries PostgreSQL: `crew_shares.data` equals `{"label":"Selected ledge","lat":41.12,"lon":-70.99,"observed_at":<test clock>}`. An attempt to upload the exact point while approximate is selected returns 400. Delayed mode also requires a point at least 15 minutes old and rejects unrounded coordinates; its stored `crew_positions.data` is `{"lat":41.12,"lon":-70.99,"observed_at":<test clock - 1000s>}`. The exact source point is absent from those stored values.

Share payloads are allowlisted data objects. Catch photos are not uploaded by this slice; their private originals stay local, and EXIF/photo/extra coordinate fields are rejected by the service. `apps/mobile/src/media.ts` remains the sanitizer if a photo-share path is added later. Names or manually typed messages can themselves reveal a place; the UI says so.

## Commands and results

| Command | Result |
|---|---|
| `DATABASE_URL=postgres://postgres:postgres@127.0.0.1:55432/plotdeck_test cargo test` from `services/sync/` | PASS, 3 service tests; PostGIS migrations up/down and two in-process clients with a real open WebSocket. |
| `npm run typecheck` from repository root | PASS, exit 0. |
| `npm test` from repository root | PASS, 448 tests in 37 files; five-tab pin included. |
| Temporary guard mutation runs, restored after each run | PASS: 11 Rust mutations (publisher, category, history, recipient revocation, coarse, delay, leaked/expired invite, TTL, generic share bypass, route addition) and 5 mobile mutations (publisher, category, delay, coarse, route ID) each made the relevant test fail. |
| `git diff --check` | PASS. |

## NOT RUN

- Two real consenting phones and real invitees: **NOT RUN**.
- Internet-required freshness, expiry, revocation and reconnect behavior between separate boats: **NOT RUN**.
- Production identity provider, penetration/security review and sustained load/backpressure test: **NOT RUN**. This dev-auth fixture is not a production security pass.
- GitHub Actions CI: **NOT RUN** because the account billing problem blocks Actions. The workflow push trigger remains main-only by cost policy; CI is **not** reported green.

Revocation cannot recall screenshots, exports, or copies already received; the Crew screen states this explicitly.

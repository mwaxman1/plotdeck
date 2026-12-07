# Architecture and data contracts

Version 4.1 · Concrete implementation baseline; current-status and UX gates are in 07–08

## 1. Stack and boundaries

| Component | Selected implementation | Qualification |
| --- | --- | --- |
| Phone UI | Expo, React Native, TypeScript strict mode, Expo Router; small reusable native-oriented component set | Freeze compatible stable versions and lockfile together after S22/iPhone smoke builds; no guessed “latest” version numbers |
| Map | `@maplibre/maplibre-react-native` with config plugin | Native development builds; validate New Architecture compatibility and offline API on chosen release [MapLibre setup](https://maplibre.org/maplibre-react-native/docs/setup/expo/) |
| Local state | SQLite via Expo SQLite; repository layer and migrations; in-memory UI state separated from observed device state | No Redux/UI store treated as a durable command queue |
| Secrets | OS-backed SecureStore/Keychain/Keystore for tokens and keys | Database backup/restore and key loss are explicit; no secrets in JS bundles |
| Motor | Local Expo module, Kotlin Android session service; Swift adapter if accessible | Payload parser, command arbiter and native safety state are not hosted in React |
| Speech | Native Android/iOS speech abstraction, local-intent parser, native audio/TTS adapter | On-device support tested per phone/language; embedded model considered only if native offline path fails |
| Data backend | TypeScript (Node) HTTP/WebSocket service in `services/sync`, PostgreSQL/PostGIS for durable sync; object storage for opt-in media | Optional; dev-auth fixture only. Wire shapes and validators live once in `packages/sync-contract`, imported by the phone and the service (PD-D15); no payment/account provisioning by this spec |
| Identity | Standards-based managed OIDC/OAuth with PKCE for optional accounts | Provider chosen at first backend implementation; browser tokens/session do not become motor credentials |
| Live crew | Authenticated WebSocket relay in the API service; ephemeral latest-position store | In-memory store for two-person single-instance proof; Redis interface when multi-instance/load requires it |
| Tools | Existing Python capture tools plus corrected offline verifier; desktop chart/sonar jobs | Not embedded as Python inside Expo; private fixtures, no routine ADB in app runtime |
| Shared Rust core | Candidate for bounded, cross-platform parser/geometry/policy code with generated Kotlin/Swift bindings | Pilot only where one tested implementation removes meaningful duplication; do not put OS Bluetooth access or a release/stop timer behind a React-to-Rust chain; do not rewrite verified tools for language uniformity |
| Tests | TypeScript unit/property tests, Kotlin/Swift native tests, mobile E2E, fixture replay and hardware checklists | E2E/CI use fake transport unless a physically supervised hardware test is explicitly enabled |

Use platform permission APIs only when the user enables the relevant feature. Android Bluetooth/foreground-service, location and microphone requirements depend on the selected target SDK; iOS usage descriptions/background modes are capability-specific. No promise that native service ownership prevents OS termination.

The React Native UI is retained for the current build. Kotlin and Swift own platform sessions; the optional server is TypeScript so the phone and server share one wire contract (PD-D15); Rust stays a candidate only for portable domain code, not for every layer. Moving the entire UI to Compose/SwiftUI is an explicit future architecture change, not an incidental consequence of adding Rust. Server/client wire contracts must be versioned; the shared contract module is the single definition and both sides test against it.

## 2. One-way control boundary

```text
chart / route draft / local voice / manual controls
                    |
             typed local intent
                    v
native authority + freshness + capability + envelope validation
                    |
            qualified protocol encoder
                    v
        native transport <----> selected motor
                    |
            timestamped observations ----> UI / local journal

Garmin / sensors ---> source registry ---> UI and qualified sensor inputs
cloud / friends ---> review inbox ------> drafts only (no command path)
```

Only the arbiter can write motor payloads. No general-purpose “send bytes” interface is exposed to React, plugins, crew, cloud, imports or conversational AI. Diagnostic raw access, if later needed, lives in a separate non-release tool/build and cannot coexist with an armed session.

Native owns current authority epoch, command freshness, release deadlines, connection parser and fault transition. The first route planner/geometry layer may be TypeScript for simulation; live guidance must run in a bounded native-owned loop or under a validated lease with independent expiry. Large database writes, TTS calls, chart rendering and network waits cannot hold its lock/thread.

## 3. Proposed repository additions

```text
apps/mobile/                  Expo app, routes/screens, permissions, composition
modules/plotdeck-motor/        native transport/arbiter/status; Android and iOS
modules/plotdeck-audio/        speech/TTS/audio lifecycle abstraction
packages/domain/              schemas, units, IDs, errors, intent contracts
packages/navigation/          geodesy, draft validation, simulator reference logic
packages/storage/             SQLite repositories/migrations/import-export
packages/chart-data/          manifests, feature contracts, provider adapter
packages/crew/                sharing policy, precision transform, event schemas
packages/test-fixtures/        sanitized protocol/data fixtures and failure cases
services/api/                 sync, shares, weather cache, crew relay, upload auth
tools/                        retain existing research tools; add offline verifier
tools/chart-pipeline/          reproducible regional planning-chart generation
tools/sonar-pipeline/          indexed playback-bundle conversion
docs/build/                   this package
docs/test-results/            actual per-build/profile/device results
```

Start with a package-manager workspace rather than numerous separately published packages. Preserve existing protocol evidence; do not rearrange or rewrite original recordings. Use a private fixture manifest for raw capture paths/hashes and small sanitized derivatives in ordinary tests.

## 4. Core types

Internal units: meters, seconds, m/s, radians, volts, amperes and watt-hours; latitude/longitude degrees in WGS84 at interchange boundaries. Store magnetic/true reference explicitly. UI unit conversion happens at presentation, not by mutating stored observations.

```ts
type Validity = 'valid' | 'stale' | 'unknown' | 'invalid' | 'unsupported';
type Sample<T> = {
  value: T | null;
  sourceId: string;
  observedAtUtc: string | null;
  receivedAtMonotonicMs: number;
  ageAtReceiptMs: number | null;
  uncertainty?: number;
  validity: Validity;
};
type CommandRequest = {
  requestId: string;
  authorityEpoch: string;
  issuedAtMonotonicMs: number;
  expiresAtMonotonicMs: number;
  origin: 'manual' | 'confirmedVoice' | 'armedRoute';
  intent: MotorIntent;
};
type MotorIntent =
  | { kind: 'requestStop' }
  | { kind: 'steerHold'; direction: 'left' | 'right'; durationMs: number }
  | { kind: 'steerRelease' }
  | { kind: 'speedStep'; direction: 'up' | 'down'; count: number }
  | { kind: 'requestPropState'; enabled: boolean }
  | { kind: 'requestHoldState'; enabled: boolean }
  | { kind: 'requestHeadingMode'; enabled: boolean };
```

These are desired semantic intents, not claims that the wire supports set-state commands. The profile/arbiter rejects those it cannot implement unambiguously. `requestStop` remains callable without new authentication or arming, but does not bypass physical capability constraints or justify a blind toggle. Count/duration/rate must pass profile bounds; no caller-selected infinite expiry.

`MotorSnapshot` contains separate samples for prop, speed step, heading/hold mode, steering state and any proven telemetry; authority and link status are independent. Result lifecycle: rejected, accepted, encoded, written, acknowledged if genuinely available, observed, expired, or ambiguous. Every result names request/connection/profile. An uncertain non-idempotent write becomes ambiguous and is not retried automatically.

`CapabilitySet` enumerates `observeProp`, `observeSpeed`, `steerPulse`, `steerRelease`, `safeOff`, `hold`, `headingMode`, `position`, `heading`, `remoteTakeoverDetected`, `independentExpiry`, and `routeExecution`, each with evidence/version/status. A capability does not become true merely because its UI exists or its button code is known.

## 5. Persistence schema and invariants

All user entities carry UUID, owner/local profile, schema version, creation/update timestamps and optional tombstone. Use transactions for entity+outbox changes. High-rate tracks/telemetry use chunked files or append tables with bounded indexing; media is separate from interactive queries.

| Entity/table | Essential fields/invariants |
| --- | --- |
| `boats`, `devices`, `device_profiles` | Boat dimensions/offsets; exact model/version; explicit capability profile and last qualified result. Device address stored locally, not used as user identity |
| `routes`, `route_revisions`, `route_points`, `route_legs` | Immutable revision ID/hash; ordered point IDs; leg mode, limits/actions; active session references fixed revision |
| `navigation_sessions`, `control_events` | Authority epoch, profile, revision, source choices, interventions/results; no durable executable command queue |
| `trips`, `track_chunks`, `effort_events` | Original observations and time/source; trip metadata; display simplification separate |
| `marks`, `catches`, `catch_revisions`, `media_assets` | Capture-time position/uncertainty; optional later fields; original/private and sanitized/shared asset variants |
| `chart_regions`, `chart_revisions`, `offline_packs` | Source cell/update lineage, datum, style/schema versions, bounds, coverage, checksum manifest and activation status |
| `weather_snapshots`, `alerts` | Provider issue/valid/observed/acquired times; region/station/bin/datum; immutable snapshot when linked to a catch |
| `battery_banks`, `energy_samples`, `sensor_sources` | Bank role/chemistry/capacity/calibration; quality and age; priority/selection policy |
| `sonar_assets`, `sonar_channels`, `sonar_annotations` | Source hash/version, ping-time/index, channel units/calibration and derived-product provenance |
| `share_snapshots`, `share_grants` | Immutable selected content; named recipients, precision policy, expiry/revocation; no implicit track publication |
| `crew_sessions`, `memberships`, `publisher_grants` | Session expiry, authenticated participants and separate publisher consent/audience; coordinate presence is not durable history |
| `sync_outbox`, `sync_cursor`, `conflict_records` | Idempotent op ID, entity/base revision, payload hash and auth scope; conflicting geometry forks |
| `settings`, `consents`, `audit_events` | Versioned preferences and narrowly scoped consent; no tokens/raw audio/exact position in default diagnostics |

Indexes: route revision/order, catch trip/time/species/tags, bounding boxes/spatial index for visible objects, weather area/valid time, media upload state and outbox retry time. Validate SQLite capabilities for the chosen version rather than assuming every desktop extension is available.

Local write-ahead logging and migrations need crash/rollback tests. Back up before destructive migrations, refuse incompatible downgrades and preserve export access. Full disk pauses optional ingestion and warns; it must not block a stop request or abruptly abandon an active motor. Deleting local/cloud data requires idle control and explicit confirmation.

Retention defaults: own routes/catches/summary history until user deletion; tracks/media user-controlled; bounded diagnostic ring buffer with a proposed 30-day local limit; live crew coordinates maximum 15 minutes since last valid sample. Backups and exports have independent retention. Secure keys are prepared before arming; biometric prompts never interrupt stopping.

## 6. Sync and crew wire contracts

All external APIs are versioned, authenticated, schema-validated and size/rate bounded. Data ownership is checked server-side, not trusted from a client-supplied owner ID. Media objects use scoped short-lived URLs with finalization checks. No endpoint, socket event or push action named arm/steer/motor-command exists.

| Interface | Contract |
| --- | --- |
| `POST /v1/sync/batches` | Transactional idempotent operations, base revisions and per-operation result; no command state |
| `GET /v1/sync/changes?cursor=` | Durable changes/tombstones with opaque pagination; offline clients cannot resurrect deleted records |
| `POST /v1/shares`, `DELETE /v1/shares/{id}` | Selected immutable snapshot, preview/precision policy, expiry; revoke future server access only |
| `POST /v1/assets/uploads`, `POST /v1/assets/{id}/finalize` | Scoped allocation, content hash/type/size verification and separate metadata commit |
| `GET /v1/charts/catalog`, `GET /v1/weather/bundle` | Versioned regional metadata and original product timestamps; availability does not imply navigation qualification |
| `POST /v1/crew/sessions`, membership/grant endpoints | Create/close, invite/approve/remove, publish/revoke consent; all scoped to session/actor |
| `WS /v1/crew/stream` | Authenticated subscription, presence, selected durable events, acknowledgements; server rechecks current grant on each publication and delivery |

Crew envelope: `schemaVersion`, event ID, session ID, authenticated sender, publisher grant revision, sequence, acquisition time, server receipt time, payload kind, quality/precision and expiry. Presence carries only current authorized coordinates/uncertainty/course if permitted. Apply approximation/delay before upload; remove precise companion fields that defeat it. Use server time/clock uncertainty to conservatively age future/skewed samples.

Healthy targets: moving every five seconds, stationary every 15; small durable events P95 delivery within three seconds **after server acceptance**, measured end-to-end separately. Current position age at most 20 seconds, delayed above 20 through 60, stale above 60; no contact for two minutes means disconnected. After 15 minutes remove the coordinate. A heartbeat does not refresh GPS age. Camera-follow never extrapolates a live position from stale data.

On reconnect publish a fresh sample, not buffered position history. Durable shares re-check consent, audience and expiry; revoked unsent shares are discarded. Offline pause immediately stops local publication but cannot instantly notify a disconnected server/recipient; show that limitation. Revocation closes subscriptions and cancels pending delivery; screenshots and downloaded exports cannot be recalled. Do not market server-readable data as end-to-end encrypted.

For two-phone proof, an in-memory latest-value store is sufficient with durable membership/grants and periodic TTL cleanup. Scale only after measurement: 10 publishers × 5-second cadence × 19 recipients × 8 hours is 1,094,400 potential deliveries. This is a load fixture, not a user forecast or spending commitment.

## 7. Workload, security and failure policy

Priority order: native command/recovery, essential sensor freshness, UI status, compact journal, chart interactions, voice information, weather, sync, media, sonar conversion. Bound queues and cancel optional work under pressure; never let a delayed queue issue old motion. Keep map feature decoding and image/sonar parsing outside control threads.

Imports are untrusted: disable external XML entities, cap GPX at a proposed 20 MiB/100,000 track points per normal import, use streaming and explicit split for larger data; execution still limits routes to 100 points. Reject invalid coordinates, ZIP traversal, decompression bombs and malicious media. Source freshness and datum are validated even on trusted boat LANs.

Live and simulation transports cannot attach simultaneously. Simulation has persistent screen/audio marking; synthetic positions cannot leak into a real crew or live authority session. Credentials/raw identifiers never appear in normal support bundles. Backend administrators cannot issue motor commands because no server path exists.

Initial **provisional** device performance targets, measured rather than promised: warm local launch to usable chart under three seconds; basic local interactions P95 under 100 ms; map pan at least 30 fps on S22 with the chosen test pack; eight-hour endurance test with drain/temperature reported; control-stop dispatch under the separate native budget. Establish an actual phone baseline and either retain or revise each target with a recorded reason per 07. Define map/track fixture sizes and profiler conditions in each result. A passing UI benchmark does not establish radio or physical-stop performance.

No OTA control updates or reloads during a live session. Control-affecting changes ship as reviewed native builds with profile/fixture regression. Chart/weather updates activate atomically and cannot alter the active route or revoke recovery controls. Crash recovery always enters a review/disarmed state.

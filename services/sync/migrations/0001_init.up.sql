-- PlotDeck private sync service, initial schema.
-- Placeholder/dev-only: no production connection strings, no real identities.
-- Durable entities mirror the mobile outbox: idempotent client op ids,
-- tombstones, consent/category flags, precision enum, expiry and revocation.
CREATE EXTENSION IF NOT EXISTS postgis;

DO $$ BEGIN
  CREATE TYPE location_precision AS ENUM ('exact', 'approximate', 'delayed');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- One table per durable entity. Every row is owned by exactly one account;
-- owner_id is the authorization key checked on every route (cross-user IDOR).
CREATE TABLE IF NOT EXISTS accounts (
  id uuid PRIMARY KEY,
  owner_id uuid NOT NULL,
  client_op_id uuid NOT NULL,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

CREATE TABLE IF NOT EXISTS devices (
  id uuid PRIMARY KEY,
  session_expires_at timestamptz,
  revoked_at timestamptz,
  owner_id uuid NOT NULL,
  client_op_id uuid NOT NULL,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

-- Consent is explicit and per-relationship. Joining never publishes.
CREATE TABLE IF NOT EXISTS memberships (
  id uuid PRIMARY KEY,
  owner_id uuid NOT NULL,
  client_op_id uuid NOT NULL,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  publisher boolean NOT NULL DEFAULT false,
  expires_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

CREATE TABLE IF NOT EXISTS invitations (
  id uuid PRIMARY KEY,
  owner_id uuid NOT NULL,
  client_op_id uuid NOT NULL,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  expires_at timestamptz,
  accepted_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

-- A publisher grant: which categories, at what precision, until when.
CREATE TABLE IF NOT EXISTS share_grants (
  id uuid PRIMARY KEY,
  owner_id uuid NOT NULL,
  client_op_id uuid NOT NULL,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  precision location_precision NOT NULL DEFAULT 'delayed',
  share_marks boolean NOT NULL DEFAULT false,
  share_catches boolean NOT NULL DEFAULT false,
  share_route_revisions boolean NOT NULL DEFAULT false,
  share_live_positions boolean NOT NULL DEFAULT false,
  expires_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

CREATE TABLE IF NOT EXISTS mark_shares (
  id uuid PRIMARY KEY,
  owner_id uuid NOT NULL,
  client_op_id uuid NOT NULL,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  geom geometry(Geometry, 4326),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

CREATE TABLE IF NOT EXISTS catch_shares (
  id uuid PRIMARY KEY,
  owner_id uuid NOT NULL,
  client_op_id uuid NOT NULL,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

-- Immutable route revisions keep their geometry for round-trip fidelity.
CREATE TABLE IF NOT EXISTS route_revision_shares (
  id uuid PRIMARY KEY,
  owner_id uuid NOT NULL,
  client_op_id uuid NOT NULL,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  geom geometry(Geometry, 4326),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

-- Ephemeral: current position only, never replayed as a trail. TTL deleted.
CREATE TABLE IF NOT EXISTS live_positions (
  id uuid PRIMARY KEY,
  geom geometry(Point, 4326),
  owner_id uuid NOT NULL,
  client_op_id uuid NOT NULL,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  precision location_precision NOT NULL DEFAULT 'delayed',
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '5 minutes'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

CREATE TABLE IF NOT EXISTS outbox_receipts (
  id uuid PRIMARY KEY,
  owner_id uuid NOT NULL,
  client_op_id uuid NOT NULL,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  applied_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

-- Idempotency: a client op id is applied at most once per owner.
CREATE UNIQUE INDEX IF NOT EXISTS accounts_op_key ON accounts (owner_id, client_op_id);
CREATE UNIQUE INDEX IF NOT EXISTS devices_op_key ON devices (owner_id, client_op_id);
CREATE UNIQUE INDEX IF NOT EXISTS memberships_op_key ON memberships (owner_id, client_op_id);
CREATE UNIQUE INDEX IF NOT EXISTS invitations_op_key ON invitations (owner_id, client_op_id);
CREATE UNIQUE INDEX IF NOT EXISTS share_grants_op_key ON share_grants (owner_id, client_op_id);
CREATE UNIQUE INDEX IF NOT EXISTS mark_shares_op_key ON mark_shares (owner_id, client_op_id);
CREATE UNIQUE INDEX IF NOT EXISTS catch_shares_op_key ON catch_shares (owner_id, client_op_id);
CREATE UNIQUE INDEX IF NOT EXISTS route_revision_shares_op_key ON route_revision_shares (owner_id, client_op_id);
CREATE UNIQUE INDEX IF NOT EXISTS live_positions_op_key ON live_positions (owner_id, client_op_id);
CREATE UNIQUE INDEX IF NOT EXISTS outbox_receipts_op_key ON outbox_receipts (owner_id, client_op_id);

CREATE INDEX IF NOT EXISTS live_positions_expires_at ON live_positions (expires_at);
CREATE INDEX IF NOT EXISTS mark_shares_geom ON mark_shares USING gist (geom);
CREATE INDEX IF NOT EXISTS route_revision_shares_geom ON route_revision_shares USING gist (geom);

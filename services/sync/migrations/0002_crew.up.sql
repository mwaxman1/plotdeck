CREATE TABLE IF NOT EXISTS crew_invites (
  id uuid PRIMARY KEY, owner_id uuid NOT NULL, invitee_id uuid NOT NULL,
  expires_at timestamptz NOT NULL, accepted_at timestamptz, revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS crew_members (
  crew_id uuid NOT NULL, member_id uuid NOT NULL, joined_at timestamptz NOT NULL DEFAULT now(),
  publisher boolean NOT NULL DEFAULT false, publisher_granted_at timestamptz,
  position boolean NOT NULL DEFAULT false, marks boolean NOT NULL DEFAULT false,
  catches boolean NOT NULL DEFAULT false, route_revisions boolean NOT NULL DEFAULT false,
  check_ins boolean NOT NULL DEFAULT false, rendezvous boolean NOT NULL DEFAULT false,
  precision location_precision, precision_chosen_at timestamptz,
  expires_at timestamptz NOT NULL, revoked_at timestamptz,
  PRIMARY KEY (crew_id, member_id)
);
CREATE TABLE IF NOT EXISTS crew_shares (
  id uuid PRIMARY KEY, crew_id uuid NOT NULL, publisher_id uuid NOT NULL,
  category text NOT NULL CHECK (category IN ('marks','catches','route-revisions','check-ins','rendezvous')),
  data jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz
);
CREATE TABLE IF NOT EXISTS crew_positions (
  crew_id uuid NOT NULL, publisher_id uuid NOT NULL, data jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL,
  PRIMARY KEY (crew_id, publisher_id)
);
CREATE TABLE IF NOT EXISTS crew_deliveries (
  share_id uuid NOT NULL REFERENCES crew_shares(id), recipient_id uuid NOT NULL,
  state text NOT NULL CHECK (state IN ('delivered','acknowledged')),
  delivered_at timestamptz NOT NULL DEFAULT now(), acknowledged_at timestamptz,
  PRIMARY KEY (share_id, recipient_id)
);
CREATE INDEX IF NOT EXISTS crew_shares_inbox ON crew_shares (crew_id, created_at);

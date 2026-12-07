-- Roll back the initial schema. PostGIS itself is owned by the cluster, not
-- this service, so it is left in place.
DROP TABLE IF EXISTS outbox_receipts;
DROP TABLE IF EXISTS live_positions;
DROP TABLE IF EXISTS route_revision_shares;
DROP TABLE IF EXISTS catch_shares;
DROP TABLE IF EXISTS mark_shares;
DROP TABLE IF EXISTS share_grants;
DROP TABLE IF EXISTS invitations;
DROP TABLE IF EXISTS memberships;
DROP TABLE IF EXISTS devices;
DROP TABLE IF EXISTS accounts;
DROP TYPE IF EXISTS location_precision;

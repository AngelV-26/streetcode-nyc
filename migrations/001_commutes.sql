CREATE TABLE IF NOT EXISTS sc_devices (
  token_hash text PRIMARY KEY,
  subscription jsonb,
  endpoint text UNIQUE,
  commutes jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  checked_at timestamptz,
  last_sent_at timestamptz
);
CREATE TABLE IF NOT EXISTS sc_deliveries (
  device_id text NOT NULL REFERENCES sc_devices(token_hash) ON DELETE CASCADE,
  fingerprint text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (device_id, fingerprint)
);
CREATE TABLE IF NOT EXISTS sc_monitor (
  id integer PRIMARY KEY CHECK (id = 1),
  owner text, lease_until timestamptz, last_run timestamptz,
  status text NOT NULL DEFAULT 'not-run'
);
INSERT INTO sc_monitor (id) VALUES (1) ON CONFLICT DO NOTHING;
CREATE INDEX IF NOT EXISTS sc_devices_check_idx ON sc_devices (checked_at ASC NULLS FIRST) WHERE subscription IS NOT NULL;

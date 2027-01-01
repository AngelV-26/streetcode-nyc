-- MySQL 8 / MariaDB 10.6+. Store and compare all dates in UTC.
CREATE TABLE IF NOT EXISTS sc_devices (
  token_hash VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
  subscription JSON NULL,
  endpoint TEXT NULL,
  endpoint_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin UNIQUE,
  commutes JSON NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  checked_at DATETIME(3) NULL,
  last_sent_at DATETIME(3) NULL,
  INDEX sc_devices_check_idx (checked_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS sc_deliveries (
  device_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  fingerprint VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  created_at DATETIME(3) NOT NULL,
  PRIMARY KEY (device_id, fingerprint),
  CONSTRAINT sc_deliveries_device_fk FOREIGN KEY (device_id)
    REFERENCES sc_devices(token_hash) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS sc_monitor (
  id TINYINT UNSIGNED PRIMARY KEY,
  owner VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
  lease_until DATETIME(3) NULL,
  last_run DATETIME(3) NULL,
  status VARCHAR(64) NOT NULL DEFAULT 'not-run',
  CONSTRAINT sc_monitor_singleton CHECK (id = 1)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT INTO sc_monitor (id) VALUES (1) ON DUPLICATE KEY UPDATE id=1;

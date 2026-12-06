ALTER TABLE app_users ADD COLUMN password_reset_hash VARCHAR(64);
ALTER TABLE app_users ADD COLUMN password_reset_expires_at TIMESTAMPTZ;
ALTER TABLE app_users ADD COLUMN password_reset_sent_at TIMESTAMPTZ;
CREATE UNIQUE INDEX uq_password_reset_hash ON app_users(password_reset_hash) WHERE password_reset_hash IS NOT NULL;

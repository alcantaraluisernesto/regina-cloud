-- Deployfin / Regina Cloud V2.1 Migration (002)
-- Simplified account registration consent metadata + dual server access methods (password | ssh_key).
-- Preserves all existing accounts, sessions, orders, and servers without altering credentials.

-- 1. Account registration consent audit fields on users
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS terms_accepted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS privacy_notice_version TEXT,
  ADD COLUMN IF NOT EXISTS marketing_consent BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS marketing_consent_at TIMESTAMPTZ;

-- 2. Server access method & non-plaintext SHA-512 crypt hash on orders
ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS access_method TEXT NOT NULL DEFAULT 'ssh_key',
  ADD COLUMN IF NOT EXISTS server_password_crypt_hash TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'orders_access_method_check'
  ) THEN
    ALTER TABLE orders
      ADD CONSTRAINT orders_access_method_check
      CHECK (access_method IN ('password', 'ssh_key'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'orders_access_method_credentials_check'
  ) THEN
    ALTER TABLE orders
      ADD CONSTRAINT orders_access_method_credentials_check
      CHECK (
        (
          access_method = 'ssh_key'
          AND server_password_crypt_hash IS NULL
          AND (
            status NOT IN ('pending_payment', 'checkout_created')
            OR ssh_key_id IS NOT NULL
          )
        )
        OR
        (
          access_method = 'password'
          AND ssh_key_id IS NULL
          AND server_password_crypt_hash IS NOT NULL
          AND server_password_crypt_hash LIKE '$6$%'
        )
      );
  END IF;
END $$;

-- 3. Record access method & password rotation timestamp on servers (existing rows default safely to 'ssh_key')
ALTER TABLE servers
  ADD COLUMN IF NOT EXISTS access_method TEXT NOT NULL DEFAULT 'ssh_key',
  ADD COLUMN IF NOT EXISTS password_reset_at TIMESTAMPTZ;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'servers_access_method_check'
  ) THEN
    ALTER TABLE servers
      ADD CONSTRAINT servers_access_method_check
      CHECK (access_method IN ('password', 'ssh_key'));
  END IF;
END $$;

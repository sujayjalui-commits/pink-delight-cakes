CREATE TABLE customer_google_accounts (
  subject TEXT PRIMARY KEY,
  display_name TEXT NOT NULL
);
CREATE TABLE customer_google_sessions (
  token_hash TEXT PRIMARY KEY,
  subject TEXT NOT NULL REFERENCES customer_google_accounts(subject),
  expires INTEGER NOT NULL
);
CREATE INDEX customer_google_session_expiry ON customer_google_sessions(expires);
CREATE TABLE customer_addresses (
  id TEXT PRIMARY KEY,
  subject TEXT NOT NULL REFERENCES customer_google_accounts(subject),
  label TEXT NOT NULL,
  street TEXT NOT NULL,
  city TEXT NOT NULL,
  pincode TEXT NOT NULL
);
CREATE INDEX customer_addresses_owner ON customer_addresses(subject);
CREATE TABLE customer_profiles (
  subject TEXT PRIMARY KEY REFERENCES customer_google_accounts(subject),
  name TEXT NOT NULL, phone TEXT NOT NULL
);
ALTER TABLE business_settings ADD COLUMN delivery_pincodes TEXT NOT NULL DEFAULT '400080,400081';

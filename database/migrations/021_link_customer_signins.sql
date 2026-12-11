-- An email-link account owns the combined history after both methods are verified.
CREATE TABLE customer_verified_emails (
  subject TEXT PRIMARY KEY REFERENCES customer_google_accounts(subject),
  email TEXT NOT NULL
);
CREATE TABLE customer_google_links (
  google_subject TEXT PRIMARY KEY,
  account_subject TEXT NOT NULL UNIQUE REFERENCES customer_google_accounts(subject),
  CHECK (google_subject NOT LIKE 'firebase:%' AND account_subject LIKE 'firebase:%')
);
CREATE TRIGGER merge_customer_google_history AFTER INSERT ON customer_google_links
BEGIN
  UPDATE customer_addresses SET subject=NEW.account_subject WHERE subject=NEW.google_subject;
  UPDATE order_requests SET customer_subject=NEW.account_subject WHERE customer_subject=NEW.google_subject;
  INSERT INTO customer_profiles(subject,name,phone)
    SELECT NEW.account_subject,name,phone FROM customer_profiles WHERE subject=NEW.google_subject
    ON CONFLICT(subject) DO UPDATE SET phone=excluded.phone WHERE customer_profiles.phone='';
  DELETE FROM customer_profiles WHERE subject=NEW.google_subject;
  DELETE FROM customer_google_sessions WHERE subject=NEW.google_subject;
  DELETE FROM customer_google_accounts WHERE subject=NEW.google_subject;
END;

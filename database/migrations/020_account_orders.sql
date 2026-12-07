ALTER TABLE order_requests ADD COLUMN customer_subject TEXT REFERENCES customer_google_accounts(subject);
ALTER TABLE order_requests ADD COLUMN claim_digest TEXT;
ALTER TABLE order_requests ADD COLUMN claim_expires INTEGER;
CREATE UNIQUE INDEX order_claim_digest ON order_requests(claim_digest) WHERE claim_digest IS NOT NULL;
CREATE INDEX customer_order_history ON order_requests(customer_subject,id);

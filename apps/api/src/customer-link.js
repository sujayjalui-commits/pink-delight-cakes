export async function linkGoogleIdentity(db, session, identity) {
  if (identity.email_verified !== true || typeof identity.email !== 'string') return false;
  const email = identity.email.trim().toLowerCase();
  // Recheck the active session and verified inbox in the same write that moves ownership.
  const eligible = `SELECT s.subject FROM customer_google_sessions s
    JOIN customer_verified_emails e ON e.subject=s.subject
    WHERE s.token_hash=? AND s.expires>unixepoch() AND e.email=?`;
  const [, linked] = await db.batch([
    db.prepare(`INSERT INTO customer_google_links(google_subject,account_subject)
      SELECT ?, subject FROM (${eligible}) WHERE true ON CONFLICT DO NOTHING`).bind(identity.sub,session,email),
    db.prepare(`SELECT 1 FROM customer_google_links WHERE google_subject=? AND account_subject IN (${eligible})`).bind(identity.sub,session,email)
  ]);
  return linked.results.length === 1;
}

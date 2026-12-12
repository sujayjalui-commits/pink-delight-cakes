import { enforceCustomerEmailRateLimit } from './services/rate-limit-service.js';
import {linkGoogleIdentity} from './customer-link.js';
import {customerAddresses} from './customer-addresses.js';
import { createRemoteJWKSet, jwtVerify } from 'jose';

const keys = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));
const week = 7 * 86400;
const random = () => crypto.randomUUID() + crypto.randomUUID();
export async function hash(value) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
}

export async function googleAccount(request, env, action, executionCtx) {
  const headers = new Headers({ 'Cache-Control': 'no-store' });
  const reply = (body, status = 200) => Response.json(body, { status, headers });
  const cookies = new Map((request.headers.get('Cookie') || '').split(';').map(pair => pair.trim().split('=')));
  const cookie = (name, value, age) => headers.append('Set-Cookie',
    name + '=' + value + '; Path=/api/customer/; HttpOnly; SameSite=Strict; Max-Age=' + age +
    (request.url.startsWith('https:') ? '; Secure' : ''));
  const db = env.DB;
  const session = await hash(cookies.get('pd_customer') || '');
  const now = Math.floor(Date.now() / 1000);
  if (action === 'claim' || action === 'history' || action === 'profile' || action === 'addresses' || /^addresses\/[a-f0-9-]{36}$/.test(action)) {
    if (request.method !== 'GET' && request.headers.get('Origin') !== new URL(env.SITE_URL).origin) return reply({},403);
    const owner = await db.prepare('SELECT subject FROM customer_google_sessions WHERE token_hash=? AND expires>?').bind(session,now).first();
    if (!owner) return reply({error:'Please sign in again.'},401);
    if (action === 'history' && request.method === 'GET') {
      const {results} = await db.prepare(`SELECT id, json_extract(product_snapshot,'$.name') AS cake, event_date, fulfillment_type, status, quoted_amount,
        (status IN ('paid','scheduled','completed') OR EXISTS (SELECT 1 FROM order_request_status_history h WHERE h.order_request_id=o.id AND h.to_status IN ('paid','scheduled','completed'))) AS booked
        FROM order_requests o WHERE customer_subject=? ORDER BY id DESC`).bind(owner.subject).all();
      return reply({items:results});
    }
    if (action === 'claim' && request.method === 'POST') {
      const data = await request.json().catch(() => null);
      if (!/^[a-f0-9-]{36}$/.test(data?.token || '')) return reply({error:'Invalid booking link.'},400);
      if (data.claimSession !== await hash('claim:' + session)) {
        return reply({error:'The sign-in session changed. Reopen the original booking link while signed in.'},409);
      }
      const row = await db.prepare('UPDATE order_requests SET customer_subject=?, claim_digest=NULL, claim_expires=NULL WHERE claim_digest=? AND claim_expires>? AND customer_subject IS NULL AND EXISTS (SELECT 1 FROM customer_google_sessions WHERE token_hash=? AND subject=? AND expires>unixepoch()) RETURNING id')
        .bind(owner.subject,await hash(data.token),now,session,owner.subject).first();
      return row ? reply({id:row.id}) : reply({error:'This link has expired or has already been used. Check Order history or ask the bakery for a fresh link.'},410);
    }
    if (action === 'history' || action === 'claim') return reply({},405);
    if (action === 'profile') {
      if (request.method !== 'PUT') return reply({},405);
      const data = await request.json().catch(() => null);
      if (typeof data?.name !== 'string' || !data.name.trim() || data.name.length > 80 ||
          typeof data.phone !== 'string' || !/^(?:[+]91)?[0-9]{10}$|^$/.test(data.phone))
        return reply({error:'Enter your name and a valid Indian mobile number.'},400);
      await db.prepare('INSERT INTO customer_profiles(subject,name,phone) VALUES(?,?,?) ON CONFLICT(subject) DO UPDATE SET name=excluded.name,phone=excluded.phone').bind(owner.subject,data.name.trim(),data.phone).run();
      return reply({ok:true});
    }
    return customerAddresses(request,db,owner?.subject,action.split('/')[1],reply);
  }
  if (action === 'session' && request.method === 'GET') {
    const account = await db.prepare('SELECT COALESCE(name,display_name) AS display_name, phone, subject LIKE \'firebase:%\' AS email_login, EXISTS (SELECT 1 FROM customer_google_links l WHERE l.account_subject=customer_google_accounts.subject) AS linked, EXISTS (SELECT 1 FROM customer_verified_emails e WHERE e.subject=customer_google_accounts.subject) AS can_link FROM customer_google_accounts JOIN customer_google_sessions USING(subject) LEFT JOIN customer_profiles USING(subject) WHERE token_hash=? AND expires>?').bind(session, now).first();
    return reply({ account, claimSession: account ? await hash('claim:' + session) : null, configured: Boolean(env.GOOGLE_CLIENT_ID), emailConfigured: Boolean(env.FIREBASE_API_KEY) });
  }
  if (request.method !== 'POST') return reply({}, 405);
  if (request.headers.get('Origin') !== new URL(env.SITE_URL).origin) return reply({}, 403);
  if (action === 'logout') {
    await db.prepare('DELETE FROM customer_google_sessions WHERE token_hash=?').bind(session).run();
    cookie('pd_customer', '', 0);
    return reply({ ok: true });
  }
  if (action === 'email-send' || action === 'email-finish') {
    if (!env.FIREBASE_API_KEY) return reply({error:'Email sign-in is awaiting Firebase setup.'},503);
    const body = await request.json().catch(() => null);
    const email = typeof body?.email === 'string' ? body.email.trim() : '';
    if (typeof email !== 'string' || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return reply({error:'Enter a valid email address.'},400);
    const sending = action === 'email-send';
    if (!sending && (typeof body.code !== 'string' || !body.code || body.code.length > 2048)) return reply({error:'Open the link in your email.'},400);
    if (sending) {
      const limit = await enforceCustomerEmailRateLimit(env, request, executionCtx);
      if (!limit.ok) {
        headers.set("Retry-After", String(limit.retryAfterSeconds));
        return reply({error:limit.error},limit.status);
      }
    }
    const endpoint = sending ? 'sendOobCode' : 'signInWithEmailLink';
    const response = await fetch('https://identitytoolkit.googleapis.com/v1/accounts:'+endpoint+'?key='+encodeURIComponent(env.FIREBASE_API_KEY), {
      method:'POST', headers:{'Content-Type':'application/json'},
      body:JSON.stringify(sending ? {requestType:'EMAIL_SIGNIN',email,continueUrl:new URL('/account/', env.SITE_URL).href,canHandleCodeInApp:true} : {email,oobCode:body.code})
    });
    if (!response.ok) return reply({error:sending ? 'Email could not be sent. Try again later.' : 'Check the email address or request a fresh link.'},400);
    if (sending) return reply({ok:true});
    const verified = await response.json();
    if (!verified.localId || !verified.email) return reply({error:'Email verification failed.'},401);
    return createSession('firebase:'+verified.localId, verified.email.split('@')[0], verified.email.trim().toLowerCase());
  }
  if (!env.GOOGLE_CLIENT_ID) return reply({ error: 'Google sign-in is unavailable.' }, 503);
  const linking = action === 'link-challenge' || action === 'link-google';
  if (linking && !cookies.get('pd_customer')) return reply({error:'Sign in by email first.'},401);
  if (action === 'challenge' || action === 'link-challenge') {
    const nonce = random();
    if (linking) cookie('pd_link_nonce', await hash(nonce + session), 300);
    else cookie('pd_nonce', nonce, 300);
    return reply({ nonce, clientId: env.GOOGLE_CLIENT_ID });
  }
  if (action !== 'google' && action !== 'link-google') return reply({}, 404);
  let identity;
  try {
    const { credential } = await request.json();
    const { payload } = await jwtVerify(credential, keys, { algorithms: ['RS256'], audience: env.GOOGLE_CLIENT_ID,
      issuer: ['accounts.google.com','https://accounts.google.com'], requiredClaims: ['sub','exp','iat','nonce'], maxTokenAge: '5m' });
    const validNonce = linking ? cookies.get('pd_link_nonce') === await hash(payload.nonce + session) : payload.nonce === cookies.get('pd_nonce');
    if (!validNonce) return reply({}, 401);
    identity = payload;
  } catch { return reply({ error: 'Sign-in could not be verified. Try again.' }, 401); }
  if (linking) {
    cookie('pd_link_nonce','',0);
    if (!await linkGoogleIdentity(db,session,identity)) return reply({error:'Sign in with a fresh email link, then choose the Google account with the same verified email. Each method can be linked to one account.'},409);
    return reply({ok:true});
  }
  return createSession(identity.sub, String(identity.name || 'Customer'));
  async function createSession(subject, name, verifiedEmail) {
    const token = random();
    const tokenHash = await hash(token);
    const statements = [
      db.prepare('DELETE FROM customer_google_sessions WHERE expires<=? OR token_hash=?').bind(now, session),
      db.prepare(`INSERT INTO customer_google_accounts(subject,display_name)
        SELECT ?,? WHERE NOT EXISTS (SELECT 1 FROM customer_google_links WHERE google_subject=?)
        ON CONFLICT(subject) DO UPDATE SET display_name=excluded.display_name`).bind(subject,name,subject)
    ];
    if (verifiedEmail) statements.push(db.prepare(`INSERT INTO customer_verified_emails(subject,email) VALUES(?,?)
      ON CONFLICT(subject) DO UPDATE SET email=excluded.email`).bind(subject,verifiedEmail));
    statements.push(db.prepare(`INSERT INTO customer_google_sessions(token_hash,subject,expires)
      VALUES(?,COALESCE((SELECT account_subject FROM customer_google_links WHERE google_subject=?),?),?)`)
      .bind(tokenHash,subject,subject,now + week));
    await db.batch(statements);
    cookie('pd_nonce','',0);
    cookie('pd_customer',token,week);
    return reply({ ok: true });
  }
}

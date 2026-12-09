import { requireAdmin, requireProtectedAdminMutationRequest } from './middleware/admin-auth.js';
import { hash } from './google-account.js';

export async function adminBooking(request, env, path) {
  const violation = requireProtectedAdminMutationRequest(request);
  if (violation) return violation;
  const auth = await requireAdmin(request, env);
  if (!auth.ok) return auth.response;
  const reply = (body,status=200) => Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
  if (path.endsWith('/claim-link')) {
    const id = Number(path.split('/').at(-2));
    const token = crypto.randomUUID();
    const result = await env.DB.prepare(`UPDATE order_requests SET claim_digest=?, claim_expires=unixepoch()+604800
      WHERE id=? AND customer_subject IS NULL AND status IN ('scheduled','paid','completed') RETURNING id`)
      .bind(await hash(token),id).first();
    if (!result) return reply({error:'Choose a confirmed booking without a linked account.'},409);
    return reply({token});
  }
  const data = await request.json().catch(() => null);
  const {customer,phone,cake,date,amount,fulfillment,key} = data || {};
  if (![customer,cake].every(value => typeof value === 'string' && value.trim() && value.length <= 160)
      || !/^(?:\+91)?[0-9]{10}$/.test(phone) || !/^\d{4}-\d{2}-\d{2}$/.test(date)
      || !Number.isSafeInteger(amount) || amount <= 0 || !['pickup','local_delivery'].includes(fulfillment)
      || !/^[a-f0-9-]{36}$/.test(key)) return reply({error:'Check the customer, phone, cake, date, price and fulfillment.'},400);
  const calendarDate = new Date(date + 'T00:00:00Z');
  if (typeof date !== 'string' || date.startsWith('0000') || !Number.isFinite(calendarDate.getTime()) ||
      calendarDate.toISOString().slice(0, 10) !== date) {
    return reply({error:'Enter a valid calendar date for fulfillment.'},400);
  }
  let deliveryAddress = null;
  if (fulfillment === 'local_delivery') {
    const street = typeof data.street === 'string' ? data.street.trim() : '';
    if (!street || street.length > 240 || typeof data.pincode !== 'string' || !/^[1-9][0-9]{5}$/.test(data.pincode)) {
      return reply({error:'Enter the delivery street address and a valid six-digit pincode.'},400);
    }
    deliveryAddress = street + ', ' + data.pincode;
  }
  const submissionKey = 'admin:' + key;
  const [,,lookup] = await env.DB.batch([
    env.DB.prepare(`INSERT INTO order_requests(customer_name,customer_phone,product_snapshot,event_date,quoted_amount,fulfillment_type,
      delivery_address,status,source_channel,delivery_status,submission_key) VALUES(?,?,?,?,?,?,?,'scheduled','whatsapp',?,?)
      ON CONFLICT(submission_key) DO NOTHING`).bind(customer.trim(),phone,JSON.stringify({name:cake.trim()}),date,amount,fulfillment,deliveryAddress,
        fulfillment === 'pickup' ? 'not_applicable' : 'delivery_pending',submissionKey),
    env.DB.prepare(`INSERT INTO order_request_status_history(order_request_id,to_status,changed_by_admin_user_id,change_source)
      SELECT id,'scheduled',?,'admin_dashboard' FROM order_requests WHERE submission_key=? AND changes()=1`).bind(auth.admin.id,submissionKey),
    env.DB.prepare('SELECT id FROM order_requests WHERE submission_key=?').bind(submissionKey)
  ]);
  return reply({id:lookup.results[0].id});
}

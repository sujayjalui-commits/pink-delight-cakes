export async function customerAddresses(request, db, subject, id, reply) {
  if (!subject) return reply({error:'Please sign in again.'}, 401);
  if (request.method === 'GET' && !id) {
    const rows = await db.prepare('SELECT id,label,street,city,pincode FROM customer_addresses WHERE subject=? ORDER BY rowid')
      .bind(subject).all();
    return reply({addresses:rows.results});
  }
  if (id && request.method === 'DELETE') {
    const result = await db.prepare('DELETE FROM customer_addresses WHERE subject=? AND id=?').bind(subject,id).run();
    return reply({}, result.meta.changes ? 200 : 404);
  }
  if (request.method !== (id ? 'PUT' : 'POST')) return reply({},405);
  const data = await request.json().catch(() => null);
  const values = [];
  for (const [key,limit] of Object.entries({label:40,street:240,city:80,pincode:6})) {
    const value = data?.[key];
    if (typeof value !== 'string' || !value.trim() || value.length > limit)
      return reply({error:'Please check the address fields.'},400);
    values.push(value.trim());
  }
  if (!/^[1-9][0-9]{5}$/.test(values[3])) return reply({error:'Enter a six-digit Indian pincode.'},400);
  if (id) {
    const result = await db.prepare('UPDATE customer_addresses SET label=?,street=?,city=?,pincode=? WHERE subject=? AND id=?')
      .bind(...values,subject,id).run();
    return reply({}, result.meta.changes ? 200 : 404);
  }
  await db.prepare('INSERT INTO customer_addresses(label,street,city,pincode,subject,id) VALUES (?,?,?,?,?,?)')
    .bind(...values,subject,crypto.randomUUID()).run();
  return reply({},201);
}

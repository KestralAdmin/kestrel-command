// Opt-out links in campaign emails land on the website's unsubscribe page, which calls this.
import { adminClient, checkUnsubscribe, handle, HttpError, json, readBody } from '../_shared/util.ts';

Deno.serve(handle(async (req) => {
  const db = adminClient();
  const body = await readBody(req);
  const email = await checkUnsubscribe(db, String(body.e || ''), String(body.t || ''));
  if (!email) throw new HttpError(400, 'This opt-out link isn’t valid. Reply to the email with STOP and we’ll remove you.');
  const { error } = await db.from('suppression').upsert({ kind: 'email', value: email, reason: 'Unsubscribed from email', source: 'unsubscribe', by_id: null }, { onConflict: 'kind,value', ignoreDuplicates: true });
  if (error) throw new HttpError(500, error.message);
  await db.from('campaign_recipients').update({ status: 'unsubscribed', updated_at: new Date().toISOString() }).eq('email', email).in('status', ['queued', 'sent', 'replied']);
  await db.from('audit').insert({ user_id: null, action: 'Unsubscribed from email', detail: email.replace(/^(.).*(@.*)$/, '$1…$2') });
  return json({ ok: true });
}));

// HubSpot: scheduled sync, manual sync, list and contact lookups, outcome labels, and building campaign audiences.
import { adminClient, classifyRecipient, env, getCaller, getSecret, handle, HttpError, json, readBody, requirePerm, unsubKey, unsubscribeLink, type Caller } from '../_shared/util.ts';
import { HubSpot, runSync, CONTACT_PROPS, COMPANY_PROPS, mapContact, mapCompany } from '../_shared/hubspot.ts';

Deno.serve(handle(async (req) => {
  const db = adminClient();
  const body = await readBody(req);
  const action = String(body.action || '');

  const cronKey = env('CRON_KEY');
  const fromCron = !!cronKey && req.headers.get('x-cron-key') === cronKey;
  let caller: Caller | null = null;
  if (!fromCron) caller = await getCaller(req, db);

  if (action === 'export_audience' && caller) {
    requirePerm(caller, 'campaigns.edit');
    const rows: any[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await db.from('campaign_recipients').select('email, first_name, last_name, company, job_title').eq('campaign_id', String(body.campaign_id || '')).eq('status', 'queued').order('id').range(from, from + 999);
      if (error) throw new HttpError(500, error.message);
      rows.push(...(data || []));
      if (!data || data.length < 1000) break;
    }
    const key = await unsubKey(db);
    for (const r of rows) r.unsubscribe_link = await unsubscribeLink(db, r.email, key);
    await db.from('audit').insert({ user_id: caller.id, action: 'Exported campaign audience', detail: `${rows.length} people` });
    return json({ ok: true, rows });
  }

  const token = (await getSecret(db, 'hubspot_token')) || env('HUBSPOT_TOKEN') || '';
  if (!token) {
    if (fromCron) return json({ ok: false, skipped: 'HubSpot isn’t connected yet.' });
    throw new HttpError(400, 'HubSpot isn’t connected yet. An admin can add the key in Admin > Integrations.');
  }
  const hs = new HubSpot(token);

  if (action === 'sync') {
    if (caller) requirePerm(caller, 'sync.run');
    const result = await runSync(db, hs, { budgetMs: 110_000 });
    return json(result, result.ok ? 200 : 502);
  }

  if (!caller) throw new HttpError(401, 'Sign in first.');

  if (action === 'lists') {
    if (!(caller.can('campaigns.edit') || caller.can('screening.record'))) throw new HttpError(403, 'You don’t have clearance for that.');
    const lists = await hs.searchLists(String(body.query || ''));
    if (lists.length) await db.from('hs_lists').upsert(lists.map((l: any) => ({ ...l, synced_at: new Date().toISOString() })), { onConflict: 'id' });
    return json({ ok: true, lists });
  }

  if (action === 'contacts') {
    requirePerm(caller, 'booking.create');
    const q = String(body.query || '').trim();
    if (q.length < 2) return json({ ok: true, contacts: [] });
    const r = await hs.search('contacts', { query: q, properties: CONTACT_PROPS, limit: 10 });
    const contacts = (r.results || []).map(mapContact);
    if (contacts.length) await db.from('hs_contacts').upsert(contacts, { onConflict: 'id' });
    const companyIds = contacts.map((c: any) => c.company_id).filter(Boolean);
    if (companyIds.length) {
      const companies = (await hs.batchRead('companies', companyIds, COMPANY_PROPS)).map(mapCompany);
      if (companies.length) await db.from('hs_companies').upsert(companies, { onConflict: 'id' });
      const names = new Map(companies.map((c) => [c.id, c]));
      for (const c of contacts as any[]) { const co = names.get(c.company_id); if (co) { c.company_name = co.name || c.company_name; c.company_size = co.employees; } }
    }
    return json({ ok: true, contacts });
  }

  if (action === 'outcomes') {
    requirePerm(caller, 'integrations.manage');
    const labels = await hs.dispositionLabels();
    const { data: seen } = await db.from('hs_calls').select('disposition').not('disposition', 'is', null).limit(5000);
    const counts: Record<string, number> = {};
    for (const r of seen || []) counts[r.disposition] = (counts[r.disposition] || 0) + 1;
    return json({ ok: true, labels, counts });
  }

  if (action === 'build_audience') {
    requirePerm(caller, 'campaigns.edit');
    const { data: camp } = await db.from('campaigns').select('*').eq('id', String(body.campaign_id || '')).maybeSingle();
    if (!camp) throw new HttpError(404, 'Campaign not found.');
    const listId = camp.audience?.list_id;
    if (!listId) throw new HttpError(400, 'Pick a HubSpot list for this campaign first.');
    const ids = await hs.listMembers(String(listId), 10000);
    const contacts = (await hs.batchRead('contacts', ids, CONTACT_PROPS)).map(mapContact);
    const companyIds = Array.from(new Set(contacts.map((c) => c.company_id).filter(Boolean))) as string[];
    const companies = companyIds.length ? (await hs.batchRead('companies', companyIds, COMPANY_PROPS)).map(mapCompany) : [];
    const coName = new Map(companies.map((c) => [c.id, c.name]));
    const { data: sup } = await db.from('suppression').select('kind, value').in('kind', ['email', 'domain']);
    const supEmails = new Set((sup || []).filter((s) => s.kind === 'email').map((s) => String(s.value).toLowerCase()));
    const supDomains = new Set((sup || []).filter((s) => s.kind === 'domain').map((s) => String(s.value).toLowerCase()));
    const seen = new Set<string>();
    const rows: any[] = [];
    for (const c of contacts) {
      const company = (c.company_id && coName.get(c.company_id)) || c.company_name;
      const email = (c.email || '').toLowerCase();
      if (email && seen.has(email)) continue;
      if (email) seen.add(email);
      const v = classifyRecipient({ email, company }, supEmails, supDomains);
      rows.push({ campaign_id: camp.id, email: email || `missing-${c.id}@invalid`, first_name: c.first_name, last_name: c.last_name, company, job_title: c.job_title, contact_id: c.id, company_id: c.company_id, status: v.status, reason: v.reason, step: 0, updated_at: new Date().toISOString() });
    }
    await db.from('campaign_recipients').delete().eq('campaign_id', camp.id).in('status', ['queued', 'excluded']);
    for (let i = 0; i < rows.length; i += 500) {
      const { error } = await db.from('campaign_recipients').upsert(rows.slice(i, i + 500), { onConflict: 'campaign_id,email', ignoreDuplicates: true });
      if (error) throw new HttpError(500, error.message);
    }
    const reasons: Record<string, number> = {};
    for (const r of rows) if (r.status === 'excluded') reasons[r.reason] = (reasons[r.reason] || 0) + 1;
    const counts = { list: ids.length, queued: rows.filter((r) => r.status === 'queued').length, excluded: rows.filter((r) => r.status === 'excluded').length, reasons };
    await db.from('campaigns').update({ counts, status: camp.status === 'draft' ? 'built' : camp.status, built_at: new Date().toISOString() }).eq('id', camp.id);
    await db.from('audit').insert({ user_id: caller.id, action: 'Built campaign audience', detail: `${camp.name}: ${counts.queued} can be emailed, ${counts.excluded} left out` });
    return json({ ok: true, counts });
  }

  throw new HttpError(400, 'Unknown action.');
}));

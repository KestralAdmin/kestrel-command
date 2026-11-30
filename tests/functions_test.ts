// Deno tests for the HubSpot sync and email rules, with a fake HubSpot API and an in-memory database.
// Run: deno test --allow-env tests/functions_test.ts
import { HubSpot, runSync } from '../supabase/functions/_shared/hubspot.ts';
import { classifyRecipient, isCorporateName, checkUnsubscribe, b64url } from '../supabase/functions/_shared/util.ts';

function assert(cond: unknown, msg: string) { if (!cond) throw new Error('Assertion failed: ' + msg); }

// ---------- In-memory stand-in for the supabase-js query builder ----------
const DNC = 'custom-dnc-guid';
const CONNECTED = 'f240bbac-87c9-4f6e-bf70-924b57d47db7';
class FakeDb {
  tables: Record<string, any[]> = {};
  secrets: Record<string, string> = {};
  writes: Record<string, number> = {};
  t(name: string) { return (this.tables[name] ||= []); }
  rpc(fn: string, args: any) {
    if (fn === 'server_get_secret') return Promise.resolve({ data: this.secrets[args.secret_name] ?? null, error: null });
    if (fn === 'server_set_secret') { this.secrets[args.secret_name] = args.secret_value; return Promise.resolve({ data: null, error: null }); }
    return Promise.resolve({ data: null, error: { message: 'no rpc' } });
  }
  from(table: string) { return new Q(this, table); }
}
class Q {
  db: FakeDb; table: string; filters: ((r: any) => boolean)[] = []; mode = 'select'; payload: any; opts: any = {}; single = false;
  constructor(db: FakeDb, table: string) { this.db = db; this.table = table; }
  select(_c?: string, o?: any) { if (this.mode !== 'update') this.mode = o?.head ? 'count' : 'select'; return this; }
  eq(c: string, v: any) { this.filters.push((r) => r[c] === v); return this; }
  neq(c: string, v: any) { this.filters.push((r) => r[c] !== v); return this; }
  in(c: string, vs: any[]) { const s = new Set(vs); this.filters.push((r) => s.has(r[c])); return this; }
  is(c: string, v: any) { this.filters.push((r) => (r[c] ?? null) === v); return this; }
  not(c: string, _op: string, _v: any) { this.filters.push((r) => r[c] !== null && r[c] !== undefined); return this; }
  limit(_n: number) { return this; }
  maybeSingle() { this.single = true; return this; }
  update(v: any) { this.mode = 'update'; this.payload = v; return this; }
  delete() { this.mode = 'delete'; return this; }
  insert(v: any) { this.mode = 'insert'; this.payload = Array.isArray(v) ? v : [v]; return this; }
  upsert(v: any, o: any = {}) { this.mode = 'upsert'; this.payload = Array.isArray(v) ? v : [v]; this.opts = o; return this; }
  then(res: (v: any) => any, rej?: (e: any) => any) { try { return Promise.resolve(this.exec()).then(res, rej); } catch (e) { return Promise.reject(e).then(res, rej); } }
  exec() {
    const rows = this.db.t(this.table);
    const match = (r: any) => this.filters.every((f) => f(r));
    this.db.writes[this.table] = (this.db.writes[this.table] || 0) + (this.mode === 'select' || this.mode === 'count' ? 0 : 1);
    if (this.mode === 'select') { const d = rows.filter(match); return { data: this.single ? d[0] ?? null : d, error: null }; }
    if (this.mode === 'count') return { count: rows.filter(match).length, error: null };
    if (this.mode === 'update') { rows.filter(match).forEach((r) => Object.assign(r, this.payload)); return { data: null, error: null }; }
    if (this.mode === 'delete') { this.db.tables[this.table] = rows.filter((r) => !match(r)); return { data: null, error: null }; }
    if (this.mode === 'insert') { rows.push(...this.payload.map((p: any) => ({ ...p }))); return { data: null, error: null }; }
    const keys = String(this.opts.onConflict || 'id').split(',');
    for (const p of this.payload) {
      const row = { ...p };
      if (this.table === 'hs_calls') row.category = row.disposition === DNC ? 'do_not_call' : row.disposition === CONNECTED ? 'conversation' : 'no_answer';
      const i = rows.findIndex((r) => keys.every((k) => r[k] === row[k]));
      if (i >= 0) { if (!this.opts.ignoreDuplicates) rows[i] = { ...rows[i], ...row }; } else rows.push(row);
    }
    return { data: null, error: null };
  }
}

// ---------- Fake HubSpot ----------
function fakeHubSpot() {
  const base = Date.parse('2026-11-20T09:00:00Z');
  const calls = Array.from({ length: 250 }, (_, i) => ({
    id: String(1000 + i),
    properties: {
      hs_timestamp: new Date(base + i * 60000).toISOString(),
      hs_lastmodifieddate: new Date(base + i * 60000 + 5000).toISOString(),
      hs_call_disposition: i === 7 ? DNC : i % 5 === 0 ? CONNECTED : '73a0d17f-1163-4015-bdd5-ec830791da20',
      hs_call_status: 'COMPLETED', hs_call_direction: 'OUTBOUND', hs_call_duration: String(i % 5 === 0 ? 180000 : 8000),
      hs_call_recording_url: i % 2 ? 'https://rec.example/' + i + '.mp3' : 'http://insecure.example/x.mp3',
      hs_call_body: '<p>Summary ' + i + '</p>', hubspot_owner_id: i % 2 ? '501' : '502',
      hs_call_to_number: '+44 1632 960' + String(100 + i).slice(-3),
      hs_call_callee_object_type: i % 10 === 3 ? '' : 'CONTACT', hs_call_callee_object_id: i % 10 === 3 ? '' : String(9000 + (i % 40)),
    },
  }));
  const log: string[] = [];
  let throttled = false;
  const fetcher = async (url: string, init: RequestInit) => {
    const u = new URL(url);
    const body = init.body ? JSON.parse(String(init.body)) : null;
    log.push(init.method + ' ' + u.pathname);
    const ok = (d: unknown) => new Response(JSON.stringify(d), { status: 200, headers: { 'Content-Type': 'application/json' } });
    if (!throttled && u.pathname.endsWith('/owners')) { throttled = true; return new Response('{"message":"slow down"}', { status: 429, headers: { 'Retry-After': '0' } }); }
    if (u.pathname === '/account-info/v3/details') return ok({ portalId: 4242, timeZone: 'Europe/London' });
    if (u.pathname === '/crm/v3/owners') {
      const after = u.searchParams.get('after');
      return after ? ok({ results: [{ id: '502', email: 'aisha@kestrel.test', firstName: 'Aisha' }] }) : ok({ results: [{ id: '501', email: 'Tom@Kestrel.test', firstName: 'Tom' }], paging: { next: { after: 'p2' } } });
    }
    if (u.pathname === '/crm/v3/objects/calls/search') {
      const since = Number(body.filterGroups[0].filters[0].value);
      const all = calls.filter((c) => Date.parse(c.properties.hs_lastmodifieddate) >= since);
      const start = Number(body.after || 0);
      const page = all.slice(start, start + body.limit);
      return ok({ results: page, paging: start + body.limit < all.length ? { next: { after: String(start + body.limit) } } : undefined });
    }
    if (u.pathname === '/crm/v4/associations/calls/contacts/batch/read') return ok({ results: body.inputs.map((x: any) => ({ from: { id: x.id }, to: [{ toObjectId: 9999 }] })) });
    if (u.pathname === '/crm/v3/objects/contacts/batch/read') return ok({ results: body.inputs.map((x: any) => ({ id: x.id, properties: { firstname: 'C' + x.id, lastname: 'Smith', email: 'c' + x.id + '@firm.example', phone: '01632 960' + String(x.id).slice(-3), company: 'Firm ' + x.id + ' Ltd', associatedcompanyid: String(Number(x.id) % 7 + 1) } })) });
    if (u.pathname === '/crm/v3/objects/companies/batch/read') return ok({ results: body.inputs.map((x: any) => ({ id: x.id, properties: { name: 'Company ' + x.id + ' Ltd', numberofemployees: '25' } })) });
    if (u.pathname === '/crm/v3/pipelines/deals') return ok({ results: [{ id: 'default', label: 'Kestrel sales', stages: [{ id: 's1', label: 'Discovery booked' }, { id: 's2', label: 'Pilot signed' }] }] });
    if (u.pathname === '/crm/v3/objects/deals/search') return ok({ results: [{ id: 'd1', properties: { dealname: 'Acme pilot', dealstage: 's2', pipeline: 'default', amount: '3000', hs_lastmodifieddate: new Date(base).toISOString() } }] });
    return new Response('{"message":"not found"}', { status: 404 });
  };
  return { fetcher, log, calls };
}

Deno.test('first sync mirrors owners, calls, contacts, companies and deals', async () => {
  const db = new FakeDb();
  db.t('profiles').push({ id: 'u-tom', email: 'tom@kestrel.test', hubspot_owner_id: null }, { id: 'u-ana', email: 'ana@kestrel.test', hubspot_owner_id: null });
  const { fetcher, log } = fakeHubSpot();
  const hs = new HubSpot('tok', fetcher);
  const r = await runSync(db as any, hs, { now: () => Date.parse('2026-11-30T09:00:00Z') });
  assert(r.ok, 'sync ok: ' + r.error);
  assert(r.owners === 2, 'owners ' + r.owners);
  assert(db.t('profiles').find((p) => p.id === 'u-tom').hubspot_owner_id === '501', 'Tom linked by email, case-insensitive');
  assert(db.t('profiles').find((p) => p.id === 'u-ana').hubspot_owner_id === null, 'unmatched person left unlinked');
  assert(db.t('hs_calls').length === 250 && r.calls === 250, 'all calls stored: ' + db.t('hs_calls').length);
  const c3 = db.t('hs_calls').find((c) => c.id === '1003');
  assert(c3.contact_id === '9999', 'contact found through associations when callee missing');
  assert(db.t('hs_calls').find((c) => c.id === '1000').recording_url === null, 'insecure recording link dropped');
  assert(db.t('hs_calls').find((c) => c.id === '1001').recording_url.startsWith('https://'), 'secure recording link kept');
  assert(db.t('hs_contacts').length === 37, 'contacts fetched once each: ' + db.t('hs_contacts').length);
  assert(db.t('hs_companies').length === 7, 'companies fetched: ' + db.t('hs_companies').length);
  assert(db.t('suppression').length === 1 && db.t('suppression')[0].source === 'call', 'do-not-call outcome suppressed');
  assert(db.t('hs_deals')[0].stage_label === 'Pilot signed', 'deal stage label');
  const st = db.t('sync_state')[0].value;
  assert(st.portal_id === 4242 && st.calls_since_ms > 0 && st.error === null, 'state saved');
  assert(log.filter((l) => l.includes('owners')).length === 3, 'rate limit retried once');
});

Deno.test('second sync only asks for changes and fetches no contacts again', async () => {
  const db = new FakeDb();
  const { fetcher } = fakeHubSpot();
  const now = () => Date.parse('2026-11-30T09:00:00Z');
  await runSync(db as any, new HubSpot('tok', fetcher), { now });
  const { fetcher: f2, log } = fakeHubSpot();
  const r = await runSync(db as any, new HubSpot('tok', f2), { now });
  assert(r.ok, 'ok');
  assert(r.calls <= 1, 'only the boundary call re-read: ' + r.calls);
  assert(!log.some((l) => l.includes('contacts/batch/read')), 'no contact lookups');
  assert(db.t('suppression').length === 1, 'no duplicate suppression');
});

Deno.test('a bad key is reported, not thrown', async () => {
  const db = new FakeDb();
  const hs = new HubSpot('bad', async () => new Response('{"message":"Authentication credentials not found"}', { status: 401 }));
  const r = await runSync(db as any, hs, {});
  assert(!r.ok && /rejected the key/.test(r.error || ''), 'error message: ' + r.error);
  assert(db.t('sync_state')[0].value.error, 'error stored for the Integrations screen');
});

Deno.test('email rules follow PECR for corporate subscribers', () => {
  const none = new Set<string>();
  assert(isCorporateName('Ashby Accountants Ltd') && isCorporateName('Brook LLP') && isCorporateName('Acme Limited') && isCorporateName('Big PLC'), 'corporate names');
  assert(!isCorporateName('Bob Smith Plumbing') && !isCorporateName('Smith & Co'), 'non-corporate names');
  assert(classifyRecipient({ email: 'jane@ashby.co.uk', company: 'Ashby Ltd' }, none, none).status === 'queued', 'Ltd with work email queued');
  assert(classifyRecipient({ email: 'jane@gmail.com', company: 'Ashby Ltd' }, none, none).reason === 'Personal email address', 'personal address excluded');
  assert(classifyRecipient({ email: 'bob@smith.co.uk', company: 'Smith & Co' }, none, none).reason === 'Not a limited company or LLP', 'partnership excluded');
  assert(classifyRecipient({ email: 'x@y.co.uk', company: null }, none, none).reason === 'Company type unknown', 'unknown excluded');
  assert(classifyRecipient({ email: 'jane@ashby.co.uk', company: 'Ashby Ltd' }, new Set(['jane@ashby.co.uk']), none).reason === 'On the do-not-contact list', 'suppressed email');
  assert(classifyRecipient({ email: 'jane@ashby.co.uk', company: 'Ashby Ltd' }, none, new Set(['ashby.co.uk'])).reason === 'On the do-not-contact list', 'suppressed domain');
  assert(classifyRecipient({ email: 'not-an-email', company: 'Ashby Ltd' }, none, none).status === 'excluded', 'invalid email');
});

Deno.test('unsubscribe links are signed', async () => {
  Deno.env.set('SITE_URL', 'https://kestrel.example');
  const db = new FakeDb();
  const { unsubscribeLink } = await import('../supabase/functions/_shared/util.ts');
  const link = await unsubscribeLink(db as any, 'Jane@Ashby.co.uk');
  const u = new URL(link);
  assert(u.origin + u.pathname === 'https://kestrel.example/unsubscribe.html', 'link points at the site');
  assert(await checkUnsubscribe(db as any, u.searchParams.get('e')!, u.searchParams.get('t')!) === 'jane@ashby.co.uk', 'valid token accepted');
  assert(await checkUnsubscribe(db as any, b64url('someone@else.com'), u.searchParams.get('t')!) === null, 'token for another address rejected');
});

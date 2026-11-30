// HubSpot client and the sync that mirrors owners, calls (logged by Trellus), contacts, companies and deals.
// Uses HubSpot's v3/v4 endpoints, which HubSpot supports until September 2027. HS_PATHS keeps them in one place.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.118.0';

export const HS_BASE = 'https://api.hubapi.com';
export const HS_PATHS = {
  account: '/account-info/v3/details',
  owners: '/crm/v3/owners',
  search: (obj: string) => `/crm/v3/objects/${obj}/search`,
  batchRead: (obj: string) => `/crm/v3/objects/${obj}/batch/read`,
  assoc: (from: string, to: string) => `/crm/v4/associations/${from}/${to}/batch/read`,
  pipelines: '/crm/v3/pipelines/deals',
  listsSearch: '/crm/v3/lists/search',
  listMembers: (id: string) => `/crm/v3/lists/${encodeURIComponent(id)}/memberships`,
  dispositions: '/calling/v1/dispositions',
  callProperty: '/crm/v3/properties/calls/hs_call_disposition',
};

export class HubSpotError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

export type Fetcher = (url: string, init: RequestInit) => Promise<Response>;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class HubSpot {
  token: string;
  fetcher: Fetcher;
  calls = 0;
  constructor(token: string, fetcher: Fetcher = fetch) { this.token = token; this.fetcher = fetcher; }

  async req(method: string, path: string, body?: unknown, query?: Record<string, string | number | undefined>): Promise<any> {
    const qs = query ? '?' + Object.entries(query).filter(([, v]) => v !== undefined && v !== '').map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`).join('&') : '';
    for (let attempt = 0; attempt < 4; attempt++) {
      this.calls++;
      const res = await this.fetcher(HS_BASE + path + qs, {
        method,
        headers: { Authorization: `Bearer ${this.token}`, 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      if (res.status === 429 || res.status >= 500) {
        const wait = Number(res.headers.get('Retry-After')) * 1000 || 600 * (attempt + 1);
        await sleep(Math.min(wait, 5000));
        continue;
      }
      const text = await res.text();
      let data: any = null;
      try { data = text ? JSON.parse(text) : null; } catch { data = { message: text }; }
      if (!res.ok) {
        const msg = res.status === 401 ? 'HubSpot rejected the key. Check the service key in Admin > Integrations.'
          : res.status === 403 ? `The HubSpot key is missing a scope for this (${(data && (data.message || data.category)) || 'forbidden'}).`
          : (data && data.message) || `HubSpot error ${res.status}`;
        throw new HubSpotError(res.status, msg);
      }
      return data;
    }
    throw new HubSpotError(429, 'HubSpot is rate limiting. The next sync will carry on.');
  }

  async account() { return this.req('GET', HS_PATHS.account); }

  async owners() {
    const out: any[] = [];
    let after: string | undefined;
    do {
      const r = await this.req('GET', HS_PATHS.owners, undefined, { limit: 100, after, archived: 'false' });
      out.push(...(r.results || []));
      after = r.paging?.next?.after;
    } while (after);
    return out;
  }

  async search(obj: string, body: Record<string, unknown>) { return this.req('POST', HS_PATHS.search(obj), body); }

  async batchRead(obj: string, ids: string[], properties: string[]) {
    const out: any[] = [];
    for (let i = 0; i < ids.length; i += 100) {
      const r = await this.req('POST', HS_PATHS.batchRead(obj), { properties, inputs: ids.slice(i, i + 100).map((id) => ({ id })) });
      out.push(...(r.results || []));
    }
    return out;
  }

  // Map of fromId -> first associated toId.
  async firstAssociations(from: string, to: string, ids: string[]): Promise<Map<string, string>> {
    const map = new Map<string, string>();
    for (let i = 0; i < ids.length; i += 100) {
      const r = await this.req('POST', HS_PATHS.assoc(from, to), { inputs: ids.slice(i, i + 100).map((id) => ({ id })) });
      for (const row of r.results || []) {
        const target = (row.to || [])[0];
        if (target) map.set(String(row.from?.id), String(target.toObjectId ?? target.id));
      }
    }
    return map;
  }

  async searchLists(query: string) {
    const r = await this.req('POST', HS_PATHS.listsSearch, { query: query || '', count: 50, offset: 0, additionalProperties: ['hs_list_size'] });
    return (r.lists || r.results || []).filter((l: any) => !l.objectTypeId || l.objectTypeId === '0-1').map((l: any) => ({
      id: String(l.listId ?? l.id),
      name: String(l.name || 'Untitled list'),
      size: Number(l.additionalProperties?.hs_list_size ?? l.size ?? 0) || null,
    }));
  }

  async listMembers(listId: string, max = 10000): Promise<string[]> {
    const ids: string[] = [];
    let after: string | undefined;
    do {
      const r = await this.req('GET', HS_PATHS.listMembers(listId), undefined, { limit: 250, after });
      for (const m of r.results || []) ids.push(String(typeof m === 'object' ? (m.recordId ?? m.id) : m));
      after = r.paging?.next?.after;
    } while (after && ids.length < max);
    return ids;
  }

  async dispositionLabels(): Promise<Record<string, string>> {
    const labels: Record<string, string> = {};
    try {
      const p = await this.req('GET', HS_PATHS.callProperty);
      for (const o of p.options || []) if (o.value) labels[o.value] = o.label || o.value;
    } catch { /* property read needs an extra scope on some accounts */ }
    try {
      const d = await this.req('GET', HS_PATHS.dispositions);
      for (const o of d || []) if (o.id && !labels[o.id]) labels[o.id] = o.label;
    } catch { /* older endpoint may be unavailable */ }
    return labels;
  }
}

// ---------- Mapping HubSpot records to Kestrel rows ----------
const ts = (v: unknown) => { if (!v) return null; const n = Number(v); const d = isNaN(n) ? new Date(String(v)) : new Date(n); return isNaN(d.getTime()) ? null : d.toISOString(); };
const int = (v: unknown) => { const n = parseInt(String(v ?? ''), 10); return isNaN(n) ? null : n; };
const str = (v: unknown) => (v === undefined || v === null || v === '' ? null : String(v));

export const CALL_PROPS = ['hs_timestamp', 'hs_call_title', 'hs_call_body', 'hs_call_disposition', 'hs_call_status', 'hs_call_direction', 'hs_call_duration', 'hs_call_recording_url', 'hs_call_to_number', 'hs_call_from_number', 'hubspot_owner_id', 'hs_call_callee_object_id', 'hs_call_callee_object_type', 'hs_lastmodifieddate'];
export const CONTACT_PROPS = ['firstname', 'lastname', 'email', 'phone', 'mobilephone', 'jobtitle', 'company', 'associatedcompanyid', 'lastmodifieddate'];
export const COMPANY_PROPS = ['name', 'domain', 'phone', 'city', 'numberofemployees', 'industry', 'hs_lastmodifieddate'];
export const DEAL_PROPS = ['dealname', 'dealstage', 'pipeline', 'amount', 'closedate', 'hubspot_owner_id', 'hs_lastmodifieddate'];

export function mapCall(r: any) {
  const p = r.properties || {};
  const calleeType = String(p.hs_call_callee_object_type || '').toUpperCase();
  const recording = str(p.hs_call_recording_url);
  return {
    id: String(r.id),
    owner_id: str(p.hubspot_owner_id),
    ts: ts(p.hs_timestamp) || ts(r.createdAt) || new Date().toISOString(),
    title: str(p.hs_call_title),
    body: str(p.hs_call_body)?.slice(0, 20000) ?? null,
    disposition: str(p.hs_call_disposition),
    status: str(p.hs_call_status),
    direction: str(p.hs_call_direction),
    duration_ms: int(p.hs_call_duration),
    recording_url: recording && /^https:\/\//i.test(recording) ? recording : null,
    to_number: str(p.hs_call_to_number),
    from_number: str(p.hs_call_from_number),
    contact_id: (calleeType === 'CONTACT' || calleeType === '0-1') ? str(p.hs_call_callee_object_id) : null,
    company_id: (calleeType === 'COMPANY' || calleeType === '0-2') ? str(p.hs_call_callee_object_id) : null,
    hs_updated_at: ts(p.hs_lastmodifieddate || r.updatedAt),
  };
}
export function mapContact(r: any) {
  const p = r.properties || {};
  return { id: String(r.id), first_name: str(p.firstname), last_name: str(p.lastname), email: str(p.email)?.toLowerCase() ?? null, phone: str(p.phone), mobile: str(p.mobilephone), job_title: str(p.jobtitle), company_name: str(p.company), company_id: str(p.associatedcompanyid), hs_updated_at: ts(p.lastmodifieddate || r.updatedAt) };
}
export function mapCompany(r: any) {
  const p = r.properties || {};
  return { id: String(r.id), name: str(p.name), domain: str(p.domain), phone: str(p.phone), city: str(p.city), employees: int(p.numberofemployees), industry: str(p.industry), hs_updated_at: ts(p.hs_lastmodifieddate || r.updatedAt) };
}
export function mapDeal(r: any, stages: Map<string, { label: string; pipeline: string }>, pipelines: Map<string, string>) {
  const p = r.properties || {};
  const st = stages.get(String(p.dealstage));
  const amount = p.amount === undefined || p.amount === null || p.amount === '' ? null : Number(p.amount);
  return { id: String(r.id), name: str(p.dealname), stage: str(p.dealstage), stage_label: st?.label || str(p.dealstage), pipeline: str(p.pipeline), pipeline_label: pipelines.get(String(p.pipeline)) || str(p.pipeline), amount: amount === null || isNaN(amount) ? null : amount, close_date: ts(p.closedate), owner_id: str(p.hubspot_owner_id), hs_updated_at: ts(p.hs_lastmodifieddate || r.updatedAt) };
}

// ---------- The sync ----------
const DAY = 86400000;
const PHONE = (s: string | null) => (s || '').replace(/\D+/g, '').replace(/^44/, '0');

async function upsert(db: SupabaseClient, table: string, rows: any[]) {
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await db.from(table).upsert(rows.slice(i, i + 500), { onConflict: 'id' });
    if (error) throw new Error(`Saving ${table}: ${error.message}`);
  }
}
async function missingIds(db: SupabaseClient, table: string, ids: string[]): Promise<string[]> {
  const uniq = Array.from(new Set(ids.filter(Boolean)));
  const have = new Set<string>();
  for (let i = 0; i < uniq.length; i += 300) {
    const { data, error } = await db.from(table).select('id').in('id', uniq.slice(i, i + 300));
    if (error) throw new Error(error.message);
    for (const r of data || []) have.add(String(r.id));
  }
  return uniq.filter((id) => !have.has(id));
}

export type SyncResult = { ok: boolean; owners: number; calls: number; contacts: number; companies: number; deals: number; suppressed: number; more: boolean; error?: string; apiCalls: number };

export async function runSync(db: SupabaseClient, hs: HubSpot, opts: { budgetMs?: number; firstDays?: number; now?: () => number } = {}): Promise<SyncResult> {
  const now = opts.now || Date.now;
  const started = now();
  const budget = opts.budgetMs ?? 100_000;
  const left = () => budget - (now() - started);
  const { data: st } = await db.from('sync_state').select('value').eq('key', 'hubspot').maybeSingle();
  const state: Record<string, any> = (st?.value as Record<string, any>) || {};
  const res: SyncResult = { ok: true, owners: 0, calls: 0, contacts: 0, companies: 0, deals: 0, suppressed: 0, more: false, apiCalls: 0 };
  try {
    if (!state.portal_id) {
      try { const info = await hs.account(); state.portal_id = info.portalId ?? info.portal_id ?? null; state.time_zone = info.timeZone ?? null; } catch (e) { if (e instanceof HubSpotError && e.status === 401) throw e; }
    }

    // Owners, and link them to Kestrel accounts with the same email.
    const owners = await hs.owners();
    await upsert(db, 'hs_owners', owners.map((o: any) => ({ id: String(o.id), email: o.email?.toLowerCase() || null, first_name: o.firstName || null, last_name: o.lastName || null, archived: !!o.archived, synced_at: new Date(now()).toISOString() })));
    res.owners = owners.length;
    const { data: unlinked } = await db.from('profiles').select('id, email').is('hubspot_owner_id', null);
    const taken = new Set(((await db.from('profiles').select('hubspot_owner_id').not('hubspot_owner_id', 'is', null)).data || []).map((r: any) => String(r.hubspot_owner_id)));
    for (const p of unlinked || []) {
      const o = owners.find((x: any) => x.email && x.email.toLowerCase() === String(p.email).toLowerCase() && !taken.has(String(x.id)));
      if (o) { await db.from('profiles').update({ hubspot_owner_id: String(o.id) }).eq('id', p.id); taken.add(String(o.id)); }
    }

    // Calls changed since the last run (Trellus logs each call into HubSpot).
    let since = Number(state.calls_since_ms) || (now() - (opts.firstDays ?? 60) * DAY);
    let maxSeen = since;
    let after: string | undefined;
    const callRows: any[] = [];
    while (left() > 15_000) {
      const r = await hs.search('calls', {
        filterGroups: [{ filters: [{ propertyName: 'hs_lastmodifieddate', operator: 'GTE', value: String(since) }] }],
        sorts: [{ propertyName: 'hs_lastmodifieddate', direction: 'ASCENDING' }],
        properties: CALL_PROPS, limit: 100, after,
      });
      const rows = (r.results || []).map(mapCall);
      callRows.push(...rows);
      for (const row of rows) { const t = row.hs_updated_at ? Date.parse(row.hs_updated_at) : 0; if (t > maxSeen) maxSeen = t; }
      after = r.paging?.next?.after;
      if (!after) break;
      if (Number(after) >= 9900) { since = maxSeen; after = undefined; } // search results cap at 10,000; restart from the newest seen
    }
    res.more = !!after;
    // Calls logged against a company or with no callee: look up the contact through associations.
    const needContact = callRows.filter((c) => !c.contact_id).map((c) => c.id);
    if (needContact.length && left() > 10_000) {
      const assoc = await hs.firstAssociations('calls', 'contacts', needContact);
      for (const c of callRows) if (!c.contact_id && assoc.has(c.id)) c.contact_id = assoc.get(c.id);
    }
    const byId = new Map(callRows.map((c) => [c.id, c]));
    await upsert(db, 'hs_calls', Array.from(byId.values()).map((c) => ({ ...c, synced_at: new Date(now()).toISOString() })));
    res.calls = byId.size;
    if (maxSeen > Number(state.calls_since_ms || 0)) state.calls_since_ms = maxSeen;

    // Contacts and companies we haven't seen yet.
    const newContacts = await missingIds(db, 'hs_contacts', Array.from(byId.values()).map((c) => c.contact_id));
    if (newContacts.length && left() > 8_000) {
      const contacts = (await hs.batchRead('contacts', newContacts, CONTACT_PROPS)).map(mapContact);
      await upsert(db, 'hs_contacts', contacts);
      res.contacts = contacts.length;
      const companyIds = contacts.map((c) => c.company_id).concat(Array.from(byId.values()).map((c) => c.company_id)) as string[];
      const newCompanies = await missingIds(db, 'hs_companies', companyIds);
      if (newCompanies.length && left() > 6_000) {
        const companies = (await hs.batchRead('companies', newCompanies, COMPANY_PROPS)).map(mapCompany);
        await upsert(db, 'hs_companies', companies);
        res.companies = companies.length;
      }
    }

    // Do-not-call outcomes go straight onto the do-not-contact list.
    const dnc = Array.from(byId.values()).filter((c) => c.disposition);
    if (dnc.length) {
      const { data: cat } = await db.from('hs_calls').select('id, contact_id, to_number').in('id', dnc.map((c) => c.id)).eq('category', 'do_not_call');
      for (const c of cat || []) {
        let phone = PHONE(c.to_number);
        let firm: string | null = null;
        if (c.contact_id) {
          const { data: ct } = await db.from('hs_contacts').select('phone, mobile, company_name').eq('id', c.contact_id).maybeSingle();
          phone = phone || PHONE(ct?.phone || ct?.mobile || null);
          firm = ct?.company_name || null;
        }
        if (phone.length >= 10) {
          const { error } = await db.from('suppression').upsert({ kind: 'phone', value: phone, reason: 'Do not call outcome in HubSpot', source: 'call', firm, by_id: null }, { onConflict: 'kind,value', ignoreDuplicates: true });
          if (!error) res.suppressed++;
        }
      }
    }

    // Deals, for the read-only pipeline view.
    if (left() > 6_000) {
      try {
        const stages = new Map<string, { label: string; pipeline: string }>();
        const pipes = new Map<string, string>();
        const pl = await hs.req('GET', HS_PATHS.pipelines);
        for (const p of pl.results || []) { pipes.set(String(p.id), p.label); for (const s of p.stages || []) stages.set(String(s.id), { label: s.label, pipeline: String(p.id) }); }
        const dSince = Number(state.deals_since_ms) || (now() - 365 * DAY);
        let dMax = dSince, dAfter: string | undefined;
        const deals: any[] = [];
        do {
          const r = await hs.search('deals', { filterGroups: [{ filters: [{ propertyName: 'hs_lastmodifieddate', operator: 'GTE', value: String(dSince) }] }], sorts: [{ propertyName: 'hs_lastmodifieddate', direction: 'ASCENDING' }], properties: DEAL_PROPS, limit: 100, after: dAfter });
          for (const d of r.results || []) { const m = mapDeal(d, stages, pipes); deals.push(m); const t = m.hs_updated_at ? Date.parse(m.hs_updated_at) : 0; if (t > dMax) dMax = t; }
          dAfter = r.paging?.next?.after;
        } while (dAfter && left() > 5_000 && Number(dAfter) < 9900);
        await upsert(db, 'hs_deals', deals.map((d) => ({ ...d, synced_at: new Date(now()).toISOString() })));
        res.deals = deals.length;
        state.deals_since_ms = dMax;
        state.deals_ok = true;
      } catch (e) {
        state.deals_ok = false;
        state.deals_error = e instanceof Error ? e.message : String(e);
      }
    }
    state.last_ok = new Date(now()).toISOString();
    state.error = null;
  } catch (e) {
    res.ok = false;
    res.error = e instanceof Error ? e.message : String(e);
    state.error = res.error;
  }
  res.apiCalls = hs.calls;
  state.last_run = new Date(now()).toISOString();
  state.last_result = res;
  await db.from('sync_state').upsert({ key: 'hubspot', value: state, updated_at: new Date(now()).toISOString() }, { onConflict: 'key' });
  return res;
}

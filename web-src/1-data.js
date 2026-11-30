/* ---------- Connection ---------- */
const CFG = window.KESTREL || {};
const sb = (window.supabase && CFG.supabaseUrl && CFG.supabaseKey)
  ? window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'implicit' } })
  : null;

const TABLES = ['profiles', 'clients', 'client_setters', 'bookings', 'invoices', 'payouts', 'coaching', 'call_reviews', 'suppression', 'screenings', 'playbook', 'campaigns', 'hs_owners', 'hs_deals', 'hs_lists', 'sync_state'];
const S = { gate: 'loading', session: null, me: null, viewAs: null, settings: null, data: Object.fromEntries(TABLES.concat(['audit', 'stats']).map(t => [t, []])), idx: {}, loadedAt: 0, status: null, authMsg: '' };
const UI = { route: 'command', sub: {}, f: {}, client: null, sheet: null, overflow: [], calls: { rows: [], more: false, loading: false, key: '' } };

function D(t) { return S.data[t] || []; }
function byId(t, id) { if (!id) return null; let m = S.idx[t]; if (!m) { m = new Map(D(t).map(r => [r.id, r])); S.idx[t] = m; } return m.get(id) || null; }
function settings() { return (S.settings && S.settings.data) || {}; }
function setRows(t, rows) { S.data[t] = rows || []; delete S.idx[t]; }
function upsertLocal(t, row) { if (!row) return; const a = D(t), i = a.findIndex(r => r.id === row.id); if (i >= 0) a[i] = row; else a.unshift(row); delete S.idx[t]; }
function removeLocal(t, id) { S.data[t] = D(t).filter(r => r.id !== id); delete S.idx[t]; }

/* Errors from the database are written for people (see the guards in the migrations), so they can be shown as they are. */
function friendly(err) {
  const m = (err && (err.message || err.error_description || err.error)) || String(err || '');
  if (/JSON object requested|0 rows|multiple \(or no\) rows/i.test(m)) return 'That change wasn’t allowed for your account.';
  if (/row-level security|permission denied/i.test(m)) return 'You don’t have clearance for that.';
  if (/duplicate key/i.test(m)) return 'That already exists.';
  if (/Failed to fetch|NetworkError|network/i.test(m)) return 'Can’t reach the server. Check your connection.';
  return m.replace(/^.*?ERROR:\s*/, '') || 'Something went wrong.';
}
async function run(promise) { const r = await promise; if (r.error) { const e = new Error(friendly(r.error)); e.raw = r.error; throw e; } return r.data; }
async function ins(t, row) { const d = await run(sb.from(t).insert(row).select().single()); upsertLocal(t, d); return d; }
async function updRow(t, id, patch, key) { const d = await run(sb.from(t).update(patch).eq(key || 'id', id).select().single()); upsertLocal(t, d); return d; }
async function delRow(t, id) { await run(sb.from(t).delete().eq('id', id)); removeLocal(t, id); }
async function fn(name, body) {
  const { data, error } = await sb.functions.invoke(name, { body });
  if (error) {
    let msg = error.message;
    try { const j = await error.context.json(); msg = j.error || msg; } catch (e) { /* keep the generic message */ }
    throw new Error(msg);
  }
  if (data && data.error) throw new Error(data.error);
  return data;
}
async function act(btn, work) {
  const label = btn ? btn.innerHTML : '';
  if (btn) { btn.disabled = true; btn.innerHTML = 'Working…'; }
  try { return await work(); }
  catch (e) { toast(e.message || 'Something went wrong.'); return undefined; }
  finally { if (btn && document.body.contains(btn)) { btn.disabled = false; btn.innerHTML = label; } }
}

/* ---------- Loading everything the signed-in person may see ---------- */
async function loadSettings() { const r = await sb.from('settings').select('*').eq('id', 1).maybeSingle(); if (!r.error) S.settings = r.data; }
async function loadTable(t) {
  let q = sb.from(t).select('*');
  if (t === 'bookings') q = q.order('created_at', { ascending: false }).limit(5000);
  if (t === 'hs_deals') q = q.order('hs_updated_at', { ascending: false }).limit(2000);
  if (t === 'playbook') q = q.order('sort');
  const r = await q;
  if (!r.error) setRows(t, r.data);
}
async function loadStats() {
  const r = await sb.from('call_stats_daily').select('*').gte('day', dayKey(now() - 400 * DAY)).limit(20000);
  if (!r.error) setRows('stats', r.data.map(x => Object.assign({ id: x.user_id + x.day }, x)));
}
async function loadAudit() {
  if (!can('audit.view', S.me)) return;
  const r = await sb.from('audit').select('*').order('at', { ascending: false }).limit(400);
  if (!r.error) setRows('audit', r.data);
}
async function loadAll() {
  await loadSettings();
  await Promise.all(TABLES.map(loadTable).concat([loadStats(), loadAudit()]));
  S.loadedAt = now();
}
let reloadTimers = {};
function reloadSoon(t) {
  clearTimeout(reloadTimers[t]);
  reloadTimers[t] = setTimeout(async () => {
    if (t === 'settings') await loadSettings(); else if (t === 'sync_state') { await loadTable('sync_state'); await loadStats(); await loadTable('hs_deals'); await loadTable('suppression'); } else await loadTable(t);
    if (t === 'profiles') { const me = byId('profiles', S.me && S.me.id); if (me) S.me = me; if (S.me && !S.me.active) { await sb.auth.signOut(); return; } }
    renderAll();
  }, 250);
}
let channel = null;
function subscribe() {
  if (channel) sb.removeChannel(channel);
  channel = sb.channel('kestrel-live');
  ['bookings', 'clients', 'client_setters', 'invoices', 'payouts', 'profiles', 'settings', 'suppression', 'screenings', 'playbook', 'campaigns', 'coaching', 'call_reviews', 'sync_state']
    .forEach(t => channel.on('postgres_changes', { event: '*', schema: 'public', table: t }, () => reloadSoon(t)));
  channel.subscribe();
}

/* ---------- Clearance and scope ---------- */
function viewer() { return (S.viewAs && byId('profiles', S.viewAs)) || S.me; }
function permsFor(role) { if (role === 'admin') return null; const p = (settings().perms || {})[role]; return new Set(p || []); }
function can(p, u) { u = u || viewer(); if (!u || !u.active) return false; if (u.role === 'admin') return true; return permsFor(u.role).has(p); }
function teamOf(leadId) { return D('profiles').filter(u => u.team_lead === leadId && u.active).map(u => u.id); }
function scopeIds(u) {
  u = u || viewer(); if (!u) return new Set();
  if (can('scope.all', u)) return null;
  if (can('scope.team', u)) return new Set([u.id].concat(teamOf(u.id)));
  return new Set([u.id]);
}
function inScope(id, u) { const s = scopeIds(u); return !s || s.has(id); }
function scopedPeople(u) { const s = scopeIds(u); return D('profiles').filter(x => x.active && (!s || s.has(x.id))); }
function setterIdsOf(cid) { return D('client_setters').filter(cs => cs.client_id === cid).map(cs => cs.user_id); }
function visibleClients(u) { u = u || viewer(); const s = scopeIds(u); return D('clients').filter(c => !s || setterIdsOf(c.id).some(id => s.has(id))); }
function userName(id) { const u = byId('profiles', id); return u ? u.name : 'Former member'; }
function clientName(id) { const c = byId('clients', id); return c ? c.name : 'Unknown client'; }
function avatar(u, size) { u = typeof u === 'string' ? byId('profiles', u) : u; const n = u ? u.name : '?'; return '<span class="avatar" style="background:' + esc((u && u.colour) || '#cbc5bb') + (size ? ';width:' + size + 'px;height:' + size + 'px;font-size:' + Math.round(size * .38) + 'px' : '') + '" title="' + esc(n) + '">' + esc(initials(n)) + '</span>'; }
function hubspotUrl(kind, id) {
  const st = (D('sync_state').find(s => s.key === 'hubspot') || {}).value || {};
  if (!st.portal_id) return null;
  const obj = { contact: '0-1', company: '0-2', deal: '0-3' }[kind];
  return id ? 'https://app.hubspot.com/contacts/' + st.portal_id + '/record/' + obj + '/' + id : 'https://app.hubspot.com/contacts/' + st.portal_id + '/objects/0-1/views/all/list';
}
function syncState() { return (D('sync_state').find(s => s.key === 'hubspot') || {}).value || {}; }

/* ---------- Business rules ---------- */
const acceptHours = () => Number(settings().acceptHours) || 48;
function decisionOf(b) {
  if (b.qa_status !== 'pass') return b.qa_status === 'reject' ? 'qareject' : b.qa_status === 'fix' ? 'fix' : 'qa';
  if (b.decision === 'accepted') return 'accepted';
  if (b.decision === 'rejected') return 'rejected';
  if (b.qa_at && now() - T(b.qa_at) > acceptHours() * HOUR) return 'auto';
  return 'waiting';
}
const isAccepted = b => { const d = decisionOf(b); return d === 'accepted' || d === 'auto'; };
const isBillable = b => isAccepted(b) && b.outcome !== 'noshow';
const DEC_PILL = { qa: ['Needs QA', 'w'], fix: ['Sent back to fix', 'w'], qareject: ['Failed QA', 'r'], waiting: ['Waiting for client', 'b'], accepted: ['Accepted', 'g'], auto: ['Accepted (no reply)', 'g'], rejected: ['Client rejected', 'r'] };
function decPill(b) { const d = DEC_PILL[decisionOf(b)]; return '<span class="pill ' + d[1] + '">' + esc(d[0]) + '</span>'; }
function acceptedAt(b) { return T(b.decision_at) || (b.qa_at ? T(b.qa_at) + acceptHours() * HOUR : T(b.created_at)); }
function clientPrice(c, at) { if (c.plan === 'pilot' || (c.converted_at && at < T(c.converted_at))) return Number(c.pilot_price); return Number(c.per_call); }
function pilotDay(c) { return Math.max(1, Math.floor((sod(now()) - sod(c.started_at)) / DAY) + 1); }
function clientBookings(cid) { return D('bookings').filter(b => b.client_id === cid); }
function monthAccepted(cid, t) { const m = monthKey(t || now()); return clientBookings(cid).filter(b => isBillable(b) && monthKey(acceptedAt(b)) === m).length; }
function pilotAccepted(c) { return clientBookings(c.id).filter(b => isBillable(b) && (!c.converted_at || acceptedAt(b) < T(c.converted_at))).length; }

/* Calls: daily stats per person (from HubSpot via the call_stats_daily view) */
function statsFor(ids, from, to) { const a = dayKey(from), b = dayKey(to); return D('stats').filter(r => (!ids || ids.has(r.user_id)) && r.day >= a && r.day <= b); }
function totals(rows) { return { dials: sum(rows, r => r.dials), conversations: sum(rows, r => r.conversations), interested: sum(rows, r => r.interested), meetings: sum(rows, r => r.meetings), talk: sum(rows, r => r.talk_seconds) }; }
function workdays(n) { const out = []; let t = sod(now()); while (out.length < n) { if (!isWeekend(t)) out.unshift(t); t -= DAY; } return out; }
function weekStart() { const d = new Date(sod(now())); const w = (d.getDay() + 6) % 7; return d.getTime() - w * DAY; }

/* Setter pay */
function payItems(setterId) {
  const pay = settings().pay || { perCall: 50, bonus: 100 };
  const paidB = new Set(), paidBonus = new Set();
  D('payouts').filter(p => p.setter_id === setterId).forEach(p => { (p.booking_ids || []).forEach(x => paidB.add(x)); (p.bonus_client_ids || []).forEach(x => paidBonus.add(x)); });
  const items = [];
  for (const b of D('bookings')) {
    if (b.setter_id !== setterId || !isBillable(b)) continue;
    const inv = b.invoice_id ? byId('invoices', b.invoice_id) : null;
    const state = paidB.has(b.id) ? 'paid' : inv && inv.status === 'paid' ? 'payable' : 'earned';
    items.push({ kind: 'call', id: b.id, at: acceptedAt(b), label: b.firm + ' for ' + clientName(b.client_id), amount: Number(pay.perCall), state });
  }
  for (const c of D('clients')) {
    if (!c.converted_at || !setterIdsOf(c.id).includes(setterId)) continue;
    items.push({ kind: 'bonus', id: c.id, at: T(c.converted_at), label: 'Bonus: ' + c.name + ' moved to the monthly plan', amount: Number(pay.bonus), state: paidBonus.has(c.id) ? 'paid' : 'payable' });
  }
  return items.sort((a, b) => b.at - a.at);
}

/* Money */
const liveInv = i => i.status === 'sent' || i.status === 'paid';
function invoicedIn(m) { return sum(D('invoices').filter(i => liveInv(i) && monthKey(i.issued_at) === m), i => Number(i.total)); }
function receivedIn(m) { return sum(D('invoices').filter(i => i.status === 'paid' && i.paid_at && monthKey(i.paid_at) === m), i => Number(i.total)); }
function unbilled(c) { return clientBookings(c.id).filter(b => isBillable(b) && !b.invoice_id); }
function monthSales(m) {
  let s = invoicedIn(m);
  for (const c of D('clients')) for (const b of unbilled(c)) if (monthKey(acceptedAt(b)) === m) s += clientPrice(c, acceptedAt(b));
  return s;
}
function mrr() { return sum(D('clients').filter(c => c.plan === 'ongoing' && c.status === 'active'), c => Number(c.monthly)); }
function owed() { return sum(D('invoices').filter(i => i.status === 'sent'), i => Number(i.total)); }
function overdueInv() { return D('invoices').filter(i => i.status === 'sent' && T(i.due_at) < now()); }
function rolling12() { const from = addMonths(som(now()), -11); return sum(D('invoices').filter(i => liveInv(i) && T(i.issued_at) >= from), i => Number(i.total)); }
function planMonths() {
  const [y, m] = String(settings().start || '2026-12').split('-').map(Number);
  const start = new Date(y, m - 1, 1).getTime();
  return PLAN_SALES.map((v, i) => ({ t: addMonths(start, i), plan: v }));
}
function planFor(t) { const k = monthKey(t); const p = planMonths().find(x => monthKey(x.t) === k); return p ? p.plan : null; }
function screeningStatus() {
  const latest = new Map();
  for (const s of D('screenings')) { const k = s.list_id || s.list_name; const cur = latest.get(k); if (!cur || s.screened_at > cur.screened_at) latest.set(k, s); }
  return Array.from(latest.values()).map(s => { const age = Math.floor((sod(now()) - sod(s.screened_at)) / DAY); return Object.assign({}, s, { age, state: age > 28 ? 'overdue' : age > 21 ? 'due' : 'ok' }); }).sort((a, b) => b.age - a.age);
}

// Test double for supabase-js, used only by the browser tests. Serves made-up data from memory.
(function () {
  const SEED = window.__SEED__;
  const DAY = 864e5, HOUR = 36e5, now = Date.now();
  const sod = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
  const iso = t => new Date(t).toISOString();
  let n = 0; const id = p => p + '-' + (++n).toString(16).padStart(6, '0') + '-0000-0000-000000000000';
  const P = (key, name, role, extra) => Object.assign({ id: 'u-' + key, email: key + '@kestrel.test', name, role, title: null, team_lead: null, target_dials: 80, colour: { evan: '#fe6924', hannah: '#45d69b', marcus: '#8f6bff', tom: '#4cc9ff', aisha: '#ffb347', new: '#ff7eb6' }[key], active: true, is_owner: false, hubspot_owner_id: 'o-' + key, invited_at: iso(now - 30 * DAY), activated_at: iso(now - 29 * DAY), last_sign_in_at: iso(now - 2 * HOUR), created_at: iso(now - 30 * DAY) }, extra || {});
  const db = {
    settings: [{ id: 1, data: SEED.settings, updated_at: iso(now) }],
    profiles: [P('evan', 'Evan', 'admin', { is_owner: true, title: 'Founder', target_dials: 60 }), P('hannah', 'Hannah Price', 'manager'), P('marcus', 'Marcus Reid', 'lead'), P('tom', 'Tom Baker', 'rep', { team_lead: 'u-marcus', title: 'Setter' }), P('aisha', 'Aisha Begum', 'rep', { team_lead: 'u-marcus', title: 'Setter' }), P('new', 'Sam New', 'rep', { hubspot_owner_id: null, last_sign_in_at: null, activated_at: null })],
    clients: [
      { id: 'c-harbour', name: 'Harbourline IT Services', niche: 'IT support', plan: 'ongoing', status: 'active', started_at: iso(now - 70 * DAY), converted_at: iso(now - 40 * DAY), monthly: 1500, per_call: 150, pilot_price: 200, pilot_cap: 10, target: 10, contact: 'Daniel Morgan', email: 'daniel@harbourline.example', calendar: 'https://cal.example/harbour', icp: 'Professional services firms, 20 to 100 staff', definition: 'IT decision maker with a stated problem', offer: 'Free IT health check', script: 'Hi, it’s [you] for Harbourline IT…', docs: { agreement: true, dpa: true, kickoff: true }, created_at: iso(now - 70 * DAY) },
      { id: 'c-linden', name: 'Linden People Partners', niche: 'HR consultancy', plan: 'pilot', status: 'active', started_at: iso(now - 12 * DAY), converted_at: null, monthly: 1500, per_call: 150, pilot_price: 200, pilot_cap: 10, target: 10, contact: 'Sarah Whitfield', docs: { agreement: true, dpa: false, kickoff: true }, created_at: iso(now - 12 * DAY) }
    ],
    client_setters: [{ client_id: 'c-harbour', user_id: 'u-tom' }, { client_id: 'c-harbour', user_id: 'u-aisha' }, { client_id: 'c-linden', user_id: 'u-aisha' }],
    bookings: [], invoices: [], payouts: [], coaching: [], call_reviews: [], suppression: [{ id: id('s'), kind: 'phone', value: '01632960999', reason: 'Do not call outcome in HubSpot', source: 'call', firm: 'Brook Ltd', by_id: null, created_at: iso(now - 3 * DAY) }],
    screenings: [{ id: id('sc'), list_id: 'L1', list_name: 'IT support, Surrey', records: 420, screened_at: new Date(now - 10 * DAY).toISOString().slice(0, 10), by_id: 'u-hannah', created_at: iso(now - 10 * DAY) }, { id: id('sc'), list_id: 'L2', list_name: 'HR, London', records: 300, screened_at: new Date(now - 33 * DAY).toISOString().slice(0, 10), by_id: 'u-hannah', created_at: iso(now - 33 * DAY) }],
    playbook: SEED.playbook,
    campaigns: [{ id: 'cm-1', name: 'Surrey IT firms, December', client_id: null, status: 'built', audience: { list_id: 'L1', list_name: 'IT support, Surrey' }, steps: [{ day: 0, subject: 'Quick question, {{first_name}}', body: 'Hi {{first_name}},\n\nHow do most of your new clients find {{company}} today?' }, { day: 4, subject: 'Re: Quick question', body: 'A short follow-up.' }], from_name: 'Evan', reply_to: 'evan@kestrel.test', counts: { list: 420, queued: 311, excluded: 109, reasons: { 'Not a limited company or LLP': 61, 'Personal email address': 27, 'Company type unknown': 16, 'On the do-not-contact list': 5 } }, built_at: iso(now - 2 * HOUR), created_by: 'u-evan', created_at: iso(now - DAY), updated_at: iso(now - 2 * HOUR) }],
    campaign_recipients: [],
    audit: [],
    hs_owners: ['evan', 'hannah', 'marcus', 'tom', 'aisha', 'sam'].map(k => ({ id: 'o-' + k, email: k + '@kestrel.test', first_name: k[0].toUpperCase() + k.slice(1), last_name: '', archived: false })),
    hs_deals: [{ id: 'd1', name: 'Ashby Accountants pilot', stage: 's1', stage_label: 'Discovery booked', pipeline: 'p', pipeline_label: 'Kestrel sales', amount: 3000, close_date: iso(now + 10 * DAY), owner_id: 'o-evan', hs_updated_at: iso(now - DAY) }, { id: 'd2', name: 'Brook HR', stage: 's2', stage_label: 'Proposal sent', pipeline: 'p', pipeline_label: 'Kestrel sales', amount: 6000, owner_id: 'o-evan', hs_updated_at: iso(now - 3 * DAY) }],
    hs_lists: [], hs_contacts: [], hs_companies: [], hs_calls: [],
    sync_state: [{ key: 'hubspot', value: { portal_id: 4242, last_run: iso(now - 6 * 60000), last_ok: iso(now - 6 * 60000), error: null, last_result: { calls: 128, contacts: 12, deals: 2, owners: 6, ok: true } }, updated_at: iso(now) }]
  };
  // Calls over the last 20 days
  const cats = ['no_answer', 'no_answer', 'no_answer', 'voicemail', 'gatekeeper', 'conversation', 'no_answer', 'interested', 'not_interested', 'no_answer', 'meeting', 'no_answer'];
  for (let i = 0; i < 40; i++) db.hs_contacts.push({ id: 'ct' + i, first_name: ['James', 'Sophie', 'Oliver', 'Emily'][i % 4], last_name: ['Turner', 'Hughes', 'Clarke', 'Wood'][i % 4], email: 'c' + i + '@firm' + i + '.example', phone: '01632 960' + String(100 + i), job_title: 'Managing Director', company_name: 'Firm ' + i + ' Ltd', company_id: 'co' + (i % 10) });
  for (let i = 0; i < 10; i++) db.hs_companies.push({ id: 'co' + i, name: ['Ashby', 'Brook', 'Calder', 'Dunmore', 'Elder', 'Fenwick', 'Glen', 'Hartley', 'Ivel', 'Jarrow'][i] + ' Accountants Ltd', employees: 20 + i * 7 });
  let ci = 0;
  for (let d = 20; d >= 0; d--) {
    const day = sod(now - d * DAY); const wd = new Date(day).getDay(); if (wd === 0 || wd === 6) continue;
    for (const [owner, count] of [['o-tom', 70], ['o-aisha', 80], ['o-marcus', 25], ['o-evan', 30]]) {
      const c = d === 0 ? Math.round(count * 0.4) : count;
      for (let k = 0; k < c; k++) {
        const ts = day + 9 * HOUR + Math.floor(k * (7.5 * HOUR / c)); if (ts > now) continue;
        const cat = cats[(k + d) % cats.length];
        db.hs_calls.push({ id: 'call' + (++ci), owner_id: owner, ts: iso(ts), title: 'Call', body: CONV(cat) ? '<p><b>Summary:</b> Spoke to the MD about their IT support.</p><ul><li>Contract ends in March</li><li>Wants a quote</li></ul>' + (cat === 'meeting' ? '<p>Transcript:</p><p>Rep (0.0 - 4.2): Hi, it’s Tom from Kestrel. Have I caught you at a bad time?</p><p>Prospect (4.5 - 9.1): Go on, you’ve got a minute.</p>' : '') : null, disposition: 'g-' + cat, status: 'COMPLETED', direction: 'OUTBOUND', duration_ms: CONV(cat) ? 120000 + k * 1000 : 9000, recording_url: CONV(cat) ? 'https://recordings.example/call' + ci + '.mp3' : null, to_number: '+44 1632 960' + String(100 + (k % 40)), contact_id: 'ct' + (k % 40), company_id: null, category: cat, hs_updated_at: iso(ts) });
      }
    }
  }
  function CONV(c) { return ['conversation', 'interested', 'meeting', 'not_interested', 'do_not_call'].includes(c); }
  // Bookings in several states
  const mk = (setter, client, daysAgo, qa, decision, extra) => db.bookings.push(Object.assign({ id: id('b'), client_id: client, setter_id: setter, firm: 'Firm ' + daysAgo + ' Ltd', contact: 'Jane Holt', contact_role: 'Managing Director', hubspot_contact_id: 'ct' + daysAgo, hubspot_call_id: 'call' + (10 + daysAgo), call_at: iso(now - daysAgo * DAY + 3 * DAY), size: '10–49', need: 'Contract ends in March', timing: 'This quarter', notes: 'Prefers video', qa_status: qa, qa_by: qa === 'pending' ? null : 'u-marcus', qa_at: qa === 'pending' ? null : iso(now - daysAgo * DAY + 2 * HOUR), qa_checks: qa === 'pass' ? { person: true, fit: true, need: true, time: true, invite: true, notes: true } : {}, qa_reason: qa === 'fix' ? 'Spoke to the office manager, not the MD' : null, decision, decision_at: decision === 'pending' ? null : iso(now - daysAgo * DAY + 20 * HOUR), decision_reason: decision === 'rejected' ? 'Firm too small' : null, outcome: daysAgo > 4 && decision === 'accepted' ? 'held' : 'upcoming', invoice_id: null, created_at: iso(now - daysAgo * DAY) }, extra || {}));
  for (let i = 30; i >= 6; i -= 3) mk(i % 2 ? 'u-tom' : 'u-aisha', 'c-harbour', i, 'pass', i === 18 ? 'rejected' : 'accepted');
  mk('u-aisha', 'c-linden', 8, 'pass', 'accepted'); mk('u-aisha', 'c-linden', 5, 'pass', 'accepted'); mk('u-aisha', 'c-linden', 4, 'pass', 'accepted');
  mk('u-tom', 'c-harbour', 1, 'pass', 'pending'); mk('u-tom', 'c-harbour', 0.2, 'pending', 'pending'); mk('u-aisha', 'c-harbour', 0.4, 'pending', 'pending'); mk('u-tom', 'c-harbour', 2, 'fix', 'pending');
  // Invoices
  const inv = (client, kind, status, daysAgo, lines, period) => { const r = { id: id('i'), number: 'KES-' + (1001 + db.invoices.length), client_id: client, kind, period, issued_at: iso(now - daysAgo * DAY), due_at: iso(now - daysAgo * DAY + 14 * DAY), status, paid_at: status === 'paid' ? iso(now - daysAgo * DAY + 6 * DAY) : null, lines, total: lines.reduce((t, l) => t + l.q * l.u, 0), credited_by: null, created_at: iso(now - daysAgo * DAY) }; db.invoices.push(r); return r; };
  const dep = inv('c-harbour', 'deposit', 'paid', 70, [{ d: 'Pilot deposit', q: 1, u: 500 }], 'Pilot');
  const pil = inv('c-harbour', 'pilot', 'paid', 40, [{ d: 'Pilot calls', q: 5, u: 200 }, { d: 'Less deposit', q: 1, u: -500 }], 'Pilot'); dep.credited_by = pil.id;
  db.bookings.filter(b => b.client_id === 'c-harbour' && b.decision === 'accepted').slice(0, 5).forEach(b => { b.invoice_id = pil.id; });
  inv('c-linden', 'deposit', 'sent', 12, [{ d: 'Pilot deposit', q: 1, u: 500 }], 'Pilot');
  db.payouts.push({ id: id('po'), setter_id: 'u-tom', period: 'Pilot', booking_ids: db.bookings.filter(b => b.invoice_id === pil.id && b.setter_id === 'u-tom').map(b => b.id), bonus_client_ids: [], amount: 150, paid_at: iso(now - 30 * DAY), paid_by: 'u-evan' });
  db.coaching.push({ id: id('n'), user_id: 'u-tom', by_id: 'u-marcus', text: 'Slow the opener down.', created_at: iso(now - 2 * DAY) });
  for (let i = 0; i < 40; i++) db.campaign_recipients.push({ id: i + 1, campaign_id: 'cm-1', email: 'c' + i + '@firm' + i + '.example', first_name: 'James', last_name: 'Turner', company: i % 5 ? 'Firm ' + i + ' Ltd' : 'Smith & Co', job_title: 'MD', status: i % 5 ? 'queued' : 'excluded', reason: i % 5 ? null : 'Not a limited company or LLP', step: 0 });
  for (let i = 0; i < 12; i++) db.audit.push({ id: i + 1, at: iso(now - i * 3 * HOUR), user_id: ['u-evan', 'u-marcus', 'u-tom'][i % 3], action: ['Signed in', 'Passed quality check', 'Booked a call'][i % 3], detail: 'Firm ' + i + ' Ltd' });

  const views = {
    call_stats_daily: () => {
      const m = new Map();
      for (const c of db.hs_calls) { const p = db.profiles.find(x => x.hubspot_owner_id === c.owner_id); if (!p) continue; const d = new Date(c.ts); const day = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); const k = p.id + day; const r = m.get(k) || { user_id: p.id, day, dials: 0, conversations: 0, interested: 0, meetings: 0, talk_seconds: 0 }; r.dials++; if (CONV(c.category)) { r.conversations++; r.talk_seconds += Math.round(c.duration_ms / 1000); } if (c.category === 'interested' || c.category === 'meeting') r.interested++; if (c.category === 'meeting') r.meetings++; m.set(k, r); }
      return Array.from(m.values());
    },
    calls_feed: () => db.hs_calls.map(c => { const p = db.profiles.find(x => x.hubspot_owner_id === c.owner_id); const ct = db.hs_contacts.find(x => x.id === c.contact_id) || {}; const co = db.hs_companies.find(x => x.id === ct.company_id) || {}; return Object.assign({}, c, { user_id: p ? p.id : null, contact_name: [ct.first_name, ct.last_name].filter(Boolean).join(' ') || null, contact_role: ct.job_title || null, contact_email: ct.email || null, contact_phone: ct.phone || c.to_number, company_name: co.name || ct.company_name || null, company_size: co.employees || null, reviews: db.call_reviews.filter(r => r.call_id === c.id).length }); })
  };
  const log = window.__CALLS__ = [];
  window.__DB__ = db;
  class Q {
    constructor(t) { this.t = t; this.f = []; this.mode = 'select'; this.ord = []; this.lim = null; this.rng = null; this.one = null; this.cnt = false; this.ret = false; }
    select(c, o) { if (this.mode === 'select') this.mode = 'select'; else this.ret = true; if (o && o.count) this.cnt = true; return this; }
    eq(c, v) { this.f.push(r => r[c] === v); return this; } neq(c, v) { this.f.push(r => r[c] !== v); return this; }
    in(c, v) { this.f.push(r => v.includes(r[c])); return this; } gte(c, v) { this.f.push(r => r[c] >= v); return this; } lt(c, v) { this.f.push(r => r[c] < v); return this; }
    is(c, v) { this.f.push(r => (r[c] ?? null) === v); return this; } not(c) { this.f.push(r => r[c] != null); return this; }
    or(expr) { const parts = expr.split(',').map(p => { const m = p.match(/^(\w+)\.ilike\.%(.*)%$/); return m && (r => String(r[m[1]] || '').toLowerCase().includes(m[2].toLowerCase())); }).filter(Boolean); this.f.push(r => parts.some(p => p(r))); return this; }
    order(c, o) { this.ord.push([c, !(o && o.ascending === false)]); return this; } limit(n) { this.lim = n; return this; } range(a, b) { this.rng = [a, b]; return this; }
    single() { this.one = 'single'; return this; } maybeSingle() { this.one = 'maybe'; return this; }
    insert(r) { this.mode = 'insert'; this.payload = Array.isArray(r) ? r : [r]; return this; }
    update(p) { this.mode = 'update'; this.payload = p; return this; }
    delete() { this.mode = 'delete'; return this; }
    then(res, rej) { return new Promise(r => setTimeout(r, 5)).then(() => this.run()).then(res, rej); }
    run() {
      log.push(this.mode + ' ' + this.t);
      const src = views[this.t] ? views[this.t]() : (db[this.t] = db[this.t] || []);
      const match = r => this.f.every(f => f(r));
      if (this.mode === 'insert') { const rows = this.payload.map(p => Object.assign({ id: id(this.t.slice(0, 2)), created_at: new Date().toISOString() }, this.t === 'invoices' ? { number: 'KES-' + (1001 + db.invoices.length), status: 'draft', issued_at: new Date().toISOString(), due_at: new Date(Date.now() + 14 * DAY).toISOString(), total: (p.lines || []).reduce((t, l) => t + l.q * l.u, 0) } : {}, this.t === 'bookings' ? { qa_status: 'pending', decision: 'pending', outcome: 'upcoming', qa_checks: {} } : {}, p)); src.push(...rows); return { data: this.one ? rows[0] : rows, error: null }; }
      if (this.mode === 'update') { const rows = src.filter(match); if (this.t === 'bookings' && 'qa_status' in this.payload) Object.assign(this.payload, { qa_by: window.__ME__, qa_at: new Date().toISOString() }); if (this.t === 'bookings' && 'decision' in this.payload) this.payload.decision_at = new Date().toISOString(); if (this.t === 'invoices' && this.payload.status === 'paid') this.payload.paid_at = new Date().toISOString(); rows.forEach(r => Object.assign(r, this.payload)); if (this.one && rows.length !== 1) return { data: null, error: { message: 'JSON object requested, multiple (or no) rows returned' } }; return { data: this.one ? rows[0] : rows, error: null }; }
      if (this.mode === 'delete') { const keep = src.filter(r => !match(r)); db[this.t] = keep; return { data: null, error: null }; }
      let rows = src.filter(match);
      for (const [c, asc] of this.ord.slice().reverse()) rows = rows.slice().sort((a, b) => (a[c] > b[c] ? 1 : a[c] < b[c] ? -1 : 0) * (asc ? 1 : -1));
      const total = rows.length;
      if (this.rng) rows = rows.slice(this.rng[0], this.rng[1] + 1);
      if (this.lim) rows = rows.slice(0, this.lim);
      if (this.one) return { data: rows[0] || null, error: this.one === 'single' && rows.length !== 1 ? { message: 'JSON object requested, multiple (or no) rows returned' } : null };
      return { data: rows.map(r => Object.assign({}, r)), error: null, count: this.cnt ? total : null };
    }
  }
  // The office wallboard, worked out from the fake tables the way the database function does it.
  function fakeBoard(args) {
    const b = window.__BOARD__;
    if (args.p_token ? !(b && args.p_token === b.token) : !session) return { data: null, error: { message: 'This wallboard link has been turned off. Ask your admin for a new one.', code: '42501' } };
    if (b && args.p_token) b.last_seen_at = new Date().toISOString();
    const day0 = new Date(); day0.setHours(0, 0, 0, 0);
    const m0 = new Date(day0); m0.setDate(1);
    const conv = ['conversation', 'interested', 'meeting', 'not_interested', 'do_not_call'];
    const short = n => n.split(' ')[0] + (n.split(' ')[1] ? ' ' + n.split(' ')[1][0] + '.' : '');
    const prof = id => db.profiles.find(p => p.id === id) || {};
    const client = id => (db.clients.find(c => c.id === id) || {}).name;
    const people = db.profiles.filter(p => p.active && (p.role === 'rep' || p.role === 'lead')).map(p => {
      const calls = db.hs_calls.filter(c => c.owner_id === p.hubspot_owner_id && new Date(c.ts) >= day0);
      return { id: p.id, name: short(p.name), colour: p.colour, role: p.role, target: p.target_dials, dials: calls.length, conversations: calls.filter(c => conv.includes(c.category)).length,
        booked: db.bookings.filter(x => x.setter_id === p.id && new Date(x.created_at) >= day0).length,
        accepted_month: db.bookings.filter(x => x.setter_id === p.id && x.decision === 'accepted' && x.decision_at && new Date(x.decision_at) >= m0).length };
    }).sort((a, c) => c.booked - a.booked || c.dials - a.dials || a.name.localeCompare(c.name));
    const events = [];
    db.bookings.forEach(x => {
      const base = { setter: prof(x.setter_id).name.split(' ')[0], colour: prof(x.setter_id).colour, client: client(x.client_id), call_at: x.call_at, qa_status: x.qa_status, decision: x.decision };
      if (new Date(x.created_at) >= day0) events.push(Object.assign({ id: x.id + ':booked', kind: 'booked', at: x.created_at }, base));
      if (x.decision === 'accepted' && x.decision_at && new Date(x.decision_at) >= day0) events.push(Object.assign({ id: x.id + ':accepted', kind: 'accepted', at: x.decision_at }, base));
    });
    events.sort((a, c) => new Date(c.at) - new Date(a.at));
    const heat = {};
    db.hs_calls.filter(c => new Date(c.ts) >= new Date(Date.now() - 28 * 864e5)).forEach(c => {
      const t = new Date(c.ts), d = t.getDay() || 7, h = t.getHours(), k = d + ':' + h;
      heat[k] = heat[k] || { d, h, dials: 0, conv: 0 }; heat[k].dials++; if (conv.includes(c.category)) heat[k].conv++;
    });
    return { data: { now: new Date().toISOString(), company: 'Kestrel', pay_per_call: 50, synced_at: new Date(Date.now() - 4 * 60000).toISOString(), people,
      accepted_month: db.bookings.filter(x => x.decision === 'accepted' && x.decision_at && new Date(x.decision_at) >= m0).length, events: events.slice(0, 40), heat: Object.values(heat) }, error: null };
  }
  let session = null; const listeners = [];
  const emit = (ev, s) => listeners.forEach(f => f(ev, s));
  window.supabase = {
    createClient() {
      return {
        from: t => new Q(t),
        rpc: async (name, args) => { log.push('rpc ' + name); await new Promise(r => setTimeout(r, 5));
          if (name === 'wallboard') return fakeBoard(args || {});
          if (name === 'board_link_create') { const t = 'ab12'.repeat(12); window.__BOARD__ = { token: t, created_at: new Date().toISOString(), last_seen_at: null }; return { data: t, error: null }; }
          if (name === 'board_link_revoke') { window.__BOARD__ = null; return { data: null, error: null }; }
          if (name === 'board_link_status') return { data: window.__BOARD__ ? { created_at: window.__BOARD__.created_at, last_seen_at: window.__BOARD__.last_seen_at } : null, error: null };
          if (name === 'kestrel_status') return { data: { initialised: !window.__EMPTY__, company: 'Kestrel' }, error: null }; if (name === 'recompute_call_categories') return { data: db.hs_calls.length, error: null }; return { data: null, error: null }; },
        functions: { invoke: async (name, o) => { log.push('fn ' + name + ' ' + o.body.action); await new Promise(r => setTimeout(r, 10)); const a = o.body.action; if (a === 'invite') { const p = { id: id('u'), email: o.body.email, name: o.body.name, role: o.body.role, team_lead: o.body.team_lead, target_dials: 80, active: true, is_owner: false, hubspot_owner_id: null, invited_at: new Date().toISOString(), colour: '#7aa6ff' }; db.profiles.push(p); return { data: { ok: true, link: 'https://example.supabase.co/auth/v1/verify?token=abc&type=recovery' }, error: null }; } if (a === 'link') return { data: { ok: true, link: 'https://example.supabase.co/auth/v1/verify?token=def&type=recovery' }, error: null }; if (a === 'sync') return { data: { ok: true, calls: 3, more: false }, error: null }; if (a === 'lists') return { data: { ok: true, lists: [{ id: 'L1', name: 'IT support, Surrey', size: 420 }, { id: 'L3', name: 'Office fit-out, London', size: 180 }] }, error: null }; if (a === 'contacts') return { data: { ok: true, contacts: [{ id: 'ct5', first_name: 'Oliver', last_name: 'Clarke', job_title: 'MD', company_name: 'Calder Accountants Ltd', email: 'o@calder.example' }] }, error: null }; if (a === 'outcomes') return { data: { ok: true, labels: { 'g-conversation': 'Connected', 'g-no_answer': 'No answer', 'g-meeting': 'Meeting booked', 'g-dnc': 'Do not call' }, counts: { 'g-conversation': 40, 'g-no_answer': 300 } }, error: null }; if (a === 'build_audience') return { data: { ok: true, counts: { list: 420, queued: 311, excluded: 109 } }, error: null }; if (a === 'export_audience') return { data: { ok: true, rows: [{ email: 'a@b.example', first_name: 'A', unsubscribe_link: 'https://x/unsubscribe.html?e=1&t=2' }] }, error: null }; if (a === 'set_email') { const p = db.profiles.find(x => x.id === o.body.user_id); if (p) p.email = o.body.email; return { data: { ok: true, email: o.body.email }, error: null }; } if (a === 'bootstrap') { return { data: { ok: true }, error: null }; } return { data: { ok: true }, error: null }; } },
        channel: () => ({ on() { return this; }, subscribe() { return this; } }),
        removeChannel() {},
        auth: {
          getSession: async () => ({ data: { session } }),
          onAuthStateChange: f => { listeners.push(f); return { data: { subscription: { unsubscribe() {} } } }; },
          signInWithPassword: async ({ email, password }) => { const p = db.profiles.find(x => x.email === email); if (!p || password !== 'password123!') return { error: { message: 'Invalid login credentials' } }; session = { user: { id: p.id, email } }; window.__ME__ = p.id; setTimeout(() => emit('SIGNED_IN', session), 0); return { data: { session }, error: null }; },
          signOut: async () => { session = null; emit('SIGNED_OUT', null); return { error: null }; },
          updateUser: async () => ({ data: {}, error: null })
        }
      };
    }
  };
})();

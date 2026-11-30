/* ---------- Clients ---------- */
VIEWS.clients = () => {
  if (UI.client && byId('clients', UI.client)) return clientDetail(byId('clients', UI.client));
  UI.client = null;
  const P = settings().pricing || {};
  const list = visibleClients().sort((a, b) => (a.status === 'ended') - (b.status === 'ended') || (a.plan === 'ongoing' ? 0 : 1) - (b.plan === 'ongoing' ? 0 : 1) || a.name.localeCompare(b.name));
  const cards = list.map(c => {
    const a = monthAccepted(c.id), all = clientBookings(c.id), dec = all.filter(b => ['accepted', 'rejected'].includes(b.decision));
    const rate = dec.length ? pct(dec.filter(b => b.decision === 'accepted').length, dec.length) : null;
    const pilot = c.plan === 'pilot', cap = c.pilot_cap || P.pilotCap || 10, pa = pilotAccepted(c);
    return '<button class="card glass ccard" data-act="openClient" data-id="' + esc(c.id) + '"><div class="cc-top"><div><h2>' + esc(c.name) + '</h2><p class="sub">' + esc([c.niche, c.contact].filter(Boolean).join(' · ')) + '</p></div>' + (c.status === 'ended' ? '<span class="pill">Ended</span>' : pilot ? '<span class="pill o">Pilot · day ' + Math.min(pilotDay(c), 99) + '</span>' : '<span class="pill g">Ongoing</span>') + '</div>' +
      (pilot ? '<div class="cc-num"><b>' + pa + '</b><span>/ ' + cap + ' pilot calls</span></div><div class="bar"><i class="o" style="width:' + Math.min(100, pct(pa, cap)) + '%"></i></div>' + pilotSteps(c) : '<div class="cc-num"><b>' + a + '</b><span>/ ' + (c.target || 10) + ' qualified calls this month</span></div><div class="bar"><i class="b" style="width:' + Math.min(100, pct(a, c.target || 10)) + '%"></i></div>') +
      '<div class="cc-foot"><span class="avs">' + setterIdsOf(c.id).map(id => avatar(id, 26)).join('') + '</span><span class="muted">' + (rate != null ? rate + '% accepted' : 'No decisions yet') + '</span></div></button>';
  }).join('');
  return head('Clients', 'The firms Kestrel books calls for. Open one for its profile, script, setters, bookings and invoices.', can('clients.edit') ? '<button class="btn primary" data-act="newClient">' + icon('plus') + 'New client</button>' : '') +
    (cards ? '<div class="grid g3">' + cards + '</div>' : card('No clients yet', '', '<p class="muted">Add your first client when a pilot is signed. Setters can book calls for a client once they’re added to it.</p>' + (can('clients.edit') ? '<button class="btn primary" data-act="newClient">' + icon('plus') + 'New client</button>' : '')));
};
function pilotSteps(c) {
  const day = pilotDay(c), cap = c.pilot_cap || 10, pa = pilotAccepted(c), docs = c.docs || {};
  const st = [['Kickoff', !!docs.kickoff], ['5 calls', pa >= 5], ['Day 14', day >= 14], ['Day 21 review', day >= 21], ['Day 30', day >= 30 || pa >= cap]];
  return '<div class="steps">' + st.map(s => '<div class="' + (s[1] ? 'done' : '') + '">' + esc(s[0]) + '</div>').join('') + '</div>';
}
function clientDetail(c) {
  const all = clientBookings(c.id).sort((a, b) => T(b.created_at) - T(a.created_at)), mk = monthKey(now());
  const a = monthAccepted(c.id), dec = all.filter(b => ['accepted', 'rejected'].includes(b.decision));
  const rate = dec.length ? pct(dec.filter(b => b.decision === 'accepted').length, dec.length) : null;
  const held = all.filter(b => isAccepted(b) && T(b.call_at) < now()), ns = held.filter(b => b.outcome === 'noshow').length;
  const invs = D('invoices').filter(i => i.client_id === c.id).sort((x, y) => T(y.issued_at) - T(x.issued_at));
  const billed = sum(invs.filter(liveInv), i => Number(i.total));
  const pay = settings().pay || {}, P = settings().pricing || {};
  const setterCost = all.filter(isBillable).length * Number(pay.perCall || 50);
  const months = Math.max(1, Math.ceil((now() - T(c.started_at)) / (30 * DAY)));
  const margin = billed - setterCost - months * Number(P.toolsPerClient || 0);
  const edit = can('clients.edit'), pilot = c.plan === 'pilot', docs = c.docs || {};
  const docRow = (k, l) => '<label class="check"><input type="checkbox" data-act="clientDoc" data-id="' + esc(c.id) + '" data-v="' + k + '"' + (docs[k] ? ' checked' : '') + (edit ? '' : ' disabled') + '> ' + esc(l) + '</label>';
  const setters = setterIdsOf(c.id).map(id => byId('profiles', id)).filter(Boolean);
  const cal = httpsOnly(c.calendar);
  return '<button class="btn ghost back" data-act="backClients">← All clients</button>' +
    head(c.name, esc([c.niche, c.contact, c.email].filter(Boolean).join(' · ')) + (cal ? ' · <a href="' + esc(cal) + '" target="_blank" rel="noopener">Booking calendar</a>' : ''), edit ? (pilot && c.status === 'active' ? '<button class="btn primary" data-act="makeOngoing" data-id="' + esc(c.id) + '">' + icon('check') + 'Move to monthly plan</button>' : '') + '<button class="btn" data-act="editClient" data-id="' + esc(c.id) + '">Edit</button>' : '') +
    '<div class="kpis">' + (pilot ? kpiRing('Pilot calls', pilotAccepted(c) + '<small>/ ' + (c.pilot_cap || 10) + '</small>', 'Day ' + pilotDay(c) + ' of 30 · ' + gbp(c.pilot_price) + ' a call', pilotAccepted(c) / (c.pilot_cap || 10), COL.s2) : kpiRing('Qualified this month', a + '<small>/ ' + (c.target || 10) + '</small>', gbp(c.monthly) + ' a month + ' + gbp(c.per_call) + ' a call', a / (c.target || 10), COL.s1)) +
    kpi('Acceptance rate', rate != null ? rate + '%' : '—', dec.length + ' decided by the client') + kpi('No-shows', held.length ? pct(ns, held.length) + '%' : '—', ns + ' of ' + held.length + ' calls') +
    (can('tab.money') ? kpi('Billed to date', gbpk(billed), 'Margin after setters and tools: ' + gbpk(margin) + (billed ? ' (' + pct(margin, billed) + '%)' : '')) : '') + '</div>' +
    (pilot ? card('Pilot tracker', 'Capped at ' + (c.pilot_cap || 10) + ' calls over 30 days', pilotSteps(c) + '<p class="muted mt">Day 21: book the review call. Day 30 or the cap: offer the monthly plan, ' + gbp(c.monthly) + ' a month plus ' + gbp(c.per_call) + ' a call.</p>') + '<div style="height:14px"></div>' : '') +
    '<div class="grid g2">' + card('Who they want', '', '<dl class="kv"><dt>Ideal prospect</dt><dd>' + esc(c.icp || '—') + '</dd><dt>Qualified call</dt><dd>' + esc(c.definition || '—') + '</dd><dt>The offer</dt><dd>' + esc(c.offer || '—') + '</dd><dt>Opening line</dt><dd>' + esc(c.script || '—') + '</dd></dl>') +
    card('Setup', '', '<div class="checks">' + docRow('agreement', 'Agreement signed') + docRow('dpa', 'Data processing agreement signed') + docRow('kickoff', 'Kickoff call done') + '</div><h3 class="mt-l">Setters</h3>' + (setters.length ? '<div class="list">' + setters.map(s => { const n = all.filter(b => b.setter_id === s.id && isBillable(b) && monthKey(acceptedAt(b)) === mk).length; return '<div class="li">' + avatar(s, 30) + '<span class="grow"><span class="t">' + esc(s.name) + '</span><span class="s">' + n + ' accepted this month</span></span></div>'; }).join('') + '</div>' : '<p class="muted">No setters yet. Add them with Edit.</p>')) + '</div>' +
    card('Bookings', all.length + ' in total', all.length ? '<div class="scroll"><table class="tbl stack"><thead><tr><th>Firm</th><th>Setter</th><th>Call</th><th>Status</th></tr></thead><tbody>' + all.slice(0, 30).map(b => '<tr class="click" data-act="openBooking" data-id="' + esc(b.id) + '"><td data-l="Firm"><span class="strong">' + esc(b.firm) + '</span><div class="s muted">' + esc(b.contact) + '</div></td><td data-l="Setter">' + esc(userName(b.setter_id)) + '</td><td data-l="Call">' + esc(fDT(b.call_at)) + '</td><td data-l="Status">' + decPill(b) + '</td></tr>').join('') + '</tbody></table></div>' : empty('No bookings yet.'), '', 'mt') +
    (can('tab.money') ? card('Invoices', '', invs.length ? invoiceTable(invs) : empty('No invoices yet.'), '', 'mt') : '');
}
function clientSheet(id) {
  const c = id ? byId('clients', id) : null; UI.sheet = { kind: 'client', id };
  const P = settings().pricing || {};
  const x = c || { niche: '', target: 10, monthly: P.monthly || 1500, per_call: P.perCall || 150, pilot_price: P.pilot || 200, pilot_cap: P.pilotCap || 10, plan: 'pilot' };
  const current = c ? setterIdsOf(c.id) : [];
  const people = D('profiles').filter(u => u.active && (u.role === 'rep' || u.role === 'lead'));
  const num = (k, v, l) => field(l, '<input class="field" type="number" min="0" step="1" data-k="' + k + '" value="' + esc(v) + '">');
  const body = '<div class="form"><div class="row">' + field('Client name', '<input class="field" data-k="c_name" value="' + esc(x.name || '') + '"' + (c ? '' : ' autofocus') + '>') + field('Niche', '<input class="field" data-k="c_niche" list="niches" value="' + esc(x.niche || '') + '"><datalist id="niches">' + NICHES.map(n => '<option value="' + esc(n) + '">').join('') + '</datalist>') + '</div>' +
    '<div class="row">' + field('Main contact', '<input class="field" data-k="c_contact" value="' + esc(x.contact || '') + '">') + field('Their email', '<input class="field" type="email" data-k="c_email" value="' + esc(x.email || '') + '">') + '</div>' +
    '<div class="row">' + field('Their booking calendar link', '<input class="field" type="url" data-k="c_cal" value="' + esc(x.calendar || '') + '" placeholder="https://">') + field('HubSpot company ID (optional)', '<input class="field" data-k="c_hs" value="' + esc(x.hubspot_company_id || '') + '">') + '</div>' +
    '<div class="row">' + num('c_pp', x.pilot_price, 'Pilot price per call (£)') + num('c_cap', x.pilot_cap, 'Pilot cap (calls)') + '</div>' +
    '<div class="row">' + num('c_monthly', x.monthly, 'Monthly fee (£)') + num('c_per', x.per_call, 'Price per call after the pilot (£)') + '</div>' + num('c_target', x.target, 'Calls a month target') +
    field('Ideal prospect', '<textarea class="field" data-k="c_icp" rows="2">' + esc(x.icp || '') + '</textarea>') + field('What counts as a qualified call', '<textarea class="field" data-k="c_def" rows="2">' + esc(x.definition || '') + '</textarea>') + field('The offer', '<textarea class="field" data-k="c_offer" rows="2">' + esc(x.offer || '') + '</textarea>') + field('Opening line for setters', '<textarea class="field" data-k="c_script" rows="3">' + esc(x.script || '') + '</textarea>') +
    '<div><label class="lb">Setters on this client</label><div class="checks">' + (people.length ? people.map(r => '<label class="check"><input type="checkbox" data-setter="' + esc(r.id) + '"' + (current.includes(r.id) ? ' checked' : '') + '> ' + esc(r.name) + ' <span class="muted">' + esc(ROLES[r.role].short) + '</span></label>').join('') : '<p class="muted">No setters yet. Invite them in Admin.</p>') + '</div></div></div>';
  openSheet(sheet(c ? 'Edit ' + c.name : 'New client', c ? '' : 'Starts on a pilot', body, (c && S.me.role === 'admin' ? '<button class="btn danger ghost" data-act="endClient" data-id="' + esc(c.id) + '">' + (c.status === 'ended' ? 'Reopen' : 'End client') + '</button><span style="flex:1"></span>' : '') + '<button class="btn" data-act="close">Cancel</button><button class="btn primary" data-act="saveClient"' + (c ? ' data-id="' + esc(c.id) + '"' : '') + '>' + icon('check') + 'Save</button>'), { label: 'Client', wide: true });
}
async function saveClient(btn, id) {
  const v = k => (($('[data-k="' + k + '"]') || {}).value || '').trim();
  if (!v('c_name')) { toast('Add the client’s name.'); return; }
  const cal = v('c_cal'); if (cal && !/^https:\/\//.test(cal)) { toast('The calendar link must start with https://'); return; }
  const rec = { name: v('c_name'), niche: v('c_niche') || null, contact: v('c_contact') || null, email: v('c_email') || null, calendar: cal || null, hubspot_company_id: v('c_hs') || null, pilot_price: Number(v('c_pp')) || 0, pilot_cap: Number(v('c_cap')) || 10, monthly: Number(v('c_monthly')) || 0, per_call: Number(v('c_per')) || 0, target: Number(v('c_target')) || 10, icp: v('c_icp') || null, definition: v('c_def') || null, offer: v('c_offer') || null, script: v('c_script') || null };
  const want = $$('[data-setter]').filter(i => i.checked).map(i => i.dataset.setter);
  await act(btn, async () => {
    const c = id ? await updRow('clients', id, rec) : await ins('clients', rec);
    const have = setterIdsOf(c.id);
    const add = want.filter(x => !have.includes(x)), remove = have.filter(x => !want.includes(x));
    if (add.length) await run(sb.from('client_setters').insert(add.map(u => ({ client_id: c.id, user_id: u }))));
    for (const u of remove) await run(sb.from('client_setters').delete().eq('client_id', c.id).eq('user_id', u));
    if (add.length || remove.length) await loadTable('client_setters');
    if (!id && Number((settings().pricing || {}).deposit)) {
      try { await ins('invoices', { client_id: c.id, kind: 'deposit', period: 'Pilot', lines: [{ d: 'Pilot deposit, credited against the pilot invoice', q: 1, u: Number(settings().pricing.deposit) }] }); } catch (e) { /* only people who manage invoices can draft one */ }
    }
    closeSheet(); UI.client = c.id; renderAll(); toast(id ? 'Saved.' : 'Client added' + (can('invoices.edit') ? ' and the pilot deposit invoice drafted.' : '.'));
  });
}

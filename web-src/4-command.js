/* ---------- Command (dashboard) ---------- */
const VIEWS = {};

/* Calls whose outcome counts as a meeting (Trellus's "Meeting booked", say) that the caller hasn't booked for a client yet. */
const toBook = { key: '', rows: null };
function meetingsToBook() {
  const u = S.me; if (!u || S.viewAs || !can('booking.create')) return [];
  const key = u.id + ':' + S.loadedAt + ':' + (syncState().last_ok || '');
  if (toBook.key !== key) {
    toBook.key = key;
    sb.from('calls_feed').select('id, ts, category, contact_name, contact_role, company_name, contact_id, company_size').eq('user_id', u.id).eq('category', 'meeting').gte('ts', iso(now() - 7 * DAY)).order('ts', { ascending: false }).limit(20)
      .then(r => { const was = JSON.stringify(toBook.rows); toBook.rows = r.data || []; if (JSON.stringify(toBook.rows) !== was && !S.gate && $('#sheet').hidden && UI.route === 'command') renderView(); });
  }
  const booked = new Set(D('bookings').map(b => b.hubspot_call_id).filter(Boolean));
  return (toBook.rows || []).filter(c => !booked.has(c.id));
}
function alerts() {
  const u = viewer(), sc = scopeIds(), out = [];
  const tb = meetingsToBook();
  if (tb.length) out.push({ lvl: 'w', ic: 'cal', t: tb.length === 1 ? 'Finish booking ' + (tb[0].company_name || tb[0].contact_name || 'your meeting') : tb.length + ' meetings to finish booking', s: 'Logged as a meeting from your call ' + ago(T(tb[0].ts)) + '. The details are filled in from the call.', go: 'book', id: tb[0].id });
  const inS = id => !sc || sc.has(id);
  const qa = D('bookings').filter(b => b.qa_status === 'pending' && inS(b.setter_id) && (b.setter_id !== u.id || u.role === 'admin'));
  if (can('qa.review') && qa.length) out.push({ lvl: 'w', ic: 'check', t: qa.length + (qa.length === 1 ? ' booking needs' : ' bookings need') + ' a quality check', s: 'Oldest booked ' + ago(Math.min(...qa.map(b => T(b.created_at)))) + '. Check within 2 hours.', go: 'bookings', seg: 'qa' });
  D('bookings').filter(b => b.qa_status === 'fix' && b.setter_id === u.id).forEach(b => out.push({ lvl: 'w', ic: 'alert', t: 'Fix your booking with ' + b.firm, s: b.qa_reason || 'Sent back by the quality check', go: 'bookings', id: b.id }));
  if (can('client.decide')) {
    const due = D('bookings').filter(b => decisionOf(b) === 'waiting' && now() - T(b.qa_at) > (acceptHours() / 2) * HOUR && inS(b.setter_id));
    if (due.length) out.push({ lvl: 'b', ic: 'clock', t: due.length + ' client ' + (due.length === 1 ? 'decision is' : 'decisions are') + ' due soon', s: 'Chase the client. Calls count as accepted after ' + acceptHours() + ' hours.', go: 'bookings', seg: 'waiting' });
  }
  const mine = D('bookings').filter(b => b.setter_id === u.id && T(b.call_at) > now() && T(b.call_at) < now() + 2 * DAY && isAccepted(b));
  if (mine.length && u.role === 'rep') out.push({ lvl: 'b', ic: 'cal', t: mine.length + ' of your booked calls happen in the next 2 days', s: 'Send a reminder the day before to cut no-shows.', go: 'bookings', seg: 'upcoming' });
  if (can('tab.compliance')) {
    const sc2 = screeningStatus(), over = sc2.filter(s => s.state === 'overdue'), soon = sc2.filter(s => s.state === 'due');
    if (over.length) out.push({ lvl: 'r', ic: 'shield', t: over.length + ' calling ' + (over.length === 1 ? 'list needs' : 'lists need') + ' TPS/CTPS rescreening', s: over.map(s => s.list_name).slice(0, 3).join(', '), go: 'compliance' });
    else if (soon.length) out.push({ lvl: 'w', ic: 'shield', t: soon.length + ' ' + (soon.length === 1 ? 'list is' : 'lists are') + ' due a rescreen this week', s: 'Screening lasts 28 days.', go: 'compliance' });
    else if (!sc2.length) out.push({ lvl: 'w', ic: 'shield', t: 'No TPS/CTPS screening recorded yet', s: 'Record when each HubSpot calling list was screened.', go: 'compliance' });
  }
  if (can('tab.money')) {
    const od = overdueInv(); if (od.length) out.push({ lvl: 'r', ic: 'pound', t: od.length + ' overdue ' + (od.length === 1 ? 'invoice' : 'invoices') + ', ' + gbp(sum(od, i => Number(i.total))), s: 'Chase today.', go: 'money' });
    const ready = D('clients').filter(c => c.status === 'active' && proposeInvoice(c));
    if (ready.length) out.push({ lvl: 'b', ic: 'pound', t: ready.length + ' ' + (ready.length === 1 ? 'client is' : 'clients are') + ' ready to invoice', s: ready.map(c => c.name).join(', '), go: 'money' });
    const vat = Object.assign({ threshold: 90000, warn: 75000 }, settings().vat), r12 = rolling12();
    if (r12 >= vat.warn) out.push({ lvl: 'w', ic: 'alert', t: 'VAT threshold: ' + gbp(r12) + ' of ' + gbp(vat.threshold), s: 'Register within 30 days of passing it.', go: 'money' });
  }
  if (can('tab.clients')) D('clients').filter(c => c.plan === 'pilot' && c.status === 'active').forEach(c => { const d = pilotDay(c); if (d >= 30) out.push({ lvl: 'r', ic: 'case', t: c.name + ': pilot day ' + d, s: 'Decision call due. Offer the monthly plan.', go: 'clients', id: c.id }); else if (d >= 21) out.push({ lvl: 'w', ic: 'case', t: c.name + ': day ' + d + ' of the pilot', s: 'Book the review call before day 30.', go: 'clients', id: c.id }); });
  if (can('payouts.pay')) { const due = sum(D('profiles').filter(x => x.role === 'rep'), r => sum(payItems(r.id).filter(i => i.state === 'payable'), i => i.amount)); if (due) out.push({ lvl: 'b', ic: 'coin', t: gbp(due) + ' ready to pay setters', s: 'Clients have paid for these calls.', go: 'earnings' }); }
  if (u.role === 'lead') { const y = workdays(2)[0]; const low = scopedPeople().filter(x => x.role === 'rep').filter(x => totals(statsFor(new Set([x.id]), y, y)).dials < (x.target_dials || TGT().dials) * .7); if (low.length) out.push({ lvl: 'w', ic: 'users', t: low.map(x => firstName(x.name)).join(', ') + ' under 70% of target yesterday', s: 'Worth a quick check-in.', go: 'team' }); }
  if (can('integrations.manage')) { const unmapped = D('profiles').filter(p => p.active && (p.role === 'rep' || p.role === 'lead') && !p.hubspot_owner_id); if (unmapped.length && D('hs_owners').length) out.push({ lvl: 'w', ic: 'users', t: unmapped.length === 1 ? unmapped[0].name + ' isn’t linked to a HubSpot user' : unmapped.length + ' setters aren’t linked to a HubSpot user', s: 'Their calls won’t count until they are.', go: 'admin', seg: 'integrations' }); }
  return out;
}
function alertList(list) {
  if (!list.length) return empty('Nothing needs you right now.');
  const col = { r: ['rgba(255,107,107,.14)', '#ff9a9a'], w: ['rgba(255,179,71,.14)', '#ffcf8a'], b: ['rgba(76,125,255,.16)', '#9db8ff'] };
  return '<div class="list">' + list.map(a => '<button class="li li-btn" data-act="goAlert" data-go="' + a.go + '"' + (a.seg ? ' data-seg="' + a.seg + '"' : '') + (a.id ? ' data-id="' + esc(a.id) + '"' : '') + '><span class="alert-ic" style="background:' + col[a.lvl][0] + ';color:' + col[a.lvl][1] + '">' + icon(a.ic) + '</span><span class="grow"><span class="t">' + esc(a.t) + '</span><span class="s">' + esc(a.s) + '</span></span>' + icon('arrow', 'chev') + '</button>').join('') + '</div>';
}
function bookingsBy(ids, from) { return D('bookings').filter(b => (!ids || ids.has(b.setter_id)) && T(b.created_at) >= from); }
function leaderboard(ids, from) {
  const people = D('profiles').filter(x => x.role === 'rep' && x.active && (!ids || ids.has(x.id)));
  const rows = people.map(p => { const t = totals(statsFor(new Set([p.id]), from, now())); return { p, booked: bookingsBy(new Set([p.id]), from).length, dials: t.dials, conv: t.conversations }; }).sort((a, b) => b.booked - a.booked || b.dials - a.dials);
  if (!rows.length) return empty('No setters yet.');
  return '<table class="tbl"><thead><tr><th>#</th><th>Setter</th><th class="r">Dials</th><th class="r">Talks</th><th class="r">Booked</th></tr></thead><tbody>' + rows.map((r, i) => '<tr><td class="muted">' + (i + 1) + '</td><td><span style="display:flex;gap:8px;align-items:center">' + avatar(r.p, 26) + esc(r.p.name) + '</span></td><td class="r">' + r.dials + '</td><td class="r">' + r.conv + '</td><td class="r strong">' + r.booked + '</td></tr>').join('') + '</tbody></table>';
}
function activityCharts(ids, title) {
  const days = workdays(14), people = D('profiles').filter(u => u.active && (u.role === 'rep' || u.role === 'lead') && (!ids || ids.has(u.id)));
  const tgt = sum(people.filter(p => p.role === 'rep'), u => u.target_dials || TGT().dials);
  const per = days.map(t => totals(statsFor(ids, t, t)));
  const bk = days.map(t => D('bookings').filter(b => (!ids || ids.has(b.setter_id)) && dayKey(b.created_at) === dayKey(t)).length);
  const labels = days.map(t => new Date(t).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric' }).replace(',', ''));
  const noData = !D('stats').length;
  return '<div class="grid g2 mt">' +
    card(title || 'Dials, last 14 working days', noData ? 'Appears once HubSpot calls are syncing' : 'From calls logged in HubSpot. Today is still in progress', chart({ labels, bars: [{ name: 'Dials', colour: COL.s1, values: per.map(p => p.dials), faded: per.map((p, i) => i === per.length - 1) }], target: tgt || null, targetLabel: 'Target ' + tgt, label: 'Dials per working day' })) +
    card('Interest and bookings', 'Said “tell me more” or booked, and calls booked for clients', chart({ labels, lines: [{ name: 'Interested', colour: COL.s4, values: per.map(p => p.interested) }, { name: 'Booked', colour: COL.s2, values: bk }], extra: per.map(p => 'Conversations: ' + p.conversations), label: 'Interest and bookings per day' }), legend([['Interested', COL.s4], ['Booked', COL.s2]])) + '</div>';
}
function upcomingFor(ids) {
  const list = D('bookings').filter(b => (!ids || ids.has(b.setter_id)) && T(b.call_at) > now() - 2 * HOUR && !['qareject', 'rejected'].includes(decisionOf(b))).sort((a, b) => T(a.call_at) - T(b.call_at)).slice(0, 6);
  if (!list.length) return empty('No calls booked yet.');
  return '<div class="list">' + list.map(b => '<button class="li li-btn" data-act="openBooking" data-id="' + esc(b.id) + '"><span class="date-chip"><b>' + new Date(T(b.call_at)).getDate() + '</b>' + MONTHS[new Date(T(b.call_at)).getMonth()] + '</span><span class="grow"><span class="t">' + esc(b.firm) + '</span><span class="s">' + esc(fTime(b.call_at)) + ' · for ' + esc(clientName(b.client_id)) + '</span></span>' + decPill(b) + '</button>').join('') + '</div>';
}
function syncChip() {
  const st = syncState();
  if (!st.last_run) return '';
  return '<span class="pill ' + (st.error ? 'r' : '') + '" title="HubSpot sync">' + icon('sync') + (st.error ? 'Sync problem' : 'HubSpot synced ' + esc(ago(st.last_ok || st.last_run))) + '</span>' + (can('sync.run') ? '<button class="btn sm ghost" data-act="syncNow">Sync now</button>' : '');
}
function boardBtn() { return '<button class="btn" data-act="openBoard" data-tour="board">' + icon('tv') + 'Wallboard</button>'; }
function startCallingBtn() { const u = hubspotUrl(); return '<a class="btn primary" data-tour="call" href="' + esc(u || 'https://app.hubspot.com/') + '" target="_blank" rel="noopener">' + icon('phone') + 'Call in HubSpot</a>'; }

VIEWS.command = () => {
  const u = viewer(), today = sod(now()), wk = weekStart(), mk = monthKey(now()), G = TGT();
  const date = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
  const hello = greeting() + ', ' + firstName(u.name);
  const last7 = sod(now()) - 6 * DAY;
  if (u.role === 'rep') {
    const my = totals(statsFor(new Set([u.id]), today, today)), tgt = u.target_dials || G.dials;
    const wkB = bookingsBy(new Set([u.id]), wk).length;
    const items = payItems(u.id), earned = sum(items.filter(i => monthKey(i.at) === mk), i => i.amount), ready = sum(items.filter(i => i.state === 'payable'), i => i.amount);
    const team = u.team_lead ? new Set([u.team_lead].concat(teamOf(u.team_lead))) : new Set([u.id]);
    return head(hello, esc(date) + '. ' + (u.hubspot_owner_id ? (my.dials ? 'You’re at ' + my.dials + ' of ' + tgt + ' dials.' : 'Open HubSpot and start dialling with Trellus.') : 'Your account isn’t linked to HubSpot yet, so your calls won’t show. Ask your admin.'), startCallingBtn() + (can('booking.create') ? '<button class="btn" data-act="newBooking">' + icon('plus') + 'Book a call</button>' : '')) +
      '<div class="kpis">' + kpiRing('Dials today', my.dials + '<small>/ ' + tgt + '</small>', 'About ' + Math.ceil(tgt / 7) + ' an hour keeps you on pace', my.dials / tgt, COL.s1) +
      kpiRing('Conversations today', my.conversations + '<small>/ ' + G.conversations + '</small>', my.dials ? pct(my.conversations, my.dials) + '% of dials' : 'Target ' + G.conversations, my.conversations / G.conversations, COL.s4) +
      kpiRing('Booked this week', wkB + '<small>/ ' + G.bookingsWeek + '</small>', 'Every accepted call pays ' + gbp((settings().pay || {}).perCall || 50), wkB / G.bookingsWeek, COL.s2) +
      kpi('Earned this month', gbp(earned), gbp(ready) + ' ready to be paid') + '</div>' +
      '<div class="grid g21">' + card('Your booked calls', 'Coming up', upcomingFor(new Set([u.id])), can('booking.create') ? '<button class="btn sm" data-act="newBooking">Book a call</button>' : '') + card('Needs you', '', alertList(alerts()), '', 'tour-alerts') + '</div>' +
      '<div class="grid g2 mt">' + card('Your recent conversations', 'From HubSpot. Book one if they said yes.', '<div data-recent="mine">' + recentConversations(u.id) + '</div>', '', 'tour-recent') + card('Your team', 'Last 7 days', leaderboard(team, last7)) + '</div>' +
      activityCharts(new Set([u.id]), 'Your dials, last 14 working days');
  }
  if (u.role === 'lead') {
    const ids = scopeIds(), td = totals(statsFor(ids, today, today));
    const members = scopedPeople().filter(x => x.role === 'rep'), tgt = sum(members, m => m.target_dials || G.dials) || G.dials;
    const qa = D('bookings').filter(b => b.qa_status === 'pending' && ids.has(b.setter_id) && b.setter_id !== u.id);
    const wkB = bookingsBy(ids, wk).length, wkT = G.bookingsWeek * Math.max(1, members.length);
    return head(hello, esc(date) + '. Your team: ' + (members.map(m => esc(firstName(m.name))).join(', ') || 'nobody yet') + '.', '<a class="btn primary" href="#bookings" data-act="goAlert" data-go="bookings" data-seg="qa">' + icon('check') + 'Quality-check bookings</a>' + boardBtn() + syncChip()) +
      '<div class="kpis">' + kpiRing('Team dials today', td.dials + '<small>/ ' + tgt + '</small>', members.length + ' setters', td.dials / tgt, COL.s1) +
      kpi('Team conversations today', String(td.conversations), td.dials ? pct(td.conversations, td.dials) + '% of dials' : '—') +
      kpi('Waiting for your check', String(qa.length), qa.length ? 'Oldest booked ' + ago(Math.min(...qa.map(b => T(b.created_at)))) : 'All checked') +
      kpiRing('Team booked this week', wkB + '<small>/ ' + wkT + '</small>', 'Target ' + G.bookingsWeek + ' each', wkB / wkT, COL.s2) + '</div>' +
      '<div class="grid g21">' + card('Team today', 'Dials against each person’s target', members.length ? hbars(members.map(m => { const d = totals(statsFor(new Set([m.id]), today, today)), t = m.target_dials || G.dials; return { l: m.name, v: d.dials, max: t, vl: d.dials + ' / ' + t, c: d.dials >= t ? 'o' : 'b', tip: m.name + ': ' + d.dials + ' dials, ' + d.conversations + ' conversations' }; })) : empty('No setters in your team yet.')) + card('Needs you', '', alertList(alerts()), '', 'tour-alerts') + '</div>' +
      '<div class="grid g2 mt">' + card('Upcoming booked calls', 'Your team', upcomingFor(ids)) + card('Leaderboard', 'Last 7 days', leaderboard(ids, last7)) + '</div>' +
      activityCharts(ids, 'Team dials, last 14 working days');
  }
  const sales = monthSales(mk), plan = planFor(now());
  const accM = D('bookings').filter(b => isBillable(b) && monthKey(acceptedAt(b)) === mk).length;
  const decided = D('bookings').filter(b => ['accepted', 'rejected'].includes(b.decision) && monthKey(b.decision_at || 0) === mk);
  const accRate = decided.length ? pct(decided.filter(b => b.decision === 'accepted').length, decided.length) : null;
  const pm = planMonths(), cur = som(now());
  const shown = pm.filter(p => p.t <= addMonths(cur, 3));
  const labels = shown.map(p => monthLabel(p.t, p.t === pm[0].t || new Date(p.t).getMonth() === 0));
  const actual = shown.map(p => p.t <= cur ? monthSales(monthKey(p.t)) : null);
  const clients = D('clients').filter(c => c.status === 'active');
  const td = totals(statsFor(null, today, today));
  return head(hello, esc(date) + '. ' + (plan != null ? 'This month’s plan is ' + gbp(plan) + ' in sales; you’re at ' + gbp(sales) + '.' : 'Here’s the business today.'), syncChip() + boardBtn() + startCallingBtn()) +
    '<div class="kpis">' + (plan ? kpiRing('Sales this month', gbpk(sales), 'Plan ' + gbp(plan), sales / plan, COL.s2) : kpi('Sales this month', gbpk(sales), 'Invoiced plus accepted calls')) +
    kpi('Recurring monthly fees', gbpk(mrr()), D('clients').filter(c => c.plan === 'ongoing' && c.status === 'active').length + ' ongoing, ' + D('clients').filter(c => c.plan === 'pilot' && c.status === 'active').length + ' on pilot') +
    kpi('Qualified calls this month', String(accM), accRate != null ? accRate + '% accepted by clients' : 'None decided yet') +
    kpi('Owed to you', gbpk(owed()), overdueInv().length ? '<span class="down">' + overdueInv().length + ' overdue</span>' : 'Nothing overdue') +
    kpi('Dials today', String(td.dials), td.conversations + ' conversations so far') + '</div>' +
    '<div class="grid g21">' + card('Sales against the plan', 'Monthly sales: invoices plus accepted calls not yet invoiced', chart({ labels, bars: [{ name: 'Sales', colour: COL.s2, values: actual }], lines: [{ name: 'Plan', colour: COL.ink, values: shown.map(p => p.plan), dash: true }], fmt: gbpk, tall: true, label: 'Monthly sales against plan' }), legend([['Sales', COL.s2], ['Plan', COL.ink, 1]])) +
    card('Needs attention', '', alertList(alerts()), '', 'tour-alerts') + '</div>' +
    '<div class="grid g3 mt">' + card('Client delivery', 'Qualified calls this month against target', clients.length ? hbars(clients.map(c => { const a = monthAccepted(c.id); return { l: c.name.split(' ')[0], v: a, max: Math.max(c.target || 10, a), vl: a + ' / ' + (c.target || 10), c: a >= (c.target || 10) ? 'o' : '', tip: c.name + ': ' + a + ' of ' + (c.target || 10) + ' this month' }; })) : empty('No clients yet.'), '<a class="btn sm" href="#clients">Clients</a>') +
    card('Bookings pipeline', 'Calls booked for clients, by status', hbars([['qa', 'Needs QA'], ['waiting', 'With client'], ['accepted', 'Accepted'], ['rejected', 'Rejected']].map(([k, l]) => ({ l, v: D('bookings').filter(b => k === 'accepted' ? isAccepted(b) : k === 'rejected' ? ['rejected', 'qareject'].includes(decisionOf(b)) : k === 'qa' ? ['qa', 'fix'].includes(decisionOf(b)) : decisionOf(b) === k).length, c: k === 'accepted' ? 'o' : 'b' }))), '<a class="btn sm" href="#bookings">Bookings</a>') +
    card('Leaderboard', 'Last 7 days', leaderboard(null, last7)) + '</div>' +
    activityCharts(null, 'Everyone’s dials, last 14 working days');
};

/* Recent conversations for booking: read from the synced call feed. */
const recentCache = { key: '', rows: [] };
function recentConversations(uid) {
  const key = uid + ':' + S.loadedAt + ':' + (syncState().last_ok || '');
  if (recentCache.key !== key) {
    recentCache.key = key; recentCache.rows = null;
    sb.from('calls_feed').select('id, ts, category, contact_name, contact_role, company_name, contact_id, company_size').eq('user_id', uid).in('category', ['conversation', 'interested', 'meeting']).gte('ts', iso(now() - 14 * DAY)).order('ts', { ascending: false }).limit(8)
      .then(r => { recentCache.rows = r.data || []; const el = $('[data-recent="mine"]'); if (el) el.innerHTML = recentConversations(uid); });
  }
  if (recentCache.rows === null) return '<p class="muted">Loading…</p>';
  if (!recentCache.rows.length) return empty('No conversations in the last 14 days.');
  const bookedCalls = new Set(D('bookings').map(b => b.hubspot_call_id).filter(Boolean));
  return '<div class="list">' + recentCache.rows.map(c => '<div class="li"><span class="grow"><span class="t">' + esc(c.company_name || c.contact_name || 'Unknown') + '</span><span class="s">' + esc([c.contact_name, c.contact_role].filter(Boolean).join(', ')) + ' · ' + esc(fDT(c.ts)) + '</span></span>' + catPill(c.category) + (bookedCalls.has(c.id) ? '<span class="pill g">Booked</span>' : can('booking.create') ? '<button class="btn sm' + (c.category === 'meeting' ? ' primary' : '') + '" data-act="bookFromCall" data-id="' + esc(c.id) + '">' + (c.category === 'meeting' ? 'Finish booking' : 'Book') + '</button>' : '') + '</div>').join('') + '</div>';
}

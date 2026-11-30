/* ---------- Team ---------- */
function personStats(p) {
  const mk = monthKey(now()), d7 = sod(now()) - 6 * DAY, today = sod(now());
  const td = totals(statsFor(new Set([p.id]), today, today)), w = totals(statsFor(new Set([p.id]), d7, now()));
  const bk = D('bookings').filter(b => b.setter_id === p.id);
  const qaDone = bk.filter(b => b.qa_status !== 'pending' && b.qa_at && monthKey(b.qa_at) === mk);
  return { today: td.dials, wkDials: w.dials, wkConv: w.conversations, rate: w.dials ? pct(w.conversations, w.dials) : null, wkBooked: bk.filter(b => T(b.created_at) >= d7).length, accM: bk.filter(b => isBillable(b) && monthKey(acceptedAt(b)) === mk).length, qa: qaDone.length ? pct(qaDone.filter(b => b.qa_status === 'pass').length, qaDone.length) : null, earned: sum(payItems(p.id).filter(i => monthKey(i.at) === mk), i => i.amount) };
}
VIEWS.team = () => {
  const ids = scopeIds(), G = TGT();
  const people = scopedPeople().filter(u => u.role === 'rep' || u.role === 'lead');
  const reps = people.filter(u => u.role === 'rep');
  const tgt = sum(reps, r => r.target_dials || G.dials) || 1;
  const td = totals(statsFor(ids, sod(now()), now())), wk = totals(statsFor(ids, sod(now()) - 6 * DAY, now()));
  const mk = monthKey(now());
  const qa = D('bookings').filter(b => (!ids || ids.has(b.setter_id)) && b.qa_at && b.qa_status !== 'pending' && monthKey(b.qa_at) === mk);
  const leads = people.filter(u => u.role === 'lead');
  const groups = leads.map(l => ({ title: l.name + '’s team', lead: l, members: reps.filter(r => r.team_lead === l.id) }));
  const loose = reps.filter(r => !r.team_lead || !leads.some(l => l.id === r.team_lead));
  if (loose.length) groups.push({ title: leads.length ? 'No team leader' : 'Setters', members: loose });
  const showPay = can('tab.money') || can('scope.team');
  const tbl = g => '<div class="scroll"><table class="tbl stack"><thead><tr><th>Setter</th><th>Today</th><th class="r">Dials, 7 days</th><th class="r">Talk rate</th><th class="r">Booked, 7 days</th><th class="r">Accepted this month</th><th class="r">QA pass</th>' + (showPay ? '<th class="r">Earned</th>' : '') + '</tr></thead><tbody>' + g.members.map(p => { const s = personStats(p), t = p.target_dials || G.dials; return '<tr class="click" data-act="openPerson" data-id="' + esc(p.id) + '"><td data-l="Setter"><span style="display:inline-flex;gap:10px;align-items:center">' + avatar(p, 30) + '<span><span class="strong">' + esc(p.name) + '</span><div class="s muted">' + esc(p.hubspot_owner_id ? (p.title || ROLES[p.role].label) : 'Not linked to HubSpot') + '</div></span></span></td><td data-l="Today"><div class="mini-bar"><div class="bar"><i class="' + (s.today >= t ? 'o' : 'b') + '" style="width:' + Math.min(100, pct(s.today, t)) + '%"></i></div><span class="num">' + s.today + ' / ' + t + '</span></div></td><td class="r" data-l="Dials, 7 days">' + s.wkDials + '</td><td class="r" data-l="Talk rate">' + (s.rate != null ? s.rate + '%' : '—') + '</td><td class="r" data-l="Booked, 7 days">' + s.wkBooked + '</td><td class="r" data-l="Accepted this month">' + s.accM + '</td><td class="r" data-l="QA pass">' + (s.qa != null ? s.qa + '%' : '—') + '</td>' + (showPay ? '<td class="r" data-l="Earned">' + gbp(s.earned) + '</td>' : '') + '</tr>'; }).join('') + '</tbody></table></div>';
  return head('Team', 'Each setter today, over the last 7 days and this month. Dials and conversations come from HubSpot. Open someone for their trend, call reviews and coaching notes.', can('users.manage') ? '<a class="btn" href="#admin">' + icon('users') + 'Manage accounts</a>' : '') +
    '<div class="kpis">' + kpiRing('Dials today', td.dials + '<small>/ ' + tgt + '</small>', reps.length + ' setters', td.dials / tgt, COL.s1) + kpi('Talk rate, last 7 days', wk.dials ? pct(wk.conversations, wk.dials) + '%' : '—', wk.conversations + ' conversations from ' + wk.dials + ' dials') + kpi('Booked, last 7 days', String(bookingsBy(ids, sod(now()) - 6 * DAY).length), 'Target ' + G.bookingsWeek * Math.max(1, reps.length) + ' a week') + kpi('QA pass rate this month', qa.length ? pct(qa.filter(b => b.qa_status === 'pass').length, qa.length) + '%' : '—', qa.length + ' bookings checked') + '</div>' +
    (groups.length ? groups.map(g => card(g.title, g.members.length + ' setters', g.members.length ? tbl(g) : empty('No setters in this team yet.'), g.lead ? avatar(g.lead, 32) : '', 'mt')).join('') : card('No setters yet', '', '<p class="muted">Invite setters in Admin, then link each one to their HubSpot user.</p>')) +
    activityCharts(ids, 'Team dials, last 14 working days');
};
async function personSheet(id) {
  const p = byId('profiles', id); if (!p) return;
  UI.sheet = { kind: 'person', id };
  const s = personStats(p), days = workdays(14), G = TGT();
  const per = days.map(t => totals(statsFor(new Set([p.id]), t, t)).dials);
  const notes = D('coaching').filter(n => n.user_id === id).sort((a, b) => T(b.created_at) - T(a.created_at));
  const reviews = D('call_reviews').filter(r => r.user_id === id).sort((a, b) => T(b.created_at) - T(a.created_at)).slice(0, 8);
  const canNote = can('calls.review') && S.me.id !== id && inScope(id);
  const avg = k => { const v = reviews.map(r => Number(r.scores && r.scores[k])).filter(n => n > 0); return v.length ? (sum(v) / v.length).toFixed(1) : '—'; };
  let body = '<div class="kpis tight">' + kpi('Today', String(s.today), 'of ' + (p.target_dials || G.dials) + ' dials') + kpi('Talk rate', s.rate != null ? s.rate + '%' : '—', 'Last 7 days') + kpi('Booked', String(s.wkBooked), 'Last 7 days') + kpi('QA pass', s.qa != null ? s.qa + '%' : '—', 'This month') + '</div>' +
    '<h3>Dials, last 14 working days</h3>' + chart({ labels: days.map(t => new Date(t).toLocaleDateString('en-GB', { weekday: 'narrow', day: 'numeric' })), bars: [{ name: 'Dials', colour: COL.s1, values: per }], target: p.target_dials || G.dials, targetLabel: 'Target', short: true, label: 'Dials per day' }) +
    '<h3 class="mt-l">Call reviews</h3>' + (reviews.length ? '<div class="chips">' + REVIEW_POINTS.map(r => '<span class="pill">' + esc(r[1]) + ' ' + avg(r[0]) + '</span>').join('') + '</div><div class="list mt">' + reviews.map(r => '<button class="li li-btn" data-act="openCall" data-id="' + esc(r.call_id) + '"><span class="grow"><span class="t">' + esc(fDT(r.created_at)) + ' · ' + esc(userName(r.reviewer_id)) + '</span><span class="s">' + esc(r.comment || 'No comment') + '</span></span>' + icon('arrow', 'chev') + '</button>').join('') + '</div>' : '<p class="muted">No calls reviewed yet. Review calls from the Calls tab.</p>') +
    '<h3 class="mt-l">Coaching notes</h3>' + (canNote ? '<div class="form">' + field('Add a note', '<textarea class="field" data-k="coach" rows="2" placeholder="What you agreed, what to practise"></textarea>') + '<div><button class="btn sm primary" data-act="addCoach" data-id="' + esc(id) + '">Save note</button></div></div>' : '') +
    (notes.length ? '<div class="timeline mt">' + notes.map(n => '<div class="tl"><i></i><div><span class="s">' + esc(fDT(n.created_at)) + ' · ' + esc(userName(n.by_id)) + '</span><div>' + esc(n.text) + '</div></div></div>').join('') + '</div>' : '<p class="muted">No notes yet.</p>');
  openSheet(sheet(p.name, esc(p.title || ROLES[p.role].label) + (p.team_lead ? ' · ' + esc(userName(p.team_lead)) + '’s team' : ''), body, '<button class="btn" data-act="close">Close</button>'), { label: 'Person', wide: true });
}

/* ---------- Earnings ---------- */
const PAY_PILL = { earned: ['Waiting for client to pay', 'b'], payable: ['Ready to pay', 'o'], paid: ['Paid', 'g'] };
function payPill(s) { return '<span class="pill ' + PAY_PILL[s][1] + '">' + PAY_PILL[s][0] + '</span>'; }
VIEWS.earnings = () => {
  const u = viewer(), P = Object.assign({ perCall: 50, bonus: 100 }, settings().pay), mk = monthKey(now());
  const how = card('How setter pay works', '', '<ul class="plain"><li>' + gbp(P.perCall) + ' for every call a client accepts.</li><li>It becomes payable once the client has paid that invoice.</li><li>' + gbp(P.bonus) + ' bonus when a pilot you worked on moves to the monthly plan.</li><li>No-shows and rejected calls aren’t paid.</li></ul>');
  if (u.role === 'rep') {
    const items = payItems(u.id), pays = D('payouts').filter(p => p.setter_id === u.id).sort((a, b) => T(b.paid_at) - T(a.paid_at));
    return head('Earnings', 'What you’ve earned, what’s waiting and what’s been paid.') +
      '<div class="kpis">' + kpi('Earned this month', gbp(sum(items.filter(i => monthKey(i.at) === mk), i => i.amount)), items.filter(i => i.kind === 'call' && monthKey(i.at) === mk).length + ' accepted calls') + kpi('Waiting for client payment', gbp(sum(items.filter(i => i.state === 'earned'), i => i.amount)), 'Paid once the client pays') + kpi('Ready to be paid', gbp(sum(items.filter(i => i.state === 'payable'), i => i.amount)), 'In the next pay run') + kpi('Paid to date', gbp(sum(pays, p => Number(p.amount))), pays.length + ' payments') + '</div>' +
      '<div class="grid g21">' + card('Your accepted calls and bonuses', '', items.length ? '<div class="scroll"><table class="tbl stack"><thead><tr><th>Date</th><th>What</th><th>Status</th><th class="r">Amount</th></tr></thead><tbody>' + items.map(i => '<tr><td data-l="Date">' + esc(fDate(i.at)) + '</td><td data-l="What">' + esc(i.label) + '</td><td data-l="Status">' + payPill(i.state) + '</td><td class="r" data-l="Amount">' + gbp(i.amount) + '</td></tr>').join('') + '</tbody></table></div>' : empty('No accepted calls yet. Your first one shows here.')) + '<div>' + how + card('Payments', '', pays.length ? '<div class="list">' + pays.map(p => '<div class="li"><span class="grow"><span class="t">' + gbp(p.amount) + '</span><span class="s">' + esc(p.period || '') + ' · ' + esc(fDate(p.paid_at)) + '</span></span><span class="pill g">Paid</span></div>').join('') + '</div>' : empty('No payments yet.'), '', 'mt') + '</div></div>';
  }
  const setters = scopedPeople().filter(x => x.role === 'rep' || D('bookings').some(b => b.setter_id === x.id));
  const rows = setters.map(s => { const it = payItems(s.id); return { s, acc: it.filter(i => i.kind === 'call' && monthKey(i.at) === mk).length, earnedM: sum(it.filter(i => monthKey(i.at) === mk), i => i.amount), wait: sum(it.filter(i => i.state === 'earned'), i => i.amount), ready: sum(it.filter(i => i.state === 'payable'), i => i.amount), paid: sum(D('payouts').filter(p => p.setter_id === s.id), p => Number(p.amount)) }; });
  const canPay = can('payouts.pay');
  return head('Earnings', 'Setter pay across ' + (scopeIds() ? 'your team' : 'the business') + '.', canPay && rows.some(r => r.ready) ? '<button class="btn primary" data-act="payAll">' + icon('coin') + 'Record a pay run</button>' : '') +
    '<div class="kpis">' + kpi('Earned this month', gbp(sum(rows, r => r.earnedM)), sum(rows, r => r.acc) + ' accepted calls') + kpi('Waiting for client payment', gbp(sum(rows, r => r.wait)), 'Not payable yet') + kpi('Ready to pay', gbp(sum(rows, r => r.ready)), 'Clients have paid') + kpi('Paid to date', gbp(sum(rows, r => r.paid)), D('payouts').length + ' payments') + '</div>' +
    '<div class="grid g21">' + card('Setters', '', rows.length ? '<div class="scroll"><table class="tbl stack"><thead><tr><th>Setter</th><th class="r">Accepted this month</th><th class="r">Earned this month</th><th class="r">Waiting</th><th class="r">Ready to pay</th><th class="r">Paid to date</th>' + (canPay ? '<th></th>' : '') + '</tr></thead><tbody>' + rows.map(r => '<tr class="click" data-act="openPay" data-id="' + esc(r.s.id) + '"><td data-l="Setter"><span style="display:inline-flex;gap:10px;align-items:center">' + avatar(r.s, 28) + esc(r.s.name) + '</span></td><td class="r" data-l="Accepted">' + r.acc + '</td><td class="r" data-l="Earned">' + gbp(r.earnedM) + '</td><td class="r" data-l="Waiting">' + gbp(r.wait) + '</td><td class="r strong" data-l="Ready to pay">' + gbp(r.ready) + '</td><td class="r" data-l="Paid">' + gbp(r.paid) + '</td>' + (canPay ? '<td class="r">' + (r.ready ? '<button class="btn sm" data-act="paySetter" data-id="' + esc(r.s.id) + '">Pay ' + gbp(r.ready) + '</button>' : '') + '</td>' : '') + '</tr>').join('') + '</tbody></table></div>' : empty('No setters yet.')) + how + '</div>';
};
function paySheet(id) {
  const s = byId('profiles', id); if (!s) return;
  const items = payItems(id);
  openSheet(sheet(s.name, 'Pay items', items.length ? '<div class="scroll"><table class="tbl"><thead><tr><th>Date</th><th>What</th><th>Status</th><th class="r">Amount</th></tr></thead><tbody>' + items.map(i => '<tr><td>' + esc(fDate(i.at)) + '</td><td>' + esc(i.label) + '</td><td>' + payPill(i.state) + '</td><td class="r">' + gbp(i.amount) + '</td></tr>').join('') + '</tbody></table></div>' : empty('Nothing yet.'), '<button class="btn" data-act="close">Close</button>'), { label: 'Pay', wide: true });
}
function payConfirm(ids) {
  const list = ids.map(id => { const it = payItems(id).filter(i => i.state === 'payable'); return { s: byId('profiles', id), it, amt: sum(it, i => i.amount) }; }).filter(x => x.s && x.amt);
  if (!list.length) { toast('Nothing ready to pay.'); return; }
  UI.payIds = list.map(x => x.s.id);
  const body = '<p>Pay these amounts by bank transfer first. This records the payments so nothing is paid twice.</p><div class="list mt">' + list.map(x => '<div class="li">' + avatar(x.s, 30) + '<span class="grow"><span class="t">' + esc(x.s.name) + '</span><span class="s">' + x.it.filter(i => i.kind === 'call').length + ' calls' + (x.it.some(i => i.kind === 'bonus') ? ' and a bonus' : '') + '</span></span><b class="num">' + gbp(x.amt) + '</b></div>').join('') + '</div><p class="mt"><b>Total ' + gbp(sum(list, x => x.amt)) + '</b></p>';
  openSheet(sheet('Record a pay run', fDateY(now()), body, '<button class="btn" data-act="close">Cancel</button><button class="btn primary" data-act="confirmPay">' + icon('check') + 'Record as paid</button>'), { label: 'Pay run' });
}
async function confirmPay(btn) {
  await act(btn, async () => {
    for (const id of UI.payIds || []) {
      const it = payItems(id).filter(i => i.state === 'payable'); if (!it.length) continue;
      await ins('payouts', { setter_id: id, period: monthLong(now()), booking_ids: it.filter(i => i.kind === 'call').map(i => i.id), bonus_client_ids: it.filter(i => i.kind === 'bonus').map(i => i.id), amount: sum(it, i => i.amount) });
    }
    UI.payIds = []; closeSheet(); renderAll(); toast('Pay run recorded.');
  });
}

/* ---------- Money ---------- */
const INV_PILL = { draft: ['Draft', ''], sent: ['Sent', 'b'], paid: ['Paid', 'g'], overdue: ['Overdue', 'r'], void: ['Void', ''] };
function invStatus(i) { return i.status === 'sent' && T(i.due_at) < now() ? 'overdue' : i.status; }
function invoiceTable(invs) {
  return '<div class="scroll"><table class="tbl stack"><thead><tr><th>Invoice</th><th>Client</th><th>For</th><th>Issued</th><th>Due</th><th class="r">Total</th><th>Status</th></tr></thead><tbody>' + invs.map(i => { const st = invStatus(i); return '<tr class="click" data-act="openInvoice" data-id="' + esc(i.id) + '"><td data-l="Invoice" class="strong">' + esc(i.number) + '</td><td data-l="Client">' + esc(clientName(i.client_id)) + '</td><td data-l="For">' + esc(i.period || i.kind) + '</td><td data-l="Issued">' + esc(fDate(i.issued_at)) + '</td><td data-l="Due">' + esc(fDate(i.due_at)) + '</td><td class="r" data-l="Total">' + gbp(i.total) + '</td><td data-l="Status"><span class="pill ' + INV_PILL[st][1] + '">' + INV_PILL[st][0] + '</span></td></tr>'; }).join('') + '</tbody></table></div>';
}
function proposeInvoice(c) {
  const ub = unbilled(c).sort((a, b) => acceptedAt(a) - acceptedAt(b));
  const invs = D('invoices').filter(i => i.client_id === c.id);
  const pilotCalls = ub.filter(b => c.plan === 'pilot' || (c.converted_at && acceptedAt(b) < T(c.converted_at)));
  if (pilotCalls.length) {
    const lines = [{ d: 'Pilot: qualified calls at ' + gbp(c.pilot_price), q: pilotCalls.length, u: Number(c.pilot_price) }];
    const dep = invs.find(i => i.kind === 'deposit' && liveInv(i) && !i.credited_by);
    const value = pilotCalls.length * Number(c.pilot_price);
    const done = c.plan !== 'pilot' || pilotAccepted(c) >= (c.pilot_cap || 10) || pilotDay(c) >= 30;
    if (dep) lines.push({ d: 'Less deposit (' + dep.number + ')', q: 1, u: -Math.min(Number(dep.total), value) });
    if (dep && value <= Number(dep.total) && !done) return null;
    return { kind: 'pilot', period: 'Pilot', lines, bookingIds: pilotCalls.map(b => b.id), depositId: dep ? dep.id : null };
  }
  if (c.plan !== 'ongoing') return null;
  const per = monthLong(now()), feeDone = invs.some(i => i.kind === 'monthly' && i.period === per && i.status !== 'void');
  const lines = []; if (!feeDone) lines.push({ d: 'Monthly fee, ' + per, q: 1, u: Number(c.monthly) });
  if (ub.length) lines.push({ d: 'Qualified calls at ' + gbp(c.per_call), q: ub.length, u: Number(c.per_call) });
  if (!lines.length) return null;
  return { kind: 'monthly', period: per, lines, bookingIds: ub.map(b => b.id) };
}
VIEWS.money = () => {
  const mk = monthKey(now()), plan = planFor(now()), inv = invoicedIn(mk), rec = receivedIn(mk), r12 = rolling12(), vat = Object.assign({ threshold: 90000, warn: 75000 }, settings().vat);
  const od = overdueInv();
  const props = D('clients').filter(c => c.status === 'active').map(c => ({ c, p: proposeInvoice(c) })).filter(x => x.p);
  const pm = planMonths(), cur = som(now());
  const first = Math.min(pm[0].t, ...D('invoices').map(i => som(i.issued_at)));
  const months = []; for (let t = first; t <= addMonths(cur, 2) && months.length < 24; t = addMonths(t, 1)) months.push(t);
  const invs = D('invoices').slice().sort((a, b) => T(b.issued_at) - T(a.issued_at));
  const f = UI.sub.money || 'open';
  const invShown = invs.filter(i => f === 'all' || (f === 'open' ? ['draft', 'sent'].includes(i.status) : i.status === 'paid'));
  const P = Object.assign({ perCall: 50 }, settings().pay), tools = Number((settings().pricing || {}).toolsPerClient || 0);
  const margins = D('clients').map(c => { const billed = sum(D('invoices').filter(i => i.client_id === c.id && liveInv(i)), i => Number(i.total)); const setters = clientBookings(c.id).filter(isBillable).length * P.perCall; const mths = Math.max(1, Math.ceil((now() - T(c.started_at)) / (30 * DAY))); return { c, billed, m: billed - setters - mths * tools }; });
  const edit = can('invoices.edit');
  return head('Money', 'Invoices, cash and margin. Sales are invoices plus accepted calls not yet invoiced.') +
    '<div class="kpis">' + (plan ? kpiRing('Invoiced this month', gbpk(inv), 'Plan ' + gbp(plan) + ' in sales', inv / plan, COL.s2) : kpi('Invoiced this month', gbpk(inv), '')) + kpi('Cash in this month', gbpk(rec), 'Invoices marked paid') + kpi('Owed to you', gbpk(owed()), od.length ? '<span class="down">' + od.length + ' overdue, ' + gbp(sum(od, i => Number(i.total))) + '</span>' : 'Nothing overdue') + kpi('Recurring monthly fees', gbpk(mrr()), gbpk(mrr() * 12) + ' a year') + kpiRing('VAT threshold', gbpk(r12), 'Last 12 months, of ' + gbp(vat.threshold), r12 / vat.threshold, r12 >= vat.warn ? '#ffb347' : COL.s3) + '</div>' +
    (props.length ? card('Ready to invoice', 'Drafts are built from accepted calls that aren’t on an invoice yet', '<div class="list">' + props.map(x => '<div class="li"><span class="grow"><span class="t">' + esc(x.c.name) + '</span><span class="s">' + esc(x.p.lines.map(l => l.q + ' × ' + l.d).join(' · ')) + '</span></span><b class="num">' + gbp(sum(x.p.lines, l => l.q * l.u)) + '</b>' + (edit ? '<button class="btn sm primary" data-act="draftInvoice" data-id="' + esc(x.c.id) + '">Draft invoice</button>' : '') + '</div>').join('') + '</div>') + '<div style="height:14px"></div>' : '') +
    '<div class="grid g21">' + card('Invoiced and received by month', 'Against the plan', chart({ labels: months.map(t => monthLabel(t, new Date(t).getMonth() === 0 || t === months[0])), bars: [{ name: 'Invoiced', colour: COL.s2, values: months.map(t => t <= cur ? invoicedIn(monthKey(t)) : null) }, { name: 'Received', colour: COL.s1, values: months.map(t => t <= cur ? receivedIn(monthKey(t)) : null) }], lines: [{ name: 'Plan', colour: COL.ink, dash: true, values: months.map(t => planFor(t)) }], fmt: gbpk, tall: true, label: 'Invoiced and received by month' }), legend([['Invoiced', COL.s2], ['Received', COL.s1], ['Plan', COL.ink, 1]])) +
    card('Margin by client', 'Billed, less setter pay and ' + gbp(tools) + ' a month in tools', margins.length ? '<table class="tbl"><thead><tr><th>Client</th><th class="r">Billed</th><th class="r">Margin</th></tr></thead><tbody>' + margins.map(m => '<tr><td>' + esc(m.c.name.split(' ').slice(0, 2).join(' ')) + '</td><td class="r">' + gbp(m.billed) + '</td><td class="r ' + (m.m < 0 ? 'down' : '') + '">' + gbp(m.m) + (m.billed ? ' <span class="muted">' + pct(m.m, m.billed) + '%</span>' : '') + '</td></tr>').join('') + '</tbody></table>' : empty('No clients yet.')) + '</div>' +
    card('Invoices', '', '<div class="toolbar">' + seg('money', [['open', 'Unpaid'], ['paid', 'Paid'], ['all', 'All']], f) + '</div>' + (invShown.length ? invoiceTable(invShown) : empty('No invoices here.')), '', 'mt');
};
async function draftInvoice(btn, cid) {
  const c = byId('clients', cid), p = c && proposeInvoice(c); if (!p) return;
  await act(btn, async () => {
    const i = await ins('invoices', { client_id: cid, kind: p.kind, period: p.period, lines: p.lines });
    for (const id of p.bookingIds) await updRow('bookings', id, { invoice_id: i.id });
    if (p.depositId) await updRow('invoices', p.depositId, { credited_by: i.id });
    renderAll(); invoiceSheet(i.id);
  });
}
function invoiceSheet(id) {
  const i = byId('invoices', id); if (!i) return;
  UI.sheet = { kind: 'invoice', id };
  const c = byId('clients', i.client_id), st = invStatus(i), edit = can('invoices.edit');
  const booked = D('bookings').filter(b => b.invoice_id === i.id);
  const body = '<div class="invoice"><div class="inv-top"><svg class="lockup" viewBox="-30 -20 1165 290"><use href="#lockup"/></svg><div class="r"><b>' + esc(i.number) + '</b><div class="muted">Issued ' + esc(fDateY(i.issued_at)) + '<br>Due ' + esc(fDateY(i.due_at)) + '</div></div></div>' +
    '<p><span class="muted">Bill to</span><br><b>' + esc(c ? c.name : 'Client') + '</b><br>' + esc(c ? c.contact || '' : '') + '</p>' +
    '<table class="tbl"><thead><tr><th>Item</th><th class="r">Qty</th><th class="r">Price</th><th class="r">Amount</th></tr></thead><tbody>' + (i.lines || []).map(l => '<tr><td>' + esc(l.d) + '</td><td class="r">' + esc(l.q) + '</td><td class="r">' + gbp(l.u) + '</td><td class="r">' + gbp(l.q * l.u) + '</td></tr>').join('') + '</tbody><tfoot><tr><td colspan="3" class="r strong">Total</td><td class="r strong">' + gbp(i.total) + '</td></tr></tfoot></table>' +
    '<p class="muted" style="font-size:13px">Payment within 14 days.</p></div>' +
    (booked.length ? '<h3 class="mt-l">Calls on this invoice</h3><div class="list">' + booked.map(b => '<div class="li"><span class="grow"><span class="t">' + esc(b.firm) + '</span><span class="s">' + esc(fDate(acceptedAt(b))) + ' · ' + esc(userName(b.setter_id)) + '</span></span></div>').join('') + '</div>' : '');
  let foot = '';
  if (edit && i.status === 'draft') foot += '<button class="btn danger ghost" data-act="delInvoice" data-id="' + esc(i.id) + '">Delete draft</button>';
  foot += '<span style="flex:1"></span><span class="pill ' + INV_PILL[st][1] + '">' + INV_PILL[st][0] + '</span>';
  if (edit && i.status === 'draft') foot += '<button class="btn primary" data-act="invStatus" data-v="sent" data-id="' + esc(i.id) + '">Mark as sent</button>';
  if (edit && i.status === 'sent') foot += '<button class="btn primary" data-act="invStatus" data-v="paid" data-id="' + esc(i.id) + '">' + icon('check') + 'Mark as paid</button>';
  openSheet(sheet('Invoice ' + i.number, esc(clientName(i.client_id)) + ' · ' + esc(i.period || ''), body, foot), { label: 'Invoice', wide: true });
}

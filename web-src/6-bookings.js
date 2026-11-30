/* ---------- Bookings: quality check, then the client accepts or rejects ---------- */
VIEWS.bookings = () => {
  const u = viewer(), sc = scopeIds();
  const cur = UI.sub.bookings || (can('qa.review') ? 'qa' : 'all');
  const cf = UI.f.bkClient || 'all';
  let list = D('bookings').filter(b => (!sc || sc.has(b.setter_id)) && (cf === 'all' || b.client_id === cf));
  const counts = { qa: list.filter(b => ['qa', 'fix'].includes(decisionOf(b))).length, waiting: list.filter(b => decisionOf(b) === 'waiting').length };
  const filt = { all: () => true, qa: b => ['qa', 'fix'].includes(decisionOf(b)), waiting: b => decisionOf(b) === 'waiting', accepted: b => isAccepted(b), rejected: b => ['rejected', 'qareject'].includes(decisionOf(b)), upcoming: b => T(b.call_at) > now() && isAccepted(b) };
  list = list.filter(filt[cur] || filt.all).sort((a, b) => cur === 'upcoming' ? T(a.call_at) - T(b.call_at) : T(b.created_at) - T(a.created_at));
  const segs = [['qa', 'Needs QA' + (counts.qa ? ' · ' + counts.qa : '')], ['waiting', 'With client' + (counts.waiting ? ' · ' + counts.waiting : '')], ['accepted', 'Accepted'], ['rejected', 'Rejected'], ['upcoming', 'Upcoming'], ['all', 'All']];
  const clients = D('clients').filter(c => D('bookings').some(b => b.client_id === c.id && (!sc || sc.has(b.setter_id))));
  const showSetter = u.role !== 'rep';
  const rows = list.slice(0, 300).map(b => {
    const dec = decisionOf(b);
    let timer = '';
    if (dec === 'waiting') { const left = T(b.qa_at) + acceptHours() * HOUR - now(); timer = '<span class="pill ' + (left < 12 * HOUR ? 'w' : '') + '">' + icon('clock') + Math.max(0, Math.round(left / HOUR)) + 'h left</span>'; }
    else if (b.outcome === 'noshow') timer = '<span class="pill r">No-show</span>';
    else if (isAccepted(b) && T(b.call_at) < now()) timer = '<span class="pill">' + (b.outcome === 'held' ? 'Held' : 'Did it happen?') + '</span>';
    return '<tr class="click" data-act="openBooking" data-id="' + esc(b.id) + '"><td data-l="Firm"><span class="strong">' + esc(b.firm) + '</span><div class="s muted">' + esc(b.contact + (b.contact_role ? ', ' + b.contact_role : '')) + '</div></td><td data-l="Client">' + esc(clientName(b.client_id)) + '</td>' + (showSetter ? '<td data-l="Setter"><span style="display:inline-flex;gap:8px;align-items:center">' + avatar(b.setter_id, 24) + esc(firstName(userName(b.setter_id))) + '</span></td>' : '') + '<td data-l="Call">' + esc(fDT(b.call_at)) + '</td><td data-l="Status">' + decPill(b) + '</td><td data-l="">' + timer + '</td></tr>';
  }).join('');
  return head('Bookings', 'Every call booked for a client. Each one is quality-checked, then the client has ' + acceptHours() + ' hours to accept or reject it.', can('booking.create') ? '<button class="btn primary" data-act="newBooking">' + icon('plus') + 'Book a call</button>' : '') +
    '<div class="toolbar">' + seg('bookings', segs, cur) + (clients.length > 1 ? '<select class="field" data-change="bkClient" aria-label="Client">' + opt('all', 'All clients', cf) + clients.map(c => opt(c.id, c.name, cf)).join('') + '</select>' : '') + '</div>' +
    '<section class="card glass flush">' + (rows ? '<div class="scroll"><table class="tbl stack"><thead><tr><th>Firm</th><th>Client</th>' + (showSetter ? '<th>Setter</th>' : '') + '<th>Call</th><th>Status</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>' : empty(cur === 'qa' ? 'Nothing waiting for a quality check.' : 'No bookings here.')) + '</section>';
};
function bookingSheet(id) {
  const b = byId('bookings', id); if (!b) return;
  UI.sheet = { kind: 'booking', id };
  const me = S.me, dec = decisionOf(b), c = byId('clients', b.client_id);
  const hsLink = b.hubspot_contact_id ? hubspotUrl('contact', b.hubspot_contact_id) : null;
  let body = '<dl class="kv"><dt>Client</dt><dd>' + esc(clientName(b.client_id)) + '</dd><dt>Contact</dt><dd>' + esc(b.contact) + (b.contact_role ? ', ' + esc(b.contact_role) : '') + (hsLink ? ' · <a href="' + esc(hsLink) + '" target="_blank" rel="noopener">HubSpot</a>' : '') + '</dd><dt>Call time</dt><dd>' + esc(fDT(b.call_at)) + '</dd><dt>Company size</dt><dd>' + esc(b.size || '—') + '</dd><dt>Their need</dt><dd>' + esc(b.need) + '</dd><dt>Timing</dt><dd>' + esc(b.timing || '—') + '</dd><dt>Notes</dt><dd>' + esc(b.notes || '—') + '</dd><dt>Booked by</dt><dd>' + esc(userName(b.setter_id)) + ', ' + esc(fDT(b.created_at)) + '</dd></dl>' +
    (b.hubspot_call_id ? '<div class="actions mt"><button class="btn sm" data-act="openCall" data-id="' + esc(b.hubspot_call_id) + '">' + icon('play') + 'Listen to the call it came from</button></div>' : '');
  body += '<h3 class="mt-l">Quality check</h3>';
  const own = b.setter_id === me.id && me.role !== 'admin';
  if (b.qa_status === 'pending' && can('qa.review', me) && !own && inScope(b.setter_id, me)) {
    body += '<p class="muted">Tick each point you can confirm from the notes or the recording. All six must pass.' + (c && c.definition ? ' Qualified for ' + esc(c.name) + ' means: ' + esc(c.definition) : '') + '</p><div class="checks">' + QA_CHECKS.map(q => '<label class="check"><input type="checkbox" data-qa="' + q[0] + '"> ' + esc(q[1]) + '</label>').join('') + '</div>' + field('Reason, if sending back or rejecting', '<textarea class="field" data-k="qareason" rows="2"></textarea>') +
      '<div class="actions mt"><button class="btn primary" data-act="qa" data-v="pass" data-id="' + esc(b.id) + '">' + icon('check') + 'Pass and send to client</button><button class="btn" data-act="qa" data-v="fix" data-id="' + esc(b.id) + '">Send back to fix</button><button class="btn danger" data-act="qa" data-v="reject" data-id="' + esc(b.id) + '">Reject</button></div>';
  } else if (b.qa_status === 'pending') body += '<p class="muted">' + (own ? 'Waiting for your team leader to check it.' : 'Waiting for a quality check.') + '</p>';
  else {
    const qp = { pass: ['Passed', 'g'], fix: ['Sent back to fix', 'w'], reject: ['Failed', 'r'] }[b.qa_status];
    body += '<p><span class="pill ' + qp[1] + '">' + qp[0] + '</span> <span class="muted">by ' + esc(userName(b.qa_by)) + ', ' + esc(fDT(b.qa_at)) + '</span></p>';
    if (b.qa_status === 'pass') body += '<div class="checks done">' + QA_CHECKS.map(q => '<span>' + icon('check') + esc(q[1]) + '</span>').join('') + '</div>';
    if (b.qa_reason) body += '<p class="muted">' + esc(b.qa_reason) + '</p>';
    if (b.qa_status === 'fix' && b.setter_id === me.id) body += field('Fix the notes, then resubmit', '<textarea class="field" data-k="fixnotes" rows="3">' + esc(b.notes || '') + '</textarea>') + '<div class="actions mt"><button class="btn primary" data-act="resubmit" data-id="' + esc(b.id) + '">Resubmit for QA</button></div>';
  }
  if (b.qa_status === 'pass') {
    body += '<h3 class="mt-l">Client decision</h3>';
    if (dec === 'waiting' || (dec === 'auto' && b.decision === 'pending')) {
      const left = T(b.qa_at) + acceptHours() * HOUR - now();
      body += '<p class="muted">' + (left > 0 ? 'Notes went to the client ' + esc(ago(b.qa_at)) + '. They have ' + Math.round(left / HOUR) + ' hours left to accept or reject. After that it counts as accepted.' : 'No reply within ' + acceptHours() + ' hours, so it counts as accepted.') + '</p>';
      if (can('client.decide', me)) body += field('Reason, if rejected', '<input class="field" data-k="decreason" placeholder="For example: firm too small">') + '<div class="actions mt"><button class="btn primary" data-act="decide" data-v="accepted" data-id="' + esc(b.id) + '">' + icon('check') + 'Client accepted</button><button class="btn danger" data-act="decide" data-v="rejected" data-id="' + esc(b.id) + '">Client rejected</button></div>';
    } else body += '<p>' + decPill(b) + (b.decision_at ? ' <span class="muted">' + esc(fDT(b.decision_at)) + '</span>' : '') + '</p>' + (b.decision_reason ? '<p class="muted">' + esc(b.decision_reason) + '</p>' : '');
    if (isAccepted(b) && T(b.call_at) < now()) {
      body += '<h3 class="mt-l">Did the call happen?</h3><p class="muted">A no-show isn’t billed. Rebook it with the prospect.</p>';
      if ((can('client.decide', me) || b.setter_id === me.id) && !b.invoice_id) body += '<div class="actions">' + seg('outcome:' + b.id, [['held', 'Held'], ['noshow', 'No-show'], ['rescheduled', 'Rescheduled']], b.outcome) + '</div>';
      else body += '<p>' + esc({ held: 'Held', noshow: 'No-show', rescheduled: 'Rescheduled', upcoming: 'Not recorded' }[b.outcome]) + '</p>';
    }
    if (b.invoice_id) { const inv = byId('invoices', b.invoice_id); body += '<p class="muted mt">Billed on ' + esc(inv ? inv.number : 'an invoice') + (inv ? ' (' + esc(inv.status) + ')' : '') + '.</p>'; }
  }
  const foot = (me.role === 'admin' && !b.invoice_id ? '<button class="btn danger ghost" data-act="delBooking" data-id="' + esc(b.id) + '">Delete</button>' : '') + '<span style="flex:1"></span><button class="btn" data-act="close">Close</button>';
  openSheet(sheet(b.firm, esc(clientName(b.client_id)) + ' · ' + decPill(b), body, foot), { label: 'Booking' });
}
function bookableClients() {
  const me = S.me;
  return D('clients').filter(c => c.status === 'active' && (can('scope.all', me) || setterIdsOf(c.id).includes(me.id)));
}
function bookingForm(pre) {
  pre = pre || {};
  const clients = bookableClients();
  if (!clients.length) { toast('You’re not assigned to a client yet. Ask a manager to add you as a setter.'); return; }
  UI.bk = Object.assign({ clientId: clients[0].id }, UI.bk && UI.bk.keep ? UI.bk : {}, pre, { keep: false });
  const x = UI.bk;
  const when = toInput(sod(now() + 2 * DAY) + 10 * HOUR);
  const body = '<div class="form">' + field('Client', '<select class="field" data-k="bk_client">' + clients.map(c => opt(c.id, c.name, x.clientId)).join('') + '</select>') +
    (x.firm ? '' : '<div class="lookup">' + field('Find the contact in HubSpot', '<input class="field" type="search" data-k="bk_find" data-input="bkFind" placeholder="Name, company or email" autocomplete="off">') + '<div data-k="bk_results"></div></div>') +
    '<div class="row">' + field('Firm', '<input class="field" data-k="bk_firm" value="' + esc(x.firm || '') + '">') + field('Contact', '<input class="field" data-k="bk_contact" value="' + esc(x.contact || '') + '">') + '</div>' +
    '<div class="row">' + field('Their job title', '<input class="field" data-k="bk_role" value="' + esc(x.role || '') + '" placeholder="For example: Managing Director">') + field('Call date and time', '<input class="field" type="datetime-local" data-k="bk_when" value="' + when + '">') + '</div>' +
    '<div class="row">' + field('Company size', '<select class="field" data-k="bk_size">' + ['1–9', '10–49', '50–99', '100–249', '250+'].map(v => opt(v, v + ' staff', x.size || '10–49')).join('') + '</select>') + field('When they want to act', '<select class="field" data-k="bk_timing">' + ['This quarter', 'Next 3 months', 'Within 6 months', 'Later'].map(v => opt(v, v)).join('') + '</select>') + '</div>' +
    field('The need, in their words', '<input class="field" data-k="bk_need" placeholder="For example: contract ends in March, unhappy with response times">') +
    field('Notes for the client', '<textarea class="field" data-k="bk_notes" rows="3" placeholder="Anything that helps the client prepare">' + esc(x.notes || '') + '</textarea>') +
    '<p class="muted" style="font-size:13px">It goes to your team leader for a quality check, then to the client.</p></div>';
  openSheet(sheet('Book a call', x.firm ? esc(x.firm) + ' said yes. ' + (x.notes ? 'The notes are filled in from the call summary; check them and add the time and their need.' : 'Fill in the details while they’re fresh.') : 'For a client', body, '<button class="btn" data-act="close">Cancel</button><button class="btn primary" data-act="saveBooking">' + icon('check') + 'Save booking</button>'), { label: 'New booking' });
}
let findTimer = 0;
function bookingLookup(q) {
  clearTimeout(findTimer);
  const box = $('[data-k="bk_results"]'); if (!box) return;
  if (q.trim().length < 2) { box.innerHTML = ''; return; }
  findTimer = setTimeout(async () => {
    box.innerHTML = '<p class="s">Searching HubSpot…</p>';
    try {
      const r = await fn('hubspot', { action: 'contacts', query: q.trim() });
      UI.bkResults = r.contacts || [];
      box.innerHTML = UI.bkResults.length ? '<div class="list">' + UI.bkResults.map((c, i) => '<button class="li li-btn" data-act="pickContact" data-i="' + i + '"><span class="grow"><span class="t">' + esc([c.first_name, c.last_name].filter(Boolean).join(' ') || c.email || 'Unnamed') + '</span><span class="s">' + esc([c.job_title, c.company_name].filter(Boolean).join(' · ')) + '</span></span></button>').join('') + '</div>' : '<p class="s">No matches in HubSpot. Type the details below instead.</p>';
    } catch (e) { box.innerHTML = '<p class="s">' + esc(e.message) + '</p>'; }
  }, 350);
}
async function saveBooking(btn) {
  const v = k => (($('[data-k="' + k + '"]') || {}).value || '').trim();
  const when = fromInput(v('bk_when'));
  if (!v('bk_firm') || !v('bk_contact')) { toast('Add the firm and the contact.'); return; }
  if (!when) { toast('Add the call date and time.'); return; }
  if (!v('bk_need')) { toast('Add the need in their words. The quality check needs it.'); return; }
  await act(btn, async () => {
    await ins('bookings', { client_id: v('bk_client'), setter_id: S.me.id, firm: v('bk_firm'), contact: v('bk_contact'), contact_role: v('bk_role') || null, hubspot_contact_id: UI.bk.contactId || null, hubspot_call_id: UI.bk.callId || null, call_at: iso(when), size: v('bk_size'), need: v('bk_need'), timing: v('bk_timing'), notes: v('bk_notes') || null });
    UI.bk = null; closeSheet(); renderAll(); toast('Booked. It’s with your team leader for a quality check.');
  });
}

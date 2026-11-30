/* ---------- Calls (synced from HubSpot, where Trellus logs every call) ---------- */
function callsKey() { const f = UI.f; return [f.cPerson || 'all', f.cRange || '7', f.cCat || 'talks', f.cq || '', viewer().id].join('|'); }
async function loadCalls(more) {
  const f = UI.f, c = UI.calls;
  if (c.loading) return;
  c.loading = true;
  const range = f.cRange || '7';
  const from = range === 'today' ? sod(now()) : now() - Number(range) * DAY;
  let q = sb.from('calls_feed').select('*').gte('ts', iso(from)).order('ts', { ascending: false }).range(more ? c.rows.length : 0, (more ? c.rows.length : 0) + 99);
  const person = f.cPerson || 'all';
  if (person !== 'all') q = q.eq('user_id', person);
  else { const sc = scopeIds(); if (sc) q = q.in('user_id', Array.from(sc)); }
  const cat = f.cCat || 'talks';
  if (cat === 'talks') q = q.in('category', Array.from(CONV));
  else if (cat !== 'all') q = q.eq('category', cat);
  if (f.cq) { const s = f.cq.replace(/[%,()]/g, ' ').trim(); if (s) q = q.or('contact_name.ilike.%' + s + '%,company_name.ilike.%' + s + '%'); }
  const r = await q;
  c.loading = false;
  if (r.error) { toast(friendly(r.error)); return; }
  c.rows = more ? c.rows.concat(r.data) : r.data;
  c.more = r.data.length === 100;
  c.key = callsKey();
  if (UI.route === 'calls') renderView();
}
VIEWS.calls = () => {
  const c = UI.calls, f = UI.f, people = scopedPeople().filter(p => p.role !== 'admin' || p.hubspot_owner_id);
  if (c.key !== callsKey() && !c.loading) setTimeout(() => loadCalls(false), 0);
  const st = syncState();
  const rows = c.rows;
  const table = rows.length ? '<div class="scroll"><table class="tbl stack"><thead><tr><th>When</th><th>Who called</th><th>Contact</th><th>Outcome</th><th class="r">Length</th><th></th></tr></thead><tbody>' + rows.map(r => '<tr class="click" data-act="openCall" data-id="' + esc(r.id) + '"><td data-l="When">' + esc(fDT(r.ts)) + '</td><td data-l="Who called">' + (r.user_id ? '<span style="display:inline-flex;gap:8px;align-items:center">' + avatar(r.user_id, 24) + esc(firstName(userName(r.user_id))) + '</span>' : '<span class="muted">Not linked</span>') + '</td><td data-l="Contact"><span class="strong">' + esc(r.company_name || r.contact_name || r.to_number || 'Unknown') + '</span><div class="s muted">' + esc([r.contact_name, r.contact_role].filter(Boolean).join(', ')) + '</div></td><td data-l="Outcome">' + catPill(r.category) + '</td><td class="r" data-l="Length">' + esc(fDur(r.duration_ms)) + '</td><td class="r" data-l="">' + (r.recording_url ? '<span class="pill">' + icon('play') + 'Recording</span>' : '') + (r.reviews ? '<span class="pill g">Reviewed</span>' : '') + '</td></tr>').join('') + '</tbody></table></div>' + (c.more ? '<div class="empty"><button class="btn" data-act="moreCalls">Show more</button></div>' : '')
    : c.loading || c.key !== callsKey() ? '<p class="empty">Loading calls…</p>' : empty(st.last_run ? 'No calls match. Calls appear here a few minutes after they’re logged in HubSpot.' : 'No calls yet. Once HubSpot is connected, every call Trellus logs shows up here with its outcome, summary and recording.');
  return head('Calls', 'Every call your team makes with Trellus, synced from HubSpot with the outcome, summary and recording. Review calls to coach, and book the good ones for clients.', syncChip() + startCallingBtn()) +
    '<div class="toolbar"><input class="field grow" type="search" placeholder="Search contact or company" data-k="cq" data-input="cq" value="' + esc(f.cq || '') + '">' +
    (people.length > 1 ? '<select class="field" data-change="cPerson" aria-label="Who">' + opt('all', 'Everyone', f.cPerson) + people.map(p => opt(p.id, p.name, f.cPerson)).join('') + '</select>' : '') +
    '<select class="field" data-change="cCat" aria-label="Outcome">' + [['talks', 'Conversations only'], ['all', 'All calls']].concat(CATEGORIES).map(o => opt(o[0], o[1], f.cCat || 'talks')).join('') + '</select>' +
    seg('cRange', [['today', 'Today'], ['7', '7 days'], ['30', '30 days'], ['90', '90 days']], f.cRange || '7') + '</div>' +
    '<section class="card glass flush">' + table + '</section>';
};
async function callById(id) {
  let r = (UI.calls.rows || []).find(x => x.id === id) || ((recentCache.rows || []).find(x => x.id === id));
  if (!r || r.body === undefined) { const q = await sb.from('calls_feed').select('*').eq('id', id).maybeSingle(); r = q.data; }
  return r;
}
/* Trellus writes its AI summary into the HubSpot call notes, and the transcript too when that's switched on in Trellus. */
function splitNotes(text) {
  text = text || '';
  const m = /^[ \t]*(?:call\s+)?transcript\b[ \t]*:?[ \t]*(.*)$/im.exec(text);
  if (!m) return { summary: text.trim(), transcript: '' };
  return { summary: text.slice(0, m.index).trim(), transcript: (m[1] + '\n' + text.slice(m.index + m[0].length)).trim() };
}
function transcriptHtml(t) {
  return '<div class="transcript">' + t.split('\n').filter(l => l.trim()).map(l => {
    const m = /^\s*([A-Za-z][^:\n]{0,39}?)(\s*\([^)]*\))?:\s+(.*)$/.exec(l);
    return m ? '<p><b>' + esc(m[1]) + '</b>' + (m[2] ? '<span class="s"> ' + esc(m[2].trim()) + '</span>' : '') + ' ' + esc(m[3]) + '</p>' : '<p>' + esc(l) + '</p>';
  }).join('') + '</div>';
}
async function callSheet(id) {
  const c = await callById(id); if (!c) { toast('That call isn’t available.'); return; }
  UI.sheet = { kind: 'call', id };
  const rv = await sb.from('call_reviews').select('*').eq('call_id', id).order('created_at', { ascending: false });
  const reviews = rv.data || [];
  const notes = splitNotes(htmlToText(c.body));
  const rec = httpsOnly(c.recording_url), hsLink = c.contact_id ? hubspotUrl('contact', c.contact_id) : null;
  const canReview = can('calls.review') && c.user_id && c.user_id !== S.me.id && inScope(c.user_id);
  let body = '<dl class="kv"><dt>Called by</dt><dd>' + esc(c.user_id ? userName(c.user_id) : 'HubSpot user not linked') + '</dd><dt>When</dt><dd>' + esc(fDT(c.ts)) + ' · ' + esc(fDur(c.duration_ms)) + '</dd><dt>Contact</dt><dd>' + esc([c.contact_name, c.contact_role].filter(Boolean).join(', ') || '—') + '</dd><dt>Company</dt><dd>' + esc(c.company_name || '—') + (c.company_size ? ' · ' + esc(c.company_size) + ' staff' : '') + '</dd><dt>Number</dt><dd class="num">' + esc(c.contact_phone || c.to_number || '—') + '</dd><dt>Outcome</dt><dd>' + catPill(c.category) + '</dd></dl>' +
    '<div class="actions mt">' + (rec ? '<a class="btn" href="' + esc(rec) + '" target="_blank" rel="noopener">' + icon('play') + 'Play recording</a>' : '') + (hsLink ? '<a class="btn" href="' + esc(hsLink) + '" target="_blank" rel="noopener">' + icon('out') + 'Open in HubSpot</a>' : '') + (can('booking.create') && (c.user_id === S.me.id || can('scope.all')) ? '<button class="btn primary" data-act="bookFromCall" data-id="' + esc(c.id) + '">' + icon('cal') + 'Book a call from this</button>' : '') + '</div>' +
    '<h3 class="mt-l">Summary and notes</h3>' + (notes.summary ? '<div class="prose pre">' + esc(notes.summary) + '</div>' : '<p class="muted">' + (notes.transcript ? 'No summary on this call.' : 'No notes on this call. Trellus adds its summary here once it’s set to log it to HubSpot.') + '</p>') +
    (notes.transcript ? '<details class="tx mt"><summary>' + icon('book') + 'Transcript</summary>' + transcriptHtml(notes.transcript) + '</details>' : '');
  body += '<h3 class="mt-l">Reviews</h3>' + (reviews.length ? '<div class="timeline">' + reviews.map(r => '<div class="tl"><i></i><div><b>' + esc(userName(r.reviewer_id)) + '</b> <span class="s">' + esc(fDT(r.created_at)) + '</span><div class="chips">' + REVIEW_POINTS.filter(p => r.scores && r.scores[p[0]]).map(p => '<span class="pill">' + esc(p[1]) + ' ' + r.scores[p[0]] + '/5</span>').join('') + '</div>' + (r.comment ? '<div class="s" style="margin-top:6px">' + esc(r.comment) + '</div>' : '') + '</div></div>').join('') + '</div>' : '<p class="muted">Not reviewed yet.</p>');
  if (canReview) body += '<div class="form mt"><p class="s" style="margin:0">Score each point from 1 to 5.</p><div class="scores">' + REVIEW_POINTS.map(p => '<label><span>' + esc(p[1]) + '</span><select class="field" data-score="' + p[0] + '">' + opt('', '—') + [1, 2, 3, 4, 5].map(n => opt(n, String(n))).join('') + '</select></label>').join('') + '</div>' + field('What to keep or change', '<textarea class="field" data-k="rv_comment" rows="2"></textarea>') + '<div><button class="btn primary" data-act="saveReview" data-id="' + esc(c.id) + '" data-user="' + esc(c.user_id) + '">Save review</button></div></div>';
  openSheet(sheet(c.company_name || c.contact_name || 'Call', esc(fDT(c.ts)) + ' · ' + catPill(c.category), body, '<button class="btn" data-act="close">Close</button>'), { label: 'Call', wide: true });
}

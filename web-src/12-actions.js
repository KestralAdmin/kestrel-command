/* ---------- Rendering ---------- */
function fixRoute() {
  const ok = allowedTabs(); if (!ok.length) return;
  if (!ok.some(t => t.id === UI.route)) { UI.route = ok[0].id; try { history.replaceState(null, '', '#' + UI.route); } catch (e) { /* ignore */ } }
}
function renderView(force) {
  const v = $('#view');
  if (S.gate) {
    const key = S.gate + '|' + S.authMsg;
    if (v.dataset.gate === key && !force) return;
    v.dataset.gate = key; v.innerHTML = gateHtml();
    const f = v.querySelector('[autofocus]'); if (f && window.innerWidth > 640) f.focus();
    return;
  }
  v.dataset.gate = '';
  fixRoute();
  const ae = document.activeElement, k = ae && v.contains(ae) && ae.dataset ? ae.dataset.k : null;
  let ss = null, se = null; try { ss = ae.selectionStart; se = ae.selectionEnd; } catch (e) { /* not text */ }
  let html;
  try { html = (VIEWS[UI.route] || VIEWS.command)(); }
  catch (e) { console.error(e); html = card('Something went wrong showing this page', '', '<p class="muted">' + esc(e && e.message) + '</p>'); }
  v.innerHTML = html;
  pruneCharts(); drawCharts(v);
  if (k) { const el = v.querySelector('[data-k="' + k + '"]'); if (el) { el.focus(); try { if (ss != null) el.setSelectionRange(ss, se); } catch (e) { /* ignore */ } } }
}
function renderAll() { renderChrome(); renderView(); }
function go(route) { closePop(); if (location.hash === '#' + route) { UI.route = route; renderAll(); } else location.hash = '#' + route; }

/* ---------- Actions ---------- */
const val = k => (($('[data-k="' + k + '"]') || {}).value || '').trim();
const ACT = {
  close: closeSheet,
  moreMenu: el => { if (popEl) { closePop(); return; } openPop(el, moreMenuHtml()); },
  moreSheet: () => { const t = allowedTabs(); openSheet(sheet('More', '', '<div class="menu">' + t.slice(t.length > 5 ? 4 : 5).map(x => tabHtml(x)).join('') + '</div>'), { label: 'More sections' }); },
  whoMenu: el => { if (popEl) { closePop(); return; } openPop(el, whoMenuHtml()); },
  previewAs: el => { const id = el.dataset.id; S.viewAs = id === S.me.id ? null : id; closePop(); closeSheet(); UI.client = null; UI.campaign = null; UI.sub = {}; UI.calls.key = ''; renderAll(); window.scrollTo(0, 0); if (S.viewAs) toast('Previewing as ' + userName(id) + '.'); },
  exitPreview: () => { S.viewAs = null; UI.client = null; UI.sub = {}; UI.calls.key = ''; renderAll(); },
  signOut: async () => { closePop(); closeSheet(); await sb.auth.signOut(); },
  changePw: () => { closePop(); openSheet(sheet('Change my password', '', '<form class="form" data-form="changePw"><div class="row">' + field('New password', '<input class="field" type="password" data-k="cp_pw" autocomplete="new-password" minlength="10" autofocus>') + field('Type it again', '<input class="field" type="password" data-k="cp_pw2" autocomplete="new-password" minlength="10">') + '</div><p class="s" style="margin:0">At least 10 characters.</p><div><button class="btn primary" type="submit">Save</button></div></form>'), { label: 'Change password' }); },
  changeEmail: () => { closePop(); openSheet(sheet('Change my sign-in email', 'Now: ' + esc(S.me.email), '<form class="form" data-form="changeEmail">' + field('New email', '<input class="field" type="email" data-k="ce_email" autocomplete="email" required autofocus>') + field('Your current password', '<input class="field" type="password" data-k="ce_pw" autocomplete="current-password" required>') + '<p class="s" style="margin:0">Your password stays the same. Only the email you sign in with changes.</p><div><button class="btn primary" type="submit">Change email</button></div></form>'), { label: 'Change email' }); },
  adminEmail: el => { const u = byId('profiles', el.dataset.id); if (!u) return; openSheet(sheet('Change ' + u.name + '’s sign-in email', 'Now: ' + esc(u.email), '<div class="form">' + field('New email', '<input class="field" type="email" data-k="ae_email" autofocus>') + '<p class="s" style="margin:0">Their password stays the same. Tell them to sign in with the new email.</p></div>', '<button class="btn" data-act="close">Cancel</button><button class="btn primary" data-act="saveAdminEmail" data-id="' + esc(u.id) + '">Change email</button>'), { label: 'Change email' }); },
  saveAdminEmail: async el => { const u = byId('profiles', el.dataset.id), email = val('ae_email').toLowerCase(); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { toast('Enter a valid email address.'); return; } await act(el, async () => { await fn('admin', { action: 'set_email', user_id: u.id, email }); await loadTable('profiles'); closeSheet(); renderAll(); toast(u.name + ' now signs in with ' + email + '.'); }); },
  goAlert: el => { const r = el.dataset.go; if (r === 'book') return ACT.bookFromCall(el); if (el.dataset.seg) UI.sub[r] = el.dataset.seg; if (r === 'clients' && el.dataset.id) UI.client = el.dataset.id; go(r); if (r === 'bookings' && el.dataset.id) bookingSheet(el.dataset.id); },
  goIntegrations: () => { UI.sub.admin = 'integrations'; go('admin'); },
  seg: async el => {
    const n = el.dataset.seg, v = el.dataset.v;
    if (n.startsWith('outcome:')) { const id = n.slice(8); try { await updRow('bookings', id, { outcome: v }); bookingSheet(id); renderAll(); } catch (e) { toast(e.message); } return; }
    UI.sub[n] = v; if (n === 'cRange') { UI.f.cRange = v; } renderView();
  },
  syncNow: async el => { await act(el, async () => { const r = await fn('hubspot', { action: 'sync' }); await Promise.all([loadTable('sync_state'), loadStats(), loadTable('hs_deals'), loadTable('hs_owners'), loadTable('profiles'), loadTable('suppression')]); UI.calls.key = ''; renderAll(); toast(r.ok ? 'Synced ' + r.calls + ' calls from HubSpot.' : 'Sync problem: ' + r.error); }); },
  /* Calls */
  openCall: el => callSheet(el.dataset.id),
  moreCalls: () => loadCalls(true),
  bookFromCall: async el => { const c = await callById(el.dataset.id); if (!c) return; closeSheet(); bookingForm({ firm: c.company_name || c.contact_name || '', contact: c.contact_name || '', role: c.contact_role || '', contactId: c.contact_id, callId: c.id, notes: splitNotes(htmlToText(c.body)).summary.slice(0, 1500), size: c.company_size ? (c.company_size < 10 ? '1–9' : c.company_size < 50 ? '10–49' : c.company_size < 100 ? '50–99' : c.company_size < 250 ? '100–249' : '250+') : null }); },
  saveReview: async el => { const scores = {}; $$('[data-score]').forEach(s => { if (s.value) scores[s.dataset.score] = Number(s.value); }); if (!Object.keys(scores).length && !val('rv_comment')) { toast('Add a score or a comment.'); return; } await act(el, async () => { await ins('call_reviews', { call_id: el.dataset.id, user_id: el.dataset.user, reviewer_id: S.me.id, scores, comment: val('rv_comment') || null }); UI.calls.key = ''; toast('Review saved.'); callSheet(el.dataset.id); }); },
  /* Bookings */
  openBooking: el => bookingSheet(el.dataset.id),
  newBooking: () => { UI.bk = null; bookingForm({}); },
  pickContact: el => { const c = (UI.bkResults || [])[Number(el.dataset.i)]; if (!c) return; const set = (k, v) => { const f = $('[data-k="' + k + '"]'); if (f && v) f.value = v; }; set('bk_firm', c.company_name); set('bk_contact', [c.first_name, c.last_name].filter(Boolean).join(' ')); set('bk_role', c.job_title); UI.bk.contactId = c.id; $('[data-k="bk_results"]').innerHTML = '<p class="s">Picked ' + esc([c.first_name, c.last_name].filter(Boolean).join(' ')) + ' from HubSpot.</p>'; },
  saveBooking: el => saveBooking(el),
  qa: async el => {
    const b = byId('bookings', el.dataset.id), v = el.dataset.v; if (!b) return;
    const checks = Object.fromEntries($$('[data-qa]').map(c => [c.dataset.qa, c.checked]));
    const reason = val('qareason');
    if (v === 'pass' && !Object.values(checks).every(Boolean)) { toast('All six points must be ticked to pass.'); return; }
    if (v !== 'pass' && !reason) { toast('Add a reason so the setter knows what to fix.'); return; }
    await act(el, async () => { await updRow('bookings', b.id, { qa_status: v, qa_checks: checks, qa_reason: reason || null }); renderAll(); bookingSheet(b.id); toast(v === 'pass' ? 'Passed. Send the notes to ' + clientName(b.client_id) + '; the ' + acceptHours() + '-hour clock has started.' : v === 'fix' ? 'Sent back to ' + firstName(userName(b.setter_id)) + '.' : 'Rejected.'); });
  },
  resubmit: async el => { const b = byId('bookings', el.dataset.id); await act(el, async () => { await updRow('bookings', b.id, { notes: val('fixnotes') || b.notes, qa_status: 'pending' }); renderAll(); bookingSheet(b.id); toast('Resubmitted for a quality check.'); }); },
  decide: async el => { const b = byId('bookings', el.dataset.id), v = el.dataset.v, reason = val('decreason'); if (v === 'rejected' && !reason) { toast('Add the client’s reason.'); return; } await act(el, async () => { await updRow('bookings', b.id, { decision: v, decision_reason: reason || null }); renderAll(); bookingSheet(b.id); toast(v === 'accepted' ? 'Accepted. It’s billable and ' + firstName(userName(b.setter_id)) + ' earns ' + gbp((settings().pay || {}).perCall || 50) + '.' : 'Recorded as rejected.'); }); },
  delBooking: async el => { await act(el, async () => { await delRow('bookings', el.dataset.id); closeSheet(); renderAll(); }); },
  /* Clients */
  openClient: el => { UI.client = el.dataset.id; closeSheet(); go('clients'); window.scrollTo(0, 0); },
  backClients: () => { UI.client = null; renderView(); },
  newClient: () => clientSheet(null),
  editClient: el => clientSheet(el.dataset.id),
  saveClient: el => saveClient(el, el.dataset.id),
  endClient: async el => { const c = byId('clients', el.dataset.id); await act(el, async () => { await updRow('clients', c.id, { status: c.status === 'ended' ? 'active' : 'ended' }); closeSheet(); renderAll(); }); },
  makeOngoing: async el => { const c = byId('clients', el.dataset.id); await act(el, async () => { await updRow('clients', c.id, { plan: 'ongoing', converted_at: iso(now()) }); renderAll(); toast(c.name + ' is on the monthly plan. Its setters each earn the ' + gbp((settings().pay || {}).bonus || 100) + ' bonus.'); }); },
  clientDoc: async el => { const c = byId('clients', el.dataset.id); const docs = Object.assign({}, c.docs || {}); docs[el.dataset.v] = el.checked; try { await updRow('clients', c.id, { docs }); renderAll(); } catch (e) { toast(e.message); el.checked = !el.checked; } },
  clientFromDeal: el => { const d = byId('hs_deals', el.dataset.id); clientSheet(null); setTimeout(() => { const f = $('[data-k="c_name"]'); if (f && d) f.value = String(d.name || '').replace(/\s*[-–—:]\s*(pilot|deal|new business).*$/i, ''); }, 0); },
  /* Campaigns */
  openCampaign: el => { UI.campaign = el.dataset.id; UI.sub.recStatus = 'all'; renderView(); window.scrollTo(0, 0); },
  backCampaigns: () => { UI.campaign = null; renderView(); },
  editCampaign: el => campaignSheet(el.dataset.id || null),
  addStep: () => { readSteps(); const last = UI.campDraft.steps[UI.campDraft.steps.length - 1]; UI.campDraft.steps.push({ day: (last ? Number(last.day) : 0) + 4, subject: '', body: '' }); $('[data-k="cm_steps"]').innerHTML = stepsHtml(); },
  removeStep: el => { readSteps(); UI.campDraft.steps.splice(Number(el.dataset.i), 1); $('[data-k="cm_steps"]').innerHTML = stepsHtml(); },
  pickList: el => { const l = (UI.listResults || [])[Number(el.dataset.i)]; if (!l) return; UI.campDraft.audience = { list_id: l.id, list_name: l.name }; $('[data-k="cm_list"]').value = l.name; $('[data-k="cm_lists"]').innerHTML = '<p class="s">Chosen: <b>' + esc(l.name) + '</b>' + (l.size != null ? ', ' + esc(l.size) + ' contacts' : '') + '.</p>'; },
  saveCampaign: el => saveCampaign(el, el.dataset.id),
  buildAudience: async el => { const c = byId('campaigns', el.dataset.id); if (!(c.audience || {}).list_id) { toast('Pick a HubSpot list in Edit first.'); return; } await act(el, async () => { const r = await fn('hubspot', { action: 'build_audience', campaign_id: c.id }); await loadTable('campaigns'); UI.campRec = null; renderView(); toast(r.counts.queued + ' can be emailed, ' + r.counts.excluded + ' left out.'); }); },
  exportAudience: el => exportAudience(el, el.dataset.id),
  sendCampaign: () => toast('Choose a sending method in Admin > Integrations first.'),
  /* Team and pay */
  openPerson: el => personSheet(el.dataset.id),
  addCoach: async el => { const t = val('coach'); if (!t) return; await act(el, async () => { await ins('coaching', { user_id: el.dataset.id, by_id: S.me.id, text: t.slice(0, 2000) }); personSheet(el.dataset.id); toast('Note saved.'); }); },
  openPay: el => paySheet(el.dataset.id),
  paySetter: (el, e) => { e.stopPropagation(); payConfirm([el.dataset.id]); },
  payAll: () => payConfirm(D('profiles').filter(u => inScope(u.id)).map(u => u.id)),
  confirmPay: el => confirmPay(el),
  /* Money */
  draftInvoice: el => draftInvoice(el, el.dataset.id),
  openInvoice: el => invoiceSheet(el.dataset.id),
  invStatus: async el => { const i = byId('invoices', el.dataset.id), v = el.dataset.v; await act(el, async () => { await updRow('invoices', i.id, { status: v }); renderAll(); invoiceSheet(i.id); toast(v === 'paid' ? 'Paid. Setter pay for these calls is now ready.' : 'Marked as sent. Due in 14 days.'); }); },
  delInvoice: async el => { await act(el, async () => { await delRow('invoices', el.dataset.id); await loadTable('bookings'); closeSheet(); renderAll(); }); },
  /* Compliance */
  addSuppression: () => openSheet(sheet('Add to the do-not-contact list', 'Nobody will call or email it again', '<div class="form">' + field('Kind', '<select class="field" data-k="su_kind">' + opt('phone', 'Phone number') + opt('email', 'Email address') + opt('domain', 'Whole email domain') + '</select>') + field('Number, email or domain', '<input class="field" data-k="su_val" autofocus>') + field('Firm (optional)', '<input class="field" data-k="su_firm">') + field('Reason', '<input class="field" data-k="su_reason" value="Asked not to be contacted">') + '</div>', '<button class="btn" data-act="close">Cancel</button><button class="btn primary" data-act="saveSuppression">Add</button>'), { label: 'Do-not-contact' }),
  saveSuppression: async el => { const kind = val('su_kind'); let v = val('su_val'); if (!v) return; v = kind === 'phone' ? digits(v) : v.toLowerCase().replace(/^@/, ''); if (kind === 'phone' && v.length < 10) { toast('That number looks too short.'); return; } await act(el, async () => { await ins('suppression', { kind, value: v, reason: val('su_reason') || null, firm: val('su_firm') || null, source: 'manual', by_id: S.me.id }); closeSheet(); renderAll(); }); },
  unsuppress: async el => { await act(el, async () => { await delRow('suppression', el.dataset.id); renderAll(); }); },
  addScreening: () => openSheet(sheet('Record a TPS/CTPS screening', 'After you’ve screened a HubSpot calling list', '<div class="form lookup">' + field('HubSpot list', '<input class="field" type="search" data-k="sc_list" data-input="scList" placeholder="Search your HubSpot lists, or type a name" autocomplete="off">') + '<div data-k="sc_lists"></div><div class="row">' + field('Screened on', '<input class="field" type="date" data-k="sc_date" value="' + dayKey(now()) + '">') + field('Records screened', '<input class="field" type="number" min="0" data-k="sc_count">') + '</div>' + field('Note', '<input class="field" data-k="sc_note" placeholder="For example: 12 numbers removed">') + '</div>', '<button class="btn" data-act="close">Cancel</button><button class="btn primary" data-act="saveScreening">Save</button>'), { label: 'Screening' }),
  pickScreenList: el => { const l = (UI.listResults || [])[Number(el.dataset.i)]; if (!l) return; UI.scList = l; $('[data-k="sc_list"]').value = l.name; if (l.size != null) $('[data-k="sc_count"]').value = l.size; $('[data-k="sc_lists"]').innerHTML = ''; },
  saveScreening: async el => { const name = val('sc_list'); if (!name) { toast('Name the list.'); return; } await act(el, async () => { await ins('screenings', { list_id: UI.scList && UI.scList.name === name ? UI.scList.id : null, list_name: name, screened_at: val('sc_date') || dayKey(now()), records: Number(val('sc_count')) || null, note: val('sc_note') || null, by_id: S.me.id }); UI.scList = null; closeSheet(); renderAll(); }); },
  /* Playbook */
  editSection: el => sectionSheet(el.dataset.id),
  saveSection: async el => { const t = val('sec_title'), b = val('sec_body'); if (!t) { toast('Add a title.'); return; } await act(el, async () => { if (el.dataset.id) await updRow('playbook', el.dataset.id, { title: t, body: b }); else await ins('playbook', { title: t, body: b, sort: D('playbook').length + 1 }); closeSheet(); renderAll(); }); },
  delSection: async el => { await act(el, async () => { await delRow('playbook', el.dataset.id); closeSheet(); renderAll(); }); },
  /* Admin */
  inviteUser: () => inviteSheet(),
  doInvite: async el => { const email = val('iv_email').toLowerCase(), name = val('iv_name'); if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { toast('Add their name and work email.'); return; } await act(el, async () => { const r = await fn('admin', { action: 'invite', name, email, role: val('iv_role'), title: val('iv_title'), team_lead: val('iv_lead') || null, target_dials: Number(val('iv_target')) || 80 }); await loadTable('profiles'); renderAll(); linkSheet({ name, email }, r.link); }); },
  openUser: el => userSheet(el.dataset.id),
  saveUser: el => saveUser(el, el.dataset.id),
  sendLink: async el => { const u = byId('profiles', el.dataset.id); await act(el, async () => { const r = await fn('admin', { action: 'link', user_id: u.id }); linkSheet(u, r.link); }); },
  copyLink: () => copyText($('[data-k="signlink"]')),
  setActive: async el => { const u = byId('profiles', el.dataset.id), on = el.dataset.v === '1'; await act(el, async () => { await fn('admin', { action: 'set_active', user_id: u.id, active: on }); await loadTable('profiles'); closeSheet(); renderAll(); toast(u.name + (on ? ' can sign in again.' : ' is switched off and signed out.')); }); },
  removeUser: async el => { const u = byId('profiles', el.dataset.id); await act(el, async () => { await fn('admin', { action: 'delete', user_id: u.id }); await loadTable('profiles'); closeSheet(); renderAll(); toast(u.name + ' removed.'); }); },
  saveHubspotKey: async el => { const key = val('hs_key'); if (!key) { toast('Paste the service key first.'); return; } await act(el, async () => { const r = await fn('admin', { action: 'set_hubspot_key', key }); await loadTable('sync_state'); renderAll(); toast('HubSpot connected' + (r.portal_id ? ' (account ' + r.portal_id + ')' : '') + '. Running the first sync…'); const s = await fn('hubspot', { action: 'sync' }); await Promise.all([loadTable('sync_state'), loadStats(), loadTable('hs_owners'), loadTable('profiles'), loadTable('hs_deals')]); renderAll(); toast(s.ok ? 'First sync done: ' + s.calls + ' calls.' + (s.more ? ' More will follow on the next sync.' : '') : 'Sync problem: ' + s.error); }); },
  disconnectHubspot: async el => { await act(el, async () => { await fn('admin', { action: 'set_hubspot_key', key: '' }); toast('HubSpot disconnected. The data already synced stays.'); }); },
  saveOwners: async el => { const pairs = $$('[data-owner-for]').map(s => [s.dataset.ownerFor, s.value || null]); const used = pairs.map(p => p[1]).filter(Boolean); if (new Set(used).size !== used.length) { toast('Each HubSpot user can only be linked to one person.'); return; } await act(el, async () => { for (const [id] of pairs) if (byId('profiles', id).hubspot_owner_id) await updRow('profiles', id, { hubspot_owner_id: null }); for (const [id, o] of pairs) if (o) await updRow('profiles', id, { hubspot_owner_id: o }); await Promise.all([loadTable('profiles'), loadStats()]); renderAll(); toast('Links saved.'); }); },
  loadOutcomes: el => loadOutcomes(el),
  saveOutcomes: async el => { const map = {}; $$('[data-disp]').forEach(s => { map[s.dataset.disp] = { category: s.value, label: s.dataset.label }; }); await act(el, async () => { await saveSettingsPatch({ dispositions: map }); const n = await run(sb.rpc('recompute_call_categories')); await loadStats(); UI.outcomes = null; UI.calls.key = ''; renderAll(); toast('Saved. ' + n + ' calls recounted.'); }); },
  perm: async el => { const r = el.dataset.role, p = el.dataset.perm; const perms = clone(settings().perms || {}); const set = new Set(perms[r] || []); if (el.checked) set.add(p); else set.delete(p); perms[r] = Array.from(set); try { await saveSettingsPatch({ perms }); renderChrome(); toast(ROLES[r].label + (el.checked ? ' can now ' : ' can no longer ') + (PERM_LIST.find(x => x[0] === p) || [0, p])[1].toLowerCase() + '.'); } catch (e) { toast(e.message); el.checked = !el.checked; } },
  saveSettings: el => saveSettings(el),
  reloadAudit: async () => { await loadAudit(); renderView(); },
  exportJson: () => { const data = { exported: new Date().toISOString(), settings: settings() }; TABLES.concat(['audit']).forEach(t => { data[t] = D(t); }); download('kestrel-export-' + dayKey(now()) + '.json', JSON.stringify(data, null, 1), 'application/json'); },
  exportCsv: () => { const t = val('ex_table'); download('kestrel-' + t + '-' + dayKey(now()) + '.csv', toCsv(D(t)), 'text/csv'); }
};
function copyText(el) {
  if (!el) return; const text = el.value != null ? el.value : el.textContent;
  try { navigator.clipboard.writeText(text).then(() => toast('Copied.'), () => { selectEl(el); toast('Press Ctrl+C or ⌘C to copy.'); }); } catch (e) { selectEl(el); toast('Press Ctrl+C or ⌘C to copy.'); }
}
async function doChangeEmail(btn) {
  const email = val('ce_email').toLowerCase(), pw = ($('[data-k="ce_pw"]') || {}).value || '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { toast('Enter a valid email address.'); return; }
  if (!pw) { toast('Enter your current password.'); return; }
  await act(btn, async () => { await fn('admin', { action: 'set_email', user_id: S.me.id, email, password: pw }); await loadTable('profiles'); S.me = byId('profiles', S.me.id) || S.me; closeSheet(); renderAll(); toast('Done. Sign in with ' + email + ' from now on.'); });
}
function selectEl(el) { if (el.select) { el.focus(); el.select(); } else { const r = document.createRange(); r.selectNodeContents(el); const s = getSelection(); s.removeAllRanges(); s.addRange(r); } }

const CHG = {
  bkClient: v => { UI.f.bkClient = v; },
  cPerson: v => { UI.f.cPerson = v; }, cCat: v => { UI.f.cCat = v; },
  pipe: v => { UI.f.pipe = v; },
  auditUser: v => { UI.f.auditUser = v; }
};
const INP = {
  cq: v => { UI.f.cq = v; return true; },
  bkFind: v => { bookingLookup(v); return false; },
  listFind: v => { listLookup(v); return false; },
  scList: v => { if (v.trim().length < 2) return false; clearTimeout(listTimer); listTimer = setTimeout(async () => { const box = $('[data-k="sc_lists"]'); if (!box) return; try { const r = await fn('hubspot', { action: 'lists', query: v.trim() }); UI.listResults = r.lists || []; box.innerHTML = UI.listResults.length ? '<div class="list">' + UI.listResults.slice(0, 8).map((l, i) => '<button class="li li-btn" data-act="pickScreenList" data-i="' + i + '"><span class="grow"><span class="t">' + esc(l.name) + '</span><span class="s">' + (l.size != null ? esc(l.size) + ' contacts' : '') + '</span></span></button>').join('') + '</div>' : ''; } catch (e) { box.innerHTML = '<p class="s">' + esc(e.message) + '</p>'; } }, 350); return false; }
};

/* ---------- Events ---------- */
document.addEventListener('click', e => {
  if (popEl && !popEl.contains(e.target) && !e.target.closest('[data-act="whoMenu"],[data-act="moreMenu"]')) closePop();
  const el = e.target.closest('[data-act]'); if (!el) return;
  const f = ACT[el.dataset.act]; if (!f) return;
  if (el.tagName === 'A' && !['openClient', 'goAlert', 'goIntegrations'].includes(el.dataset.act)) e.preventDefault();
  if (el.tagName === 'A' && el.dataset.act === 'goIntegrations') e.preventDefault();
  f(el, e);
});
document.addEventListener('change', e => {
  const el = e.target.closest('[data-change]'); if (!el) return;
  const f = CHG[el.dataset.change]; if (!f) return;
  f(el.value, el); renderView();
});
let inputTimer = 0;
document.addEventListener('input', e => {
  const t = e.target, n = t.dataset && t.dataset.input; if (!n || !INP[n]) return;
  if (INP[n](t.value)) { clearTimeout(inputTimer); inputTimer = setTimeout(renderView, 250); }
});
document.addEventListener('submit', e => {
  const f = e.target.closest('[data-form]'); if (!f) return; e.preventDefault();
  const btn = f.querySelector('[type="submit"]'), k = f.dataset.form;
  ({ signin: doSignin, setup: doSetup, setPassword: doSetPassword, changePw: doChangePw, changeEmail: doChangeEmail }[k] || (() => {}))(btn);
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { if (popEl) closePop(); else closeSheet(); return; }
  if (!$('#sheet').hidden && e.key === 'Tab') { const f = $$('#sheet button, #sheet input, #sheet select, #sheet textarea, #sheet a[href]').filter(x => !x.disabled && x.offsetParent !== null); if (!f.length) return; const first = f[0], last = f[f.length - 1]; if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); } }
});
$('#scrim').addEventListener('click', closeSheet);
window.addEventListener('hashchange', () => {
  const h = location.hash.replace('#', '');
  if (TABS.some(t => t.id === h) && UI.route !== h) { UI.route = h; if (h !== 'clients') UI.client = null; if (h !== 'campaigns') UI.campaign = null; window.scrollTo(0, 0); }
  closePop(); closeSheet(); renderAll();
});
let rsT = 0;
window.addEventListener('resize', () => { clearTimeout(rsT); rsT = setTimeout(() => { fitTabs(); drawCharts(); closePop(); }, 120); });
setInterval(() => { if (!S.gate && $('#sheet').hidden && !/INPUT|TEXTAREA|SELECT/.test((document.activeElement || {}).tagName || '')) renderView(); }, 60000);
// Refresh call stats every few minutes so dashboards keep up with HubSpot between syncs.
setInterval(() => { if (!S.gate && S.me) loadStats().then(() => { if ($('#sheet').hidden) renderView(); }); }, 5 * 60000);

/* ---------- Admin ---------- */
VIEWS.admin = () => {
  const cur = UI.sub.admin || 'accounts';
  const segs = [['accounts', 'Accounts'], ['integrations', 'Integrations'], ['clearance', 'Clearance'], ['settings', 'Settings'], ['audit', 'Audit log'], ['data', 'Data']];
  const body = { accounts: adminAccounts, integrations: adminIntegrations, clearance: adminClearance, settings: adminSettings, audit: adminAudit, data: adminData }[cur] || adminAccounts;
  return head('Admin', 'Accounts and sign-in links, HubSpot and email connections, who can see and do what, prices and pay, the audit log and your data.', cur === 'accounts' && can('users.manage') ? '<button class="btn primary" data-act="inviteUser">' + icon('plus') + 'Invite a person</button>' : '') +
    '<div class="toolbar">' + seg('admin', segs, cur) + '</div>' + body();
};
function signinPill(u) {
  if (!u.active) return '<span class="pill">Switched off</span>';
  if (u.last_sign_in_at) return '<span class="pill g">Signed in ' + esc(ago(u.last_sign_in_at)) + '</span>';
  return '<span class="pill w">Invited ' + esc(u.invited_at ? ago(u.invited_at) : '') + '</span>';
}
function adminAccounts() {
  const order = { admin: 0, manager: 1, lead: 2, rep: 3 };
  const users = D('profiles').slice().sort((a, b) => (!a.active) - (!b.active) || order[a.role] - order[b.role] || a.name.localeCompare(b.name));
  const rows = users.map(u => '<tr class="click" data-act="openUser" data-id="' + esc(u.id) + '"' + (u.active ? '' : ' style="opacity:.55"') + '><td data-l="Person"><span style="display:inline-flex;gap:10px;align-items:center">' + avatar(u, 32) + '<span><span class="strong">' + esc(u.name) + (u.id === S.me.id ? ' <span class="muted">(you)</span>' : '') + '</span><div class="s muted">' + esc(u.email) + '</div></span></span></td><td data-l="Role"><span class="pill" style="border-color:' + ROLES[u.role].colour + '66;color:' + ROLES[u.role].colour + '">' + esc(ROLES[u.role].label) + '</span></td><td data-l="Team leader">' + (u.team_lead ? esc(userName(u.team_lead)) : '<span class="muted">—</span>') + '</td><td data-l="HubSpot">' + (u.hubspot_owner_id ? '<span class="pill g">Linked</span>' : '<span class="pill w">Not linked</span>') + '</td><td data-l="Sign-in">' + signinPill(u) + '</td><td class="r">' + (u.id !== S.me.id && u.active ? '<button class="btn sm" data-act="previewAs" data-id="' + esc(u.id) + '">' + icon('eye') + 'Preview</button>' : '') + '</td></tr>').join('');
  return '<div class="grid g21"><section class="card glass flush"><div class="scroll"><table class="tbl stack"><thead><tr><th>Person</th><th>Role</th><th>Team leader</th><th>HubSpot</th><th>Sign-in</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div></section><div>' +
    card('Giving someone access', 'Everyone signs in with their own email and password', '<ol class="plain num-list"><li>Invite them here with their work email and role.</li><li>Send them the one-time sign-in link you’re shown. It works for 24 hours.</li><li>They open it and choose their own password. From then on they sign in with their email and password.</li><li>Link them to their HubSpot user in Integrations so their Trellus calls count.</li></ol><p class="muted mt" style="font-size:13px">Lost password? Open their account and send a new sign-in link. Leaving? Switch the account off; their history stays.</p>') +
    card('Roles', '', '<div class="list">' + ['rep', 'lead', 'manager', 'admin'].map(r => '<div class="li"><span class="dot" style="color:' + ROLES[r].colour + '"></span><span class="grow"><span class="t">' + esc(ROLES[r].label) + '</span><span class="s">' + esc({ rep: 'Their own calls, bookings, earnings and the playbook.', lead: 'Plus their team: quality checks, call reviews, coaching and the pipeline.', manager: 'Everything in operations: clients, campaigns, money, reports and compliance.', admin: 'Everything, plus accounts, integrations, clearance, settings, pay runs and data.' }[r]) + '</span></span><span class="muted">' + D('profiles').filter(u => u.role === r && u.active).length + '</span></div>').join('') + '</div>', '', 'mt') + boardCard() + '</div></div>';
}
function inviteSheet() {
  const leads = D('profiles').filter(l => l.role === 'lead' && l.active);
  openSheet(sheet('Invite a person', 'They get their own sign-in', '<div class="form"><div class="row">' + field('Name', '<input class="field" data-k="iv_name" autofocus>') + field('Work email', '<input class="field" type="email" data-k="iv_email">') + '</div><div class="row">' + field('Role', '<select class="field" data-k="iv_role">' + ['rep', 'lead', 'manager', 'admin'].map(r => opt(r, ROLES[r].label, 'rep')).join('') + '</select>') + field('Job title', '<input class="field" data-k="iv_title" placeholder="For example: Setter">') + '</div><div class="row">' + field('Team leader (for reps)', '<select class="field" data-k="iv_lead">' + opt('', 'None') + leads.map(l => opt(l.id, l.name)).join('') + '</select>') + field('Daily dial target', '<input class="field" type="number" min="0" data-k="iv_target" value="' + esc(TGT().dials) + '">') + '</div></div>', '<button class="btn" data-act="close">Cancel</button><button class="btn primary" data-act="doInvite">' + icon('check') + 'Create account and sign-in link</button>'), { label: 'Invite' });
}
function linkSheet(u, link) {
  openSheet(sheet('Sign-in link for ' + u.name, 'Works once, for 24 hours', '<div class="code" data-k="signlink">' + esc(link) + '</div><div class="actions mt"><button class="btn primary" data-act="copyLink">' + icon('copy') + 'Copy the link</button></div><h3 class="mt-l">Send ' + esc(firstName(u.name)) + '</h3><ol class="plain num-list"><li>This link, by WhatsApp, text or email.</li><li>Their sign-in email: <b>' + esc(u.email) + '</b></li></ol><p class="muted mt">They open it, choose their own password and they’re in with their role’s clearance. If it expires, open their account and send a new one.</p>', '<button class="btn" data-act="close">Done</button>'), { label: 'Sign-in link' });
}
function userSheet(id) {
  const u = byId('profiles', id); if (!u) return;
  UI.sheet = { kind: 'user', id };
  const leads = D('profiles').filter(l => l.role === 'lead' && l.active && l.id !== id);
  const self = u.id === S.me.id, edit = can('users.manage');
  const owners = D('hs_owners').filter(o => !o.archived);
  const body = '<div class="form"><div class="row">' + field('Name', '<input class="field" data-k="u_name" value="' + esc(u.name) + '"' + (edit ? '' : ' disabled') + '>') + field('Work email (sign-in)', '<input class="field" value="' + esc(u.email) + '" disabled>') + '</div>' +
    '<div class="row">' + field('Role', '<select class="field" data-k="u_role"' + (self || u.is_owner || !edit ? ' disabled' : '') + '>' + ['rep', 'lead', 'manager', 'admin'].map(r => opt(r, ROLES[r].label, u.role)).join('') + '</select>') + field('Job title', '<input class="field" data-k="u_title" value="' + esc(u.title || '') + '"' + (edit ? '' : ' disabled') + '>') + '</div>' +
    '<div class="row">' + field('Team leader (for reps)', '<select class="field" data-k="u_lead"' + (edit ? '' : ' disabled') + '>' + opt('', 'None', u.team_lead || '') + leads.map(l => opt(l.id, l.name, u.team_lead || '')).join('') + '</select>') + field('Daily dial target', '<input class="field" type="number" min="0" data-k="u_target" value="' + esc(u.target_dials) + '"' + (edit ? '' : ' disabled') + '>') + '</div>' +
    field('HubSpot user (whose Trellus calls are theirs)', '<select class="field" data-k="u_owner"' + (edit ? '' : ' disabled') + '>' + opt('', owners.length ? 'Not linked' : 'Connect HubSpot first', u.hubspot_owner_id || '') + owners.map(o => opt(o.id, [o.first_name, o.last_name].filter(Boolean).join(' ') + ' · ' + (o.email || o.id), u.hubspot_owner_id || '')).join('') + '</select>') + '</div>' +
    '<h3 class="mt-l">Sign-in</h3><p>' + signinPill(u) + (u.activated_at ? ' <span class="muted">Password set ' + esc(fDate(u.activated_at)) + '</span>' : '') + '</p>' +
    (edit && (!u.is_owner || self) ? '<p class="muted" style="font-size:13px">A new link lets them choose a new password. Use it for first sign-in, a forgotten password or a new device.</p><div class="actions"><button class="btn sm" data-act="sendLink" data-id="' + esc(u.id) + '">' + icon('key') + 'Create a sign-in link</button>' + (!self && !u.is_owner ? '<button class="btn sm" data-act="adminEmail" data-id="' + esc(u.id) + '">' + icon('mail') + 'Change sign-in email</button>' : '') + (!self && !u.is_owner ? '<button class="btn sm' + (u.active ? ' danger' : '') + '" data-act="setActive" data-id="' + esc(u.id) + '" data-v="' + (u.active ? '0' : '1') + '">' + (u.active ? 'Switch account off' : 'Switch account on') + '</button>' : '') + '</div>' : '') +
    '<h3 class="mt-l">Clearance</h3><p class="muted">' + esc(ROLES[u.role].label) + ': ' + TABS.filter(t => u.role === 'admin' || permsFor(u.role).has('tab.' + t.id)).map(t => t.label).join(', ') + '.</p>';
  let foot = '';
  if (edit && !self && !u.is_owner) foot += '<button class="btn danger ghost" data-act="removeUser" data-id="' + esc(u.id) + '">Remove</button>';
  foot += '<span style="flex:1"></span>';
  if (!self && u.active && can('preview.as', S.me)) foot += '<button class="btn" data-act="previewAs" data-id="' + esc(u.id) + '">' + icon('eye') + 'Preview as</button>';
  foot += edit ? '<button class="btn primary" data-act="saveUser" data-id="' + esc(u.id) + '">' + icon('check') + 'Save</button>' : '<button class="btn" data-act="close">Close</button>';
  openSheet(sheet(u.name, esc(ROLES[u.role].label) + (u.is_owner ? ' · Owner' : ''), body, foot), { label: 'Account' });
}
async function saveUser(btn, id) {
  const u = byId('profiles', id);
  const v = k => { const el = $('[data-k="' + k + '"]'); return el ? el.value.trim() : null; };
  if (!v('u_name')) { toast('Add their name.'); return; }
  const role = u.is_owner || u.id === S.me.id ? u.role : v('u_role');
  const owner = v('u_owner') || null;
  if (owner && D('profiles').some(p => p.id !== id && p.hubspot_owner_id === owner)) { toast('That HubSpot user is already linked to someone else.'); return; }
  await act(btn, async () => {
    await updRow('profiles', id, { name: v('u_name'), role, title: v('u_title') || null, team_lead: role === 'rep' ? (v('u_lead') || null) : null, target_dials: Number(v('u_target')) || 0, hubspot_owner_id: owner });
    closeSheet(); renderAll(); toast('Saved.');
  });
}

function adminIntegrations() {
  const st = syncState(), r = st.last_result || {};
  const connected = !!(st.portal_id || st.connected_at);
  const people = D('profiles').filter(p => p.active), owners = D('hs_owners').filter(o => !o.archived);
  const disp = settings().dispositions || {};
  const hs = card('HubSpot', connected ? 'Connected' + (st.portal_id ? ' to account ' + esc(st.portal_id) : '') : 'Not connected', (connected ? '<dl class="kv"><dt>Last sync</dt><dd>' + (st.last_run ? esc(fDT(st.last_run)) + ' (' + esc(ago(st.last_run)) + ')' : 'Not yet') + '</dd><dt>Result</dt><dd>' + (st.error ? '<span class="down">' + esc(st.error) + '</span>' : r.calls != null ? esc(r.calls + ' calls, ' + r.contacts + ' new contacts, ' + r.deals + ' deals, ' + r.owners + ' HubSpot users') : '—') + '</dd><dt>Schedule</dt><dd>Every 10 minutes</dd></dl><div class="actions mt"><button class="btn primary" data-act="syncNow">' + icon('sync') + 'Sync now</button></div>' : '<p class="muted">Calls logged by Trellus, your contacts and your deals come in from HubSpot. Create a service key and paste it below.</p>') +
    '<details class="mt"' + (connected ? '' : ' open') + '><summary>' + (connected ? 'Change the key' : 'How to create the key') + '</summary><ol class="plain num-list"><li>In HubSpot, go to <b>Development</b> &gt; <b>Keys</b> &gt; <b>Service keys</b> and click <b>Create service key</b>.</li><li>Name it “Kestrel Command” and add these scopes: <code>crm.objects.contacts.read</code>, <code>crm.objects.companies.read</code>, <code>crm.objects.deals.read</code>, <code>crm.objects.owners.read</code>, <code>crm.lists.read</code>.</li><li>Create it, click <b>Show</b>, copy the key and paste it here. It’s stored on the server and never shown again.</li></ol><div class="form mt">' + field('HubSpot service key', '<input class="field mono" type="password" data-k="hs_key" autocomplete="off" placeholder="Paste the key">') + '<div class="actions"><button class="btn primary" data-act="saveHubspotKey">Test and save</button>' + (connected ? '<button class="btn ghost danger" data-act="disconnectHubspot">Disconnect</button>' : '') + '</div></div></details>');
  const map = card('Who is who in HubSpot', 'Calls count for the person whose HubSpot user logged them. Matching work emails link automatically.', owners.length ? '<div class="scroll"><table class="tbl"><thead><tr><th>Person</th><th>HubSpot user</th></tr></thead><tbody>' + people.map(p => '<tr><td>' + esc(p.name) + ' <span class="muted">' + esc(ROLES[p.role].short) + '</span></td><td><select class="field" data-owner-for="' + esc(p.id) + '">' + opt('', 'Not linked', p.hubspot_owner_id || '') + owners.map(o => opt(o.id, [o.first_name, o.last_name].filter(Boolean).join(' ') + ' · ' + (o.email || o.id), p.hubspot_owner_id || '')).join('') + '</select></td></tr>').join('') + '</tbody></table></div><div class="actions mt"><button class="btn" data-act="saveOwners">Save links</button></div>' : '<p class="muted">Appears after the first sync.</p>', '', 'mt');
  const outcomes = card('Call outcomes', 'How each HubSpot call outcome (including Trellus dispositions) counts in Kestrel', (UI.outcomes ? '<div class="scroll"><table class="tbl"><thead><tr><th>HubSpot outcome</th><th class="r">Calls</th><th>Counts as</th></tr></thead><tbody>' + UI.outcomes.map(o => '<tr><td>' + esc(o.label) + '<div class="s muted mono">' + esc(o.id) + '</div></td><td class="r">' + (o.count || 0) + '</td><td><select class="field" data-disp="' + esc(o.id) + '" data-label="' + esc(o.label) + '">' + CATEGORIES.map(c => opt(c[0], c[1], o.category)).join('') + '</select></td></tr>').join('') + '</tbody></table></div><div class="actions mt"><button class="btn primary" data-act="saveOutcomes">Save and recount calls</button></div>' : '<p class="muted">' + Object.keys(disp).length + ' outcomes mapped. Load the list from HubSpot to review them. Make sure Trellus has an outcome for “Do not call” so those numbers go on the do-not-contact list.</p><div class="actions mt"><button class="btn" data-act="loadOutcomes"' + (connected ? '' : ' disabled') + '>Load outcomes from HubSpot</button></div>'), '', 'mt');
  const th = trellusHealth();
  const trellus = card('Trellus', 'Dialling, outcomes, summaries, recordings and transcripts', '<p class="muted">Trellus runs in each setter’s Chrome and logs every call into HubSpot. Kestrel reads those calls every 10 minutes: they count towards each person’s numbers, show their summary, recording and transcript, and calls logged as a meeting become bookings ready to finish.</p>' +
    (th ? '<dl class="kv"><dt>Calls in the last 7 days</dt><dd>' + th.calls + '</dd><dt>With a recording</dt><dd>' + th.rec + (th.calls ? ' (' + pct(th.rec, th.calls) + '%)' : '') + '</dd><dt>With Trellus notes</dt><dd>' + th.notes + (th.calls ? ' (' + pct(th.notes, th.calls) + '%)' : '') + '</dd><dt>Logged as a meeting</dt><dd>' + th.meetings + '</dd></dl>' + (th.calls && !th.rec ? '<p class="s"><span class="down">No recordings are coming through.</span> Turn on the recording link in Trellus’s HubSpot logging.</p>' : '') : '<p class="s">Checking the last 7 days…</p>') +
    '<details class="mt"><summary>Set up Trellus for each setter</summary><ol class="plain num-list"><li>Install the Trellus Chrome extension, sign in and connect it to the setter’s <b>own</b> HubSpot user. Calls count for whoever’s HubSpot user logs them.</li><li>In Trellus’s logging settings, log the AI summary and the recording link, and include the transcript. Kestrel shows all three on each call.</li><li>Turn on <b>Always Confirm Disposition</b> so every call is saved with the right outcome.</li><li>Have outcomes for <b>Meeting booked</b>, <b>Interested</b> and <b>Do not call</b>, then map them under Call outcomes here. A call saved as Meeting booked shows up for the setter as a booking to finish.</li></ol></details>' +
    '<details class="mt"><summary>Direct connection to Trellus (optional)</summary><p class="s">Trellus also has its own API, for speaker-by-speaker transcripts and talk time. It needs an API key from Trellus (Settings, Integrations, API) made by someone who can see the whole team. Not connected.</p></details>', '', 'mt');
  const email = card('Email sending', (settings().email || {}).sender ? 'Connected' : 'Not chosen yet', '<p class="muted">Campaigns can be written, built and exported now. Choose how they’ll be sent and it gets connected here:</p><ul class="plain"><li><b>Instantly</b>: sends from warmed-up inboxes and handles warm-up and inbox rotation. Paid.</li><li><b>Your own inboxes</b>: Google Workspace or Outlook mailboxes, sent from here in small daily batches.</li><li><b>HubSpot sequences</b>: sending happens in HubSpot; results show here.</li></ul>', '', 'mt');
  return '<div class="grid g2 cols-start"><div class="col-stack">' + hs + trellus + '</div><div class="col-stack">' + map + outcomes + email + '</div></div>';
}
/* How much of the Trellus detail is reaching Kestrel through HubSpot, over the last 7 days. */
const thCache = { key: '', v: null };
function trellusHealth() {
  const key = S.loadedAt + ':' + (syncState().last_ok || '');
  if (thCache.key !== key) {
    thCache.key = key;
    const since = iso(now() - 7 * DAY), q = () => sb.from('calls_feed').select('id', { count: 'exact', head: true }).gte('ts', since);
    Promise.all([q(), q().not('recording_url', 'is', null), q().not('body', 'is', null), q().eq('category', 'meeting')]).then(rs => {
      if (rs.some(r => r.error)) return;
      thCache.v = { calls: rs[0].count || 0, rec: rs[1].count || 0, notes: rs[2].count || 0, meetings: rs[3].count || 0 };
      if (UI.route === 'admin' && UI.sub.admin === 'integrations' && $('#sheet').hidden) renderView();
    });
  }
  return thCache.v;
}
async function loadOutcomes(btn) {
  await act(btn, async () => {
    const r = await fn('hubspot', { action: 'outcomes' });
    const disp = settings().dispositions || {};
    const defaults = { 'f240bbac-87c9-4f6e-bf70-924b57d47db7': 'conversation', '73a0d17f-1163-4015-bdd5-ec830791da20': 'no_answer', '9d9162e7-6cf3-4944-bf63-4dff82258764': 'no_answer', 'b2cf5968-551e-4856-9783-52b3da59a7d0': 'voicemail', 'a4c4c377-d246-4b32-a13b-75a56a4cd0ff': 'gatekeeper', '17b47fee-58de-441e-a44c-c6300d46f273': 'wrong_number' };
    const ids = new Set(Object.keys(r.labels || {}).concat(Object.keys(r.counts || {})).concat(Object.keys(disp)));
    UI.outcomes = Array.from(ids).map(id => { const label = (r.labels || {})[id] || (disp[id] || {}).label || 'Unnamed outcome'; const guess = /do.?not.?call|dnc|remove/i.test(label) ? 'do_not_call' : /meeting|booked|appointment/i.test(label) ? 'meeting' : /interest/i.test(label) && !/not/i.test(label) ? 'interested' : /not.?interested/i.test(label) ? 'not_interested' : /voicemail/i.test(label) ? 'voicemail' : /gatekeeper/i.test(label) ? 'gatekeeper' : 'other'; return { id, label, count: (r.counts || {})[id] || 0, category: (disp[id] || {}).category || defaults[id] || guess }; }).sort((a, b) => b.count - a.count);
    renderView();
  });
}

function adminClearance() {
  const edit = can('settings.edit'), roles = ['rep', 'lead', 'manager'];
  const groups = [['Sections they can open', 'tab'], ['What they can do', 'do'], ['Admin powers', 'admin'], ['Whose data they see', 'scope']];
  let rows = '';
  for (const [title, kind] of groups) {
    rows += '<tr class="grp"><th colspan="5">' + esc(title) + '</th></tr>';
    for (const [k, l] of PERM_LIST.filter(p => p[2] === kind)) rows += '<tr><td>' + esc(l) + '</td>' + roles.map(r => '<td><input type="checkbox" aria-label="' + esc(ROLES[r].label + ': ' + l) + '" data-act="perm" data-role="' + r + '" data-perm="' + k + '"' + (permsFor(r).has(k) ? ' checked' : '') + (edit && !ADMIN_ONLY.has(k) ? '' : ' disabled') + '></td>').join('') + '<td><span class="yes">' + icon('check') + '</span></td></tr>';
  }
  return card('Clearance by role', 'Changes apply to everyone in that role straight away, and the database enforces them. Admin always has everything.', '<div class="scroll"><table class="tbl matrix"><thead><tr><th>Permission</th>' + roles.map(r => '<th>' + esc(ROLES[r].label) + '</th>').join('') + '<th>Admin</th></tr></thead><tbody>' + rows + '</tbody></table></div>', '');
}
function adminSettings() {
  const s = settings(), P = s.pricing || {}, pay = s.pay || {}, G = TGT(), vat = s.vat || {}, edit = can('settings.edit');
  const num = (k, v, l) => field(l, '<input class="field" type="number" step="1" min="0" data-k="' + k + '" value="' + esc(v) + '"' + (edit ? '' : ' disabled') + '>');
  return '<div class="grid g2">' + card('Prices', 'Used for new clients and invoices', '<div class="form"><div class="row">' + num('s_pilot', P.pilot, 'Pilot price per call (£)') + num('s_cap', P.pilotCap, 'Pilot cap (calls)') + '</div><div class="row">' + num('s_dep', P.deposit, 'Pilot deposit (£)') + num('s_tools', P.toolsPerClient, 'Tools per client a month (£)') + '</div><div class="row">' + num('s_monthly', P.monthly, 'Monthly fee (£)') + num('s_per', P.perCall, 'Price per call after the pilot (£)') + '</div></div>') +
    card('Pay, targets and rules', '', '<div class="form"><div class="row">' + num('s_pay', pay.perCall, 'Pay per accepted call (£)') + num('s_bonus', pay.bonus, 'Bonus when a pilot converts (£)') + '</div><div class="row">' + num('s_dials', G.dials, 'Default daily dials') + num('s_conv', G.conversations, 'Daily conversations') + '</div><div class="row">' + num('s_bkw', G.bookingsWeek, 'Bookings a week per setter') + num('s_accept', s.acceptHours || 48, 'Hours a client has to decide') + '</div></div>') + '</div>' +
    '<div class="grid g2 mt">' + card('Tax and data', '', '<div class="form"><div class="row">' + num('s_vat', vat.threshold, 'VAT threshold (£)') + num('s_vatw', vat.warn, 'Warn me at (£)') + '</div><div class="row">' + num('s_ret', s.retentionMonths, 'Review data after (months)') + field('Plan starts', '<input class="field" type="month" data-k="s_start" value="' + esc(s.start || '2026-12') + '"' + (edit ? '' : ' disabled') + '>') + '</div>' + field('Legitimate interests statement', '<textarea class="field" data-k="s_lia" rows="3"' + (edit ? '' : ' disabled') + '>' + esc(s.lia || '') + '</textarea>') + '</div>') +
    card('Company and email', '', '<div class="form">' + field('Company name', '<input class="field" data-k="s_company" value="' + esc(s.company || 'Kestrel') + '"' + (edit ? '' : ' disabled') + '>') + field('Opt-out line added to every email', '<textarea class="field" data-k="s_footer" rows="3"' + (edit ? '' : ' disabled') + '>' + esc((s.email || {}).footer || '') + '</textarea>') + '<p class="s" style="margin:0">Keep <code>{{unsubscribe}}</code> in it: that’s where each person’s opt-out link goes.</p></div>') + '</div>' +
    (edit ? '<div class="actions mt"><button class="btn primary" data-act="saveSettings">' + icon('check') + 'Save settings</button></div>' : '');
}
async function saveSettings(btn) {
  const n = k => Number(($('[data-k="' + k + '"]') || {}).value) || 0, t = k => (($('[data-k="' + k + '"]') || {}).value || '').trim();
  const footer = t('s_footer');
  if (footer && !footer.includes('{{unsubscribe}}')) { toast('The opt-out line must include {{unsubscribe}}.'); return; }
  const s = clone(settings());
  s.pricing = Object.assign({}, s.pricing, { pilot: n('s_pilot'), pilotCap: n('s_cap'), deposit: n('s_dep'), toolsPerClient: n('s_tools'), monthly: n('s_monthly'), perCall: n('s_per') });
  s.pay = Object.assign({}, s.pay, { perCall: n('s_pay'), bonus: n('s_bonus') });
  s.targets = Object.assign({}, s.targets, { dials: n('s_dials'), conversations: n('s_conv'), bookingsWeek: n('s_bkw') });
  s.vat = Object.assign({}, s.vat, { threshold: n('s_vat'), warn: n('s_vatw') });
  s.acceptHours = n('s_accept') || 48; s.retentionMonths = n('s_ret') || 12; s.start = t('s_start') || s.start; s.lia = t('s_lia'); s.company = t('s_company') || 'Kestrel';
  s.email = Object.assign({}, s.email, { footer: footer || (s.email || {}).footer });
  await act(btn, async () => { S.settings = await run(sb.from('settings').update({ data: s }).eq('id', 1).select().single()); renderAll(); toast('Settings saved.'); });
}
async function saveSettingsPatch(patch) { const s = Object.assign(clone(settings()), patch); S.settings = await run(sb.from('settings').update({ data: s }).eq('id', 1).select().single()); }

function adminAudit() {
  const who = UI.f.auditUser || 'all';
  const list = D('audit').filter(a => who === 'all' || a.user_id === who).slice(0, 400);
  return card('Audit log', 'Who did what, newest first. Written by the database itself.', '<div class="toolbar"><select class="field" data-change="auditUser" aria-label="Person">' + opt('all', 'Everyone', who) + D('profiles').map(u => opt(u.id, u.name, who)).join('') + '</select><button class="btn sm" data-act="reloadAudit">' + icon('sync') + 'Refresh</button></div>' + (list.length ? '<div class="list">' + list.map(a => '<div class="li">' + (a.user_id ? avatar(a.user_id, 30) : '<span class="avatar" style="background:#2a2f38;color:#cbc5bb">' + icon('sync') + '</span>') + '<span class="grow"><span class="t">' + esc(a.user_id ? userName(a.user_id) : 'System') + ': ' + esc(a.action) + '</span><span class="s">' + esc(a.detail || '') + '</span></span><span class="muted num" style="font-size:12.5px">' + esc(fDT(a.at)) + '</span></div>').join('') + '</div>' : empty('Nothing recorded yet.')), '');
}
function adminData() {
  return '<div class="grid g2">' + card('Export', 'Download your data', '<p class="muted">A full copy of what you can see, as JSON, or one table as a spreadsheet file.</p><div class="actions mt"><button class="btn primary" data-act="exportJson">' + icon('down') + 'Everything (JSON)</button></div><div class="form mt">' + field('One table as CSV', '<select class="field" data-k="ex_table">' + ['bookings', 'clients', 'invoices', 'payouts', 'profiles', 'suppression', 'screenings', 'audit'].map(t => opt(t, t)).join('') + '</select>') + '<div><button class="btn" data-act="exportCsv">' + icon('down') + 'Download CSV</button></div></div>') +
    card('Where the data lives', '', '<ul class="plain"><li>Your database is on Supabase, in the region you chose when creating the project.</li><li>Contacts, companies and deals stay in HubSpot. Kestrel keeps a copy of the calls and the contacts on them, so the screens load fast.</li><li>Back-ups: Supabase keeps daily back-ups on paid plans. Export here regularly on the free plan.</li></ul>') + '</div>';
}
function download(name, text, type) {
  const blob = new Blob([text], { type }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
function toCsv(rows) {
  if (!rows.length) return '';
  const cols = Object.keys(rows[0]);
  const cell = v => { v = v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v); if (/^[=+\-@]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; };
  return [cols.join(',')].concat(rows.map(r => cols.map(c => cell(r[c])).join(','))).join('\r\n');
}

/* ---------- Email campaigns ---------- */
const CAMP_PILL = { draft: ['Draft', ''], built: ['Audience built', 'b'], ready: ['Ready to send', 'o'], sending: ['Sending', 'v'], paused: ['Paused', 'w'], done: ['Finished', 'g'] };
const MERGE = [['{{first_name}}', 'First name'], ['{{company}}', 'Company'], ['{{job_title}}', 'Job title'], ['{{sender_name}}', 'Your name']];
function fillMerge(text, r) {
  return String(text || '').replace(/\{\{\s*first_name\s*\}\}/g, r.first_name || 'there').replace(/\{\{\s*company\s*\}\}/g, r.company || 'your firm').replace(/\{\{\s*job_title\s*\}\}/g, r.job_title || '').replace(/\{\{\s*sender_name\s*\}\}/g, firstName(S.me.name));
}
function senderName() { const s = (settings().email || {}).sender; return s ? s.label || s.type : null; }
VIEWS.campaigns = () => {
  if (UI.campaign && byId('campaigns', UI.campaign)) return campaignDetail(byId('campaigns', UI.campaign));
  UI.campaign = null;
  const list = D('campaigns').slice().sort((a, b) => T(b.updated_at) - T(a.updated_at));
  const rows = list.map(c => { const p = CAMP_PILL[c.status] || ['', '']; const k = c.counts || {}; return '<tr class="click" data-act="openCampaign" data-id="' + esc(c.id) + '"><td data-l="Campaign"><span class="strong">' + esc(c.name) + '</span><div class="s muted">' + esc(c.client_id ? 'For ' + clientName(c.client_id) : 'Kestrel’s own outreach') + '</div></td><td data-l="HubSpot list">' + esc((c.audience || {}).list_name || '—') + '</td><td data-l="Emails">' + ((c.steps || []).length) + '</td><td class="r" data-l="Can be emailed">' + (k.queued != null ? k.queued : '—') + '</td><td class="r" data-l="Left out">' + (k.excluded != null ? k.excluded : '—') + '</td><td data-l="Status"><span class="pill ' + p[1] + '">' + p[0] + '</span></td></tr>'; }).join('');
  return head('Campaigns', 'Email sequences to HubSpot lists. Every audience is checked against the rules: limited companies and LLPs only, no personal addresses, nobody on the do-not-contact list, and an opt-out in every email.', can('campaigns.edit') ? '<button class="btn primary" data-act="editCampaign">' + icon('plus') + 'New campaign</button>' : '') +
    (senderName() ? '' : '<div class="note-card glass"><b>Sending isn’t set up yet.</b> You can write campaigns, build and check audiences, and export them now. When you choose how to send (for example Instantly, your own inboxes or HubSpot), it gets connected in Admin &gt; Integrations and the Send button switches on.</div>') +
    '<section class="card glass flush">' + (rows ? '<div class="scroll"><table class="tbl stack"><thead><tr><th>Campaign</th><th>HubSpot list</th><th>Emails</th><th class="r">Can be emailed</th><th class="r">Left out</th><th>Status</th></tr></thead><tbody>' + rows + '</tbody></table></div>' : empty('No campaigns yet.')) + '</section>';
};
function campaignDetail(c) {
  const k = c.counts || {}, p = CAMP_PILL[c.status] || ['', ''];
  const steps = c.steps || [];
  const footer = String((settings().email || {}).footer || '').replace('{{unsubscribe}}', '[opt-out link]');
  const sample = (UI.campRec && UI.campRec.campaign === c.id && UI.campRec.rows.find(r => r.status === 'queued')) || { first_name: 'Jane', company: 'Ashby Accountants Ltd', job_title: 'Managing Director' };
  const reasons = Object.entries(k.reasons || {}).sort((a, b) => b[1] - a[1]);
  if (!UI.campRec || UI.campRec.campaign !== c.id || UI.campRec.built !== c.built_at) loadRecipients(c);
  const rec = UI.campRec && UI.campRec.campaign === c.id ? UI.campRec : null;
  const edit = can('campaigns.edit');
  return '<button class="btn ghost back" data-act="backCampaigns">← All campaigns</button>' +
    head(c.name, '<span class="pill ' + p[1] + '">' + p[0] + '</span> ' + esc(c.client_id ? 'For ' + clientName(c.client_id) : 'Kestrel’s own outreach') + ' · List: ' + esc((c.audience || {}).list_name || 'none picked'), (edit ? '<button class="btn" data-act="editCampaign" data-id="' + esc(c.id) + '">Edit</button><button class="btn" data-act="buildAudience" data-id="' + esc(c.id) + '">' + icon('sync') + (c.built_at ? 'Rebuild audience' : 'Build audience') + '</button>' : '') + (c.built_at && edit ? '<button class="btn" data-act="exportAudience" data-id="' + esc(c.id) + '">' + icon('down') + 'Export CSV</button>' : '') + (can('campaigns.send') ? '<button class="btn primary" data-act="sendCampaign" data-id="' + esc(c.id) + '"' + (senderName() && c.built_at ? '' : ' disabled title="Connect a sending method first"') + '>' + icon('mail') + 'Send</button>' : '')) +
    '<div class="kpis">' + kpi('In the HubSpot list', k.list != null ? String(k.list) : '—', c.built_at ? 'Built ' + ago(c.built_at) : 'Not built yet') + kpi('Can be emailed', k.queued != null ? String(k.queued) : '—', 'Passed every rule') + kpi('Left out', k.excluded != null ? String(k.excluded) : '—', 'See the reasons below') + kpi('Emails in the sequence', String(steps.length), steps.length ? 'Over ' + (Math.max(...steps.map(s => Number(s.day) || 0)) + 1) + ' days' : 'Add at least one') + '</div>' +
    '<div class="grid g21">' + card('The sequence', 'Previewed for ' + esc(sample.first_name || 'a recipient') + ' at ' + esc(sample.company || 'a firm'), steps.length ? steps.map((s, i) => '<div class="email-prev"><div class="ep-head"><span class="pill">Day ' + (Number(s.day) || 0) + '</span><b>' + esc(fillMerge(s.subject, sample)) + '</b></div><div class="prose pre">' + esc(fillMerge(s.body, sample)) + '\n\n' + esc(footer) + '</div></div>').join('') : empty('No emails yet. Use Edit to write them.')) +
    card('Why people were left out', 'UK rules for business email without consent', reasons.length ? hbars(reasons.map(([r, n]) => ({ l: r, v: n, c: 'b' }))) : '<p class="muted">' + (c.built_at ? 'Nobody was left out.' : 'Build the audience to check it.') + '</p>') + '</div>' +
    card('Recipients', rec ? rec.total + ' in total' : 'Loading…', rec && rec.rows.length ? '<div class="toolbar">' + seg('recStatus', [['all', 'All'], ['queued', 'Can be emailed'], ['excluded', 'Left out'], ['unsubscribed', 'Opted out']], UI.sub.recStatus || 'all') + '</div><div class="scroll"><table class="tbl stack"><thead><tr><th>Email</th><th>Name</th><th>Company</th><th>Status</th></tr></thead><tbody>' + rec.rows.filter(r => (UI.sub.recStatus || 'all') === 'all' || r.status === UI.sub.recStatus).slice(0, 200).map(r => '<tr><td data-l="Email">' + esc(r.email.endsWith('@invalid') ? '—' : r.email) + '</td><td data-l="Name">' + esc([r.first_name, r.last_name].filter(Boolean).join(' ')) + '</td><td data-l="Company">' + esc(r.company || '—') + '</td><td data-l="Status">' + (r.status === 'queued' ? '<span class="pill g">Can be emailed</span>' : r.status === 'excluded' ? '<span class="pill w" title="' + esc(r.reason) + '">' + esc(r.reason || 'Left out') + '</span>' : '<span class="pill">' + esc(r.status) + '</span>') + '</td></tr>').join('') + '</tbody></table></div>' + (rec.total > 200 ? '<p class="s mt">Showing the first 200. Export the CSV for the full list.</p>' : '') : empty(c.built_at ? 'Nobody in this list.' : 'Build the audience to see who’s in it.'), '', 'mt');
}
async function loadRecipients(c) {
  UI.campRec = { campaign: c.id, built: c.built_at, rows: [], total: 0 };
  if (!c.built_at) return;
  const r = await sb.from('campaign_recipients').select('*', { count: 'exact' }).eq('campaign_id', c.id).order('status').order('company').limit(500);
  if (r.error) { toast(friendly(r.error)); return; }
  UI.campRec = { campaign: c.id, built: c.built_at, rows: r.data, total: r.count || r.data.length };
  if (UI.route === 'campaigns') renderView();
}
function campaignSheet(id) {
  const c = id ? byId('campaigns', id) : null;
  UI.sheet = { kind: 'campaign', id };
  UI.campDraft = clone(c ? { steps: c.steps || [], audience: c.audience || {} } : { steps: [{ day: 0, subject: 'Quick question, {{first_name}}', body: 'Hi {{first_name}},\n\nHow do most of your new clients find {{company}} today?\n\nWe book qualified sales calls for firms like yours, and you only pay for the calls that qualify.\n\nWorth a 20-minute chat?\n\n{{sender_name}}' }, { day: 4, subject: 'Re: Quick question, {{first_name}}', body: 'Hi {{first_name}}, a short follow-up. The pilot is capped at 10 calls and you only pay for the ones you accept. Shall I send over how it works?\n\n{{sender_name}}' }], audience: {} });
  openSheet(sheet(c ? 'Edit ' + c.name : 'New campaign', 'Write the emails and pick the HubSpot list', campaignFormHtml(c), '<button class="btn" data-act="close">Cancel</button><button class="btn primary" data-act="saveCampaign"' + (c ? ' data-id="' + esc(c.id) + '"' : '') + '>' + icon('check') + 'Save</button>'), { label: 'Campaign', wide: true });
}
function campaignFormHtml(c) {
  const d = UI.campDraft, x = c || {};
  return '<div class="form"><div class="row">' + field('Campaign name', '<input class="field" data-k="cm_name" value="' + esc(x.name || '') + '"' + (c ? '' : ' autofocus') + '>') + field('For', '<select class="field" data-k="cm_client">' + opt('', 'Kestrel’s own outreach', x.client_id || '') + D('clients').filter(cl => cl.status === 'active').map(cl => opt(cl.id, cl.name, x.client_id || '')).join('') + '</select>') + '</div>' +
    '<div class="row">' + field('From name', '<input class="field" data-k="cm_from" value="' + esc(x.from_name || S.me.name) + '">') + field('Replies go to', '<input class="field" type="email" data-k="cm_reply" value="' + esc(x.reply_to || S.me.email) + '">') + '</div>' +
    '<div class="lookup">' + field('HubSpot list', '<input class="field" type="search" data-k="cm_list" data-input="listFind" placeholder="Search your HubSpot lists" value="' + esc(d.audience.list_name || '') + '" autocomplete="off">') + '<div data-k="cm_lists"></div>' + (d.audience.list_id ? '<p class="s">Chosen: <b>' + esc(d.audience.list_name) + '</b> (ID ' + esc(d.audience.list_id) + ')</p>' : '') + '</div>' +
    '<div><label class="lb">Emails</label><p class="s" style="margin:0 0 8px">Merge fields: ' + MERGE.map(m => '<code>' + esc(m[0]) + '</code>').join(' ') + '. The opt-out line is added to every email automatically.</p><div data-k="cm_steps">' + stepsHtml() + '</div><button class="btn sm" data-act="addStep">' + icon('plus') + 'Add an email</button></div>' +
    field('Notes', '<textarea class="field" data-k="cm_notes" rows="2">' + esc(x.notes || '') + '</textarea>') + '</div>';
}
function stepsHtml() {
  return UI.campDraft.steps.map((s, i) => '<div class="step-edit"><div class="row"><div><label class="lb">Email ' + (i + 1) + ': send on day</label><input class="field" type="number" min="0" data-step="' + i + '" data-f="day" value="' + esc(s.day) + '"></div><div style="display:flex;align-items:flex-end;justify-content:flex-end">' + (UI.campDraft.steps.length > 1 ? '<button class="btn sm ghost danger" data-act="removeStep" data-i="' + i + '">Remove</button>' : '') + '</div></div>' + field('Subject', '<input class="field" data-step="' + i + '" data-f="subject" value="' + esc(s.subject) + '">') + field('Body', '<textarea class="field" rows="6" data-step="' + i + '" data-f="body">' + esc(s.body) + '</textarea>') + '</div>').join('');
}
function readSteps() { $$('[data-step]').forEach(el => { const s = UI.campDraft.steps[Number(el.dataset.step)]; if (s) s[el.dataset.f] = el.dataset.f === 'day' ? Number(el.value) || 0 : el.value; }); }
let listTimer = 0;
function listLookup(q) {
  clearTimeout(listTimer);
  const box = $('[data-k="cm_lists"]'); if (!box) return;
  listTimer = setTimeout(async () => {
    box.innerHTML = '<p class="s">Searching HubSpot…</p>';
    try {
      const r = await fn('hubspot', { action: 'lists', query: q.trim() });
      UI.listResults = r.lists || [];
      box.innerHTML = UI.listResults.length ? '<div class="list">' + UI.listResults.slice(0, 12).map((l, i) => '<button class="li li-btn" data-act="pickList" data-i="' + i + '"><span class="grow"><span class="t">' + esc(l.name) + '</span><span class="s">' + (l.size != null ? esc(l.size) + ' contacts' : 'Contact list') + '</span></span></button>').join('') + '</div>' : '<p class="s">No lists match.</p>';
    } catch (e) { box.innerHTML = '<p class="s">' + esc(e.message) + '</p>'; }
  }, 350);
}
async function saveCampaign(btn, id) {
  readSteps();
  const v = k => (($('[data-k="' + k + '"]') || {}).value || '').trim();
  if (!v('cm_name')) { toast('Name the campaign.'); return; }
  const steps = UI.campDraft.steps.filter(s => s.subject.trim() && s.body.trim()).sort((a, b) => a.day - b.day);
  if (!steps.length) { toast('Write at least one email with a subject and body.'); return; }
  const rec = { name: v('cm_name'), client_id: v('cm_client') || null, from_name: v('cm_from') || null, reply_to: v('cm_reply') || null, notes: v('cm_notes') || null, steps, audience: UI.campDraft.audience };
  await act(btn, async () => {
    const c = id ? await updRow('campaigns', id, rec) : await ins('campaigns', rec);
    closeSheet(); UI.campaign = c.id; renderAll(); toast('Saved.' + (c.built_at ? '' : ' Build the audience next.'));
  });
}
async function exportAudience(btn, id) {
  const c = byId('campaigns', id);
  await act(btn, async () => {
    const r = await fn('hubspot', { action: 'export_audience', campaign_id: id });
    const rows = r.rows || [];
    const cols = ['email', 'first_name', 'last_name', 'company', 'job_title', 'unsubscribe_link'];
    const csv = [cols.join(',')].concat(rows.map(x => cols.map(k => '"' + String(x[k] == null ? '' : x[k]).replace(/"/g, '""') + '"').join(','))).join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = (c ? c.name : 'campaign').replace(/[^\w-]+/g, '-').toLowerCase() + '-audience.csv';
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    toast('Exported ' + rows.length + ' people who can be emailed, each with their own opt-out link.');
  });
}

/* ---------- Getting started: a walkthrough for each person's first visits ---------- */
const WKEY = id => 'kestrel.welcome.' + id;
function wState(id) { try { return JSON.parse(localStorage.getItem(WKEY(id))) || {}; } catch (e) { return {}; } }
function wSave(id, patch) {
  if (S.viewAs) return;
  try { localStorage.setItem(WKEY(id), JSON.stringify(Object.assign(wState(id), patch))); } catch (e) { /* private browsing: the guide still works, it just shows again next time */ }
}
function wSeen(id, step) { const st = wState(id); wSave(id, { seen: Object.assign({}, st.seen, { [step]: true }) }); }
const PERSONAL_MAIL = /@(gmail|googlemail|hotmail|outlook|live|yahoo|icloud|me|aol|btinternet|sky|proton|protonmail)\./i;

function welcomeSteps(u) {
  const ws = wState(u.id), seen = ws.seen || {}, sync = syncState();
  const hasCalls = D('stats').some(r => r.user_id === u.id && r.dials > 0);
  const steps = [];
  const add = (id, title, text, done, btn) => steps.push({ id, title, text, done: !!done || !!seen[id], btn });
  const goBtn = (label, to, step) => '<button class="btn sm" data-act="wGo" data-go="' + to + '" data-step="' + step + '">' + esc(label) + '</button>';
  const actBtn = (label, act) => '<button class="btn sm" data-act="' + act + '">' + esc(label) + '</button>';
  const doneBtn = step => '<button class="btn sm ghost" data-act="wDone" data-step="' + step + '">Mark as done</button>';
  add('tour', 'Take the one-minute tour', 'See where everything is, one part of the screen at a time.', ws.toured, actBtn('Start the tour', 'tourStart'));
  if (u.role === 'admin') {
    add('email', 'Sign in with your work email', 'Swap your personal address for your Kestrel one once it’s set up. Your password stays the same.', !PERSONAL_MAIL.test(u.email), actBtn('Change my email', 'changeEmail'));
    add('hubspot', 'Connect HubSpot', 'Paste a read-only HubSpot service key. Calls logged by Trellus start arriving within 10 minutes.', sync.portal_id, actBtn('Open Integrations', 'goIntegrations'));
    add('owners', 'Link everyone to their HubSpot user', 'Calls count for the person whose HubSpot user made them. Matching emails link on their own.', D('profiles').some(p => p.active && p.role !== 'admin') && D('profiles').filter(p => p.active && (p.role === 'rep' || p.role === 'lead')).every(p => p.hubspot_owner_id), actBtn('Check links', 'goIntegrations'));
    add('outcomes', 'Check how call outcomes count', 'Tell Kestrel which HubSpot outcomes are conversations, meetings or do-not-call.', Object.keys(settings().dispositions || {}).length, actBtn('Map outcomes', 'goIntegrations'));
    add('settings', 'Check prices, pay and targets', 'Pilot price, monthly fee, setter pay, daily targets and how long clients have to decide.', false, goBtn('Open Settings', 'admin:settings', 'settings'));
    add('client', 'Add your first client', 'When a pilot is signed: their profile, what counts as qualified, and which setters work on it.', D('clients').length, actBtn('New client', 'newClient'));
    add('screening', 'Record a TPS/CTPS screening', 'Screen each HubSpot calling list with your data provider, then log it here. It lasts 28 days.', D('screenings').length, actBtn('Record one', 'addScreening'));
    add('team', 'Invite your team', 'Each person gets a one-time sign-in link, chooses their own password and only sees what their role allows.', D('profiles').length > 1, actBtn('Invite someone', 'inviteUser'));
    add('2fa', 'Lock down your GitHub account', 'Turn on two-factor sign-in at GitHub (Settings, Password and authentication). It also protects Supabase.', false, doneBtn('2fa'));
    return steps;
  }
  add('trellus', 'Connect Trellus to your own HubSpot user', 'Install the Trellus Chrome extension, sign in and connect it to your HubSpot user so your calls count for you.' + (u.hubspot_owner_id ? '' : ' Your admin also links your Kestrel account to that HubSpot user.'), u.hubspot_owner_id && hasCalls, doneBtn('trellus'));
  add('playbook', 'Read the playbook', 'The opener, objection answers, what counts as a qualified call and the rules on who you can call.', false, goBtn('Open the playbook', 'playbook', 'playbook'));
  add('calls', 'Make your first calls', 'Dial from HubSpot with Trellus and pick an outcome after every call. Your numbers here update every few minutes.', hasCalls, '<a class="btn sm" href="' + esc(hubspotUrl() || 'https://app.hubspot.com/') + '" target="_blank" rel="noopener">Open HubSpot</a>');
  if (can('booking.create')) add('book', 'Book your first call for a client', 'When someone agrees to a meeting, book it here. It’s quality-checked, then goes to the client.', D('bookings').some(b => b.setter_id === u.id), actBtn('Book a call', 'newBooking'));
  if (can('qa.review')) add('qa', 'Quality-check a booking', 'Tick the six points from the notes or recording, then pass it, send it back or reject it. Aim for within 2 hours.', D('bookings').some(b => b.qa_by === u.id), goBtn('Open bookings', 'bookings:qa', 'qa'));
  if (can('calls.review')) add('review', 'Review a call and coach', 'Open a call, play the recording and score it. Add coaching notes from someone’s page in Team.', D('call_reviews').some(r => r.reviewer_id === u.id) || D('coaching').some(n => n.by_id === u.id), goBtn('Open calls', 'calls', 'review'));
  if (can('clients.edit')) add('clients', 'Get to know the clients', 'Each client’s profile, script, setters and how their pilot is going.', false, goBtn('Open clients', 'clients', 'clients'));
  if (can('campaigns.edit')) add('campaign', 'Draft an email campaign', 'Write a sequence, pick a HubSpot list and build the audience. The UK business email rules are checked for you.', D('campaigns').length, actBtn('New campaign', 'editCampaign'));
  if (can('tab.earnings')) add('earn', u.role === 'rep' ? 'See how you’re paid' : 'See the team’s earnings', u.role === 'rep' ? gbp((settings().pay || {}).perCall || 50) + ' for every call a client accepts, payable once the client has paid.' : 'What each setter has earned and what’s ready to pay.', false, goBtn('Open earnings', 'earnings', 'earn'));
  return steps;
}
function stepsList(steps) {
  return '<div class="wsteps">' + steps.map(s => '<div class="wstep' + (s.done ? ' done' : '') + '"><span class="wtick">' + icon('check') + '</span><span><span class="t">' + esc(s.title) + '</span><span class="s">' + esc(s.text) + '</span></span>' + (s.done ? '' : s.btn) + '</div>').join('') + '</div>';
}
function welcomeCard() {
  const u = viewer(); if (!u) return '';
  const st = wState(u.id), steps = welcomeSteps(u), done = steps.filter(s => s.done).length;
  if (st.hidden || done === steps.length) return '';
  const next = steps.filter(s => !s.done).slice(0, 3);
  return card('Getting started', done + ' of ' + steps.length + ' done', '<div class="bar" style="margin:-4px 0 10px"><i class="o" style="width:' + pct(done, steps.length) + '%"></i></div>' + stepsList(next) + '<div class="actions mt"><button class="btn sm" data-act="openWelcome">See every step</button></div>', '<button class="btn sm ghost" data-act="wHide">Hide</button>', 'welcome-card');
}
function welcomeSheet() {
  const u = viewer(), first = firstName(u.name), steps = welcomeSteps(u);
  const flow = u.role === 'admin' || u.role === 'manager'
    ? ['Trellus logs calls in HubSpot', 'Synced here every 10 minutes', 'Setters book qualified calls', 'Quality check', 'Client accepts', 'Invoice and pay setters']
    : u.role === 'lead'
      ? ['Your team dials with Trellus', 'They book calls here', 'You check each booking', 'Client accepts', 'Setter earns ' + gbp((settings().pay || {}).perCall || 50)]
      : ['Dial from HubSpot with Trellus', 'Book anyone who says yes', 'Team leader checks it', 'Client accepts', 'You earn ' + gbp((settings().pay || {}).perCall || 50)];
  const intro = {
    admin: 'You’re the owner, with full control: accounts, prices, pay, integrations and every number in the business. Nobody else can change your account.',
    manager: 'You run the day to day: clients, bookings, campaigns, invoices, reports and compliance.',
    lead: 'You see your own numbers and your team’s. Check their bookings quickly, review calls and coach.',
    rep: 'This is where you see your calls, book meetings for clients and track what you’ve earned.'
  }[u.role];
  const body = '<div class="welcome-intro"><p>' + esc(intro) + '</p><div class="flow">' + flow.map(f => '<span>' + esc(f) + '</span>').join('<i>→</i>') + '</div>' +
    '<p>On a laptop the sections run along the top; on a phone they’re at the bottom. Click your name in the corner for your account, your password and this guide.</p></div>' +
    '<h3 class="mt-l">Your first steps</h3>' + stepsList(steps);
  openSheet(sheet('Welcome to Kestrel Command, ' + first, esc(ROLES[u.role].label), body, '<button class="btn" data-act="close">Not now</button><button class="btn primary" data-act="tourStart">' + icon('eye') + 'Take the one-minute tour</button>'), { label: 'Getting started', wide: true });
}
function maybeWelcome() {
  if (S.viewAs || !S.me || wState(S.me.id).welcomed) return;
  wSave(S.me.id, { welcomed: true });
  welcomeSheet();
}

Object.assign(ACT, {
  openWelcome: () => { closePop(); welcomeSheet(); },
  wGo: el => { wSeen(viewer().id, el.dataset.step); const [route, sub] = el.dataset.go.split(':'); if (sub) UI.sub[route] = sub; closeSheet(); go(route); },
  wDone: el => { wSeen(viewer().id, el.dataset.step); if (!$('#sheet').hidden) welcomeSheet(); renderView(); },
  wHide: () => { wSave(viewer().id, { hidden: true }); renderView(); toast('Hidden. Click your name, then Getting started, to see it again.'); }
});
const commandView = VIEWS.command;
VIEWS.command = () => { const html = commandView(); const w = welcomeCard(); return w ? html.replace('<div class="kpis">', w + '<div class="kpis">') : html; };

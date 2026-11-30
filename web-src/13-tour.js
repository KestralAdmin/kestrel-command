/* ---------- Guided tour: lights up each part of the screen in turn ---------- */
const TAB_HELP = {
  calls: 'Every call made with Trellus, synced from HubSpot every 10 minutes. Open one for the outcome, summary, recording and transcript.',
  bookings: 'Every call booked for a client. Each one is quality-checked, then the client accepts or rejects it.',
  clients: 'The firms Kestrel books calls for: their profile, what counts as qualified, their setters and how the pilot is going.',
  campaigns: 'Cold email sequences to HubSpot lists, with the UK business email rules checked for you.',
  team: 'Each setter’s numbers today, this week and this month, plus call reviews and coaching notes.',
  pipeline: 'Kestrel’s own sales, read from your HubSpot deals.',
  money: 'Invoices, cash and margin. What clients owe and what’s overdue.',
  earnings: 'What’s been earned, what’s waiting for a client to pay and what’s been paid.',
  reports: 'Where dials turn into money, who converts best and how you’re tracking against the plan.',
  compliance: 'TPS/CTPS screening every 28 days and the do-not-contact list everyone respects.',
  playbook: 'The opener, objection answers, what counts as a qualified call and the rules on who you can call.',
  admin: 'Accounts and sign-in links, HubSpot and Trellus, who can do what, prices and pay, and the audit log.'
};
const TOUR_TABS = {
  rep: ['calls', 'bookings', 'earnings', 'playbook'],
  lead: ['calls', 'bookings', 'team', 'playbook'],
  manager: ['calls', 'bookings', 'clients', 'campaigns', 'money', 'compliance'],
  admin: ['calls', 'bookings', 'clients', 'money', 'compliance', 'admin']
};
function tourSteps() {
  const u = viewer(), phone = window.matchMedia('(max-width: 900px)').matches;
  const allowed = new Set(allowedTabs().map(t => t.id));
  const tab = id => (phone ? '#dock' : '#tabs') + ' [data-tab="' + id + '"]';
  const steps = [{ title: 'Welcome, ' + firstName(u.name), text: 'This is a one-minute look at where everything is. Use the buttons or the arrow keys, and leave whenever you like.' }];
  steps.push({ sel: phone ? '#dock' : '#tabs', title: 'Your sections', text: phone ? 'Your sections sit along the bottom. Anything that doesn’t fit is under More.' : 'Your sections run along the top. You only see the ones your role needs.' });
  const more = phone ? '#dock [data-act="moreSheet"]' : '#tabs .more-btn';
  for (const id of TOUR_TABS[u.role] || []) {
    if (!allowed.has(id)) continue;
    const shown = !!tourTarget(tab(id));
    steps.push({ sel: shown ? tab(id) : more, title: TABS.find(t => t.id === id).label, text: (shown ? '' : 'Under More. ') + TAB_HELP[id] });
  }
  steps.push({ sel: '.kpis', title: 'Today at a glance', text: u.role === 'rep' ? 'Dials against your target, conversations, calls booked this week and what you’ve earned this month.' : u.role === 'lead' ? 'Your team’s dials and conversations today, bookings waiting for your check and bookings this week.' : 'Sales against the plan, monthly fees, qualified calls, money owed and today’s dials.' });
  steps.push({ sel: '.tour-alerts', title: u.role === 'rep' || u.role === 'lead' ? 'Needs you' : 'Needs attention', text: 'Anything waiting on you shows up here, most urgent first: meetings to finish booking, bookings to fix or check, invoices to chase. Tap one to go straight to it.' });
  if (u.role === 'rep') {
    steps.push({ sel: '[data-tour="call"]', title: 'Start dialling', text: 'Opens HubSpot, where you dial with Trellus. Pick an outcome after every call; it lands here within 10 minutes.' });
    steps.push({ sel: '.tour-recent', title: 'Book the ones who said yes', text: 'Your recent conversations. Calls you save as Meeting booked show Finish booking, with the details already filled in from the call.' });
  }
  if (u.role === 'lead') steps.push({ sel: '.head [data-go="bookings"]', title: 'Quality checks', text: 'Check each booking against the six points, ideally within 2 hours, then pass it, send it back or reject it.' });
  if (u.role !== 'rep') steps.push({ sel: '[data-tour="board"]', title: 'Office wallboard', text: 'Live dials, the leaderboard, today’s bookings and a celebration for every booking. Put it on a TV for the whole floor.' });
  steps.push({ sel: '.welcome-card', title: 'Getting started', text: 'Your first steps. Each one ticks itself off when it’s done.' });
  steps.push({ sel: '#who', title: 'Your account', text: 'Your password and sign-in email, Getting started, this tour, and the version you’re on.' });
  steps.push({ title: 'That’s the tour', text: 'Take it again any time: click your name in the corner, then Take the tour.' });
  return steps;
}
const TOUR = { steps: [], i: 0, el: null, timer: 0 };
function tourTarget(sel) {
  for (const s of [].concat(sel || [])) {
    const e = $(s); if (!e) continue;
    const r = e.getBoundingClientRect();
    if (r.width && r.height && getComputedStyle(e).visibility !== 'hidden') return e;
  }
  return null;
}
function startTour() {
  closePop(); closeSheet();
  if (UI.route !== 'command') go('command');
  setTimeout(() => {
    TOUR.steps = tourSteps().filter(s => !s.sel || tourTarget(s.sel));
    TOUR.i = 0;
    if (!TOUR.el) {
      TOUR.el = document.createElement('div'); TOUR.el.className = 'tour';
      TOUR.el.innerHTML = '<div class="tour-hole"></div><div class="tour-pop glass" role="dialog" aria-modal="true" aria-label="Guided tour"></div>';
      document.body.appendChild(TOUR.el);
      TOUR.timer = setInterval(tourPlace, 400);
    }
    tourShow();
  }, 150);
}
function tourShow() {
  const s = TOUR.steps[TOUR.i], el = tourTarget(s.sel), n = TOUR.steps.length, last = TOUR.i === n - 1;
  const pop = $('.tour-pop', TOUR.el);
  pop.innerHTML = '<div class="tour-count">' + (TOUR.i + 1) + ' of ' + n + '</div><h3>' + esc(s.title) + '</h3><p>' + esc(s.text) + '</p>' +
    '<div class="tour-bar"><i style="width:' + pct(TOUR.i + 1, n) + '%"></i></div>' +
    '<div class="tour-actions">' + (last ? '' : '<button class="btn sm ghost" data-act="tourEnd">Skip tour</button>') + '<span class="grow"></span>' + (TOUR.i ? '<button class="btn sm" data-act="tourBack">Back</button>' : '') + '<button class="btn sm primary" data-act="tourNext">' + (last ? 'Finish' : TOUR.i ? 'Next' : 'Show me') + '</button></div>';
  if (el) el.scrollIntoView({ block: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  tourPlace();
  const nb = $('[data-act="tourNext"]', pop); if (nb) nb.focus({ preventScroll: true });
}
function tourPlace() {
  if (!TOUR.el) return;
  const s = TOUR.steps[TOUR.i], el = tourTarget(s.sel);
  const hole = $('.tour-hole', TOUR.el), pop = $('.tour-pop', TOUR.el), W = window.innerWidth, H = window.innerHeight, pad = 8, gap = 14;
  const pw = pop.offsetWidth, ph = pop.offsetHeight;
  if (!el) {
    Object.assign(hole.style, { left: W / 2 + 'px', top: H / 2 + 'px', width: '0px', height: '0px' });
    Object.assign(pop.style, { left: Math.max(12, (W - pw) / 2) + 'px', top: Math.max(12, (H - ph) / 2) + 'px' });
    return;
  }
  const r = el.getBoundingClientRect();
  const x = Math.max(4, r.left - pad), y = Math.max(4, r.top - pad);
  const w = Math.min(W - 4 - x, r.right + pad - x), h = Math.min(H - 4 - y, r.bottom + pad - y);
  Object.assign(hole.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' });
  const top = y + h + gap + ph <= H - 12 ? y + h + gap : y - gap - ph >= 12 ? y - gap - ph : Math.max(12, H - ph - 12);
  Object.assign(pop.style, { left: clamp(r.left + r.width / 2 - pw / 2, 12, Math.max(12, W - pw - 12)) + 'px', top: top + 'px' });
}
function tourMove(d) {
  if (!TOUR.el) return;
  const i = TOUR.i + d;
  if (i >= TOUR.steps.length) return tourEnd();
  if (i < 0) return;
  TOUR.i = i; tourShow();
}
function tourEnd() {
  if (!TOUR.el) return;
  clearInterval(TOUR.timer); TOUR.el.remove(); TOUR.el = null;
  const u = viewer(); if (u) wSave(u.id, { toured: true });
  if ($('#sheet').hidden) renderView();
}
document.addEventListener('keydown', e => {
  if (!TOUR.el) return;
  if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); tourEnd(); }
  else if (e.key === 'ArrowRight') { e.preventDefault(); tourMove(1); }
  else if (e.key === 'ArrowLeft') { e.preventDefault(); tourMove(-1); }
  else if (e.key === 'Tab') { const f = $$('.tour-pop button', TOUR.el); if (f.length) { e.preventDefault(); const i = f.indexOf(document.activeElement); f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus(); } }
}, true);
window.addEventListener('resize', () => { if (TOUR.el) tourPlace(); });
window.addEventListener('scroll', () => { if (TOUR.el) requestAnimationFrame(tourPlace); }, { passive: true });
Object.assign(ACT, {
  tourStart: () => startTour(),
  tourNext: () => tourMove(1),
  tourBack: () => tourMove(-1),
  tourEnd: () => tourEnd()
});

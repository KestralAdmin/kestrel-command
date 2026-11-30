/* ---------- Office wallboard: live numbers for a TV on the sales floor ---------- */
// Opened from the app by anyone signed in, or on a TV with a board link (#board=…) that shows this board and nothing else.
const BD = { el: null, token: null, data: null, seen: null, queue: [], playing: false, timers: [], shown: 0, sound: false, lock: null, error: '', idle: 0 };
const HEAT_STEPS = ['#33231b', '#5c2f19', '#94401a', '#d4541d', '#ff8a4c'];
const HEAT_HOURS = [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18];
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
const ord = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');

async function boardFetch() {
  const r = await sb.rpc('wallboard', BD.token ? { p_token: BD.token } : {});
  if (r.error) throw r.error;
  return r.data;
}
async function startBoard(opts) {
  opts = opts || {};
  closePop(); closeSheet();
  BD.token = opts.token || null;
  if (BD.token) document.body.classList.add('board-only');
  if (!BD.el) {
    BD.el = document.createElement('div'); BD.el.className = 'board'; BD.el.id = 'board';
    BD.el.setAttribute('role', 'region'); BD.el.setAttribute('aria-label', 'Office wallboard');
    document.body.appendChild(BD.el);
  }
  BD.seen = null; BD.queue = []; BD.data = null; BD.error = '';
  BD.el.innerHTML = '<div class="bd-loading">' + STAR + '<p>Opening the wallboard…</p></div>';
  await boardTick();
  BD.timers.push(setInterval(boardTick, 20000), setInterval(boardClock, 1000));
  try { if (navigator.wakeLock) BD.lock = await navigator.wakeLock.request('screen'); } catch (e) { /* the screen may still sleep; nothing else to do */ }
  document.addEventListener('mousemove', boardWake);
  document.addEventListener('visibilitychange', boardVisible);
  boardWake();
}
function boardVisible() { if (!document.hidden) boardTick(); }
function stopBoard() {
  BD.timers.forEach(clearInterval); BD.timers = [];
  if (BD.lock) { try { BD.lock.release(); } catch (e) { /* already released */ } BD.lock = null; }
  document.removeEventListener('mousemove', boardWake);
  document.removeEventListener('visibilitychange', boardVisible);
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  if (BD.el) { BD.el.remove(); BD.el = null; }
  $$('.cele').forEach(c => c.remove());
  BD.playing = false;
}
function boardWake() {
  if (!BD.el) return;
  BD.el.classList.remove('idle');
  clearTimeout(BD.idle);
  BD.idle = setTimeout(() => { if (BD.el) BD.el.classList.add('idle'); }, 4000);
}
async function boardTick() {
  if (!BD.el) return;
  try {
    const d = await boardFetch();
    BD.error = '';
    const fresh = !BD.seen;
    if (fresh) BD.seen = new Set((d.events || []).map(e => e.id));
    else {
      const added = (d.events || []).filter(e => !BD.seen.has(e.id)).sort((a, b) => T(a.at) - T(b.at));
      added.forEach(e => { BD.seen.add(e.id); BD.queue.push(e); });
    }
    const before = BD.data;
    BD.data = d;
    renderBoard(before);
    playNext();
  } catch (e) {
    BD.error = /turned off|42501/i.test((e && (e.message || e.code)) || '') ? 'off' : 'offline';
    if (BD.error === 'off' || !BD.data) renderBoard(null);
    else { const f = $('.bd-live', BD.el); if (f) { f.classList.add('down'); f.lastChild.textContent = 'Reconnecting'; } }
  }
}
function boardClock() {
  const c = BD.el && $('.bd-clock', BD.el); if (!c) return;
  const n = new Date();
  c.firstChild.textContent = n.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
}
function paceTarget(target) {
  // Where the floor should be by now, if dials spread evenly from 9:00 to 17:30.
  const n = new Date(), start = new Date(n), end = new Date(n);
  start.setHours(9, 0, 0, 0); end.setHours(17, 30, 0, 0);
  const f = clamp((n - start) / (end - start), 0, 1);
  return Math.round(target * f);
}
function renderBoard(before) {
  if (!BD.el) return;
  const close = BD.token ? '' : '<button class="btn sm" data-act="closeBoard" aria-label="Close the wallboard">' + icon('x') + 'Close</button>';
  const controls = '<div class="bd-ctl"><button class="btn sm' + (BD.sound ? ' on' : '') + '" data-act="boardSound" aria-pressed="' + BD.sound + '">' + icon(BD.sound ? 'sound' : 'mute') + (BD.sound ? 'Sound on' : 'Sound off') + '</button><button class="btn sm" data-act="boardFull">' + icon('expand') + 'Full screen</button>' + close + '</div>';
  if (BD.error === 'off') {
    BD.el.innerHTML = '<div class="bd-off">' + STAR + '<h1>This wallboard link has been turned off</h1><p>Ask your admin for a new link: Admin, then Accounts, then Office wallboard.</p></div>';
    return;
  }
  const d = BD.data;
  if (!d) { BD.el.innerHTML = '<div class="bd-off">' + STAR + '<h1>Can’t reach Kestrel right now</h1><p>Trying again every 20 seconds.</p></div>'; return; }
  const people = d.people || [];
  const dials = people.reduce((n, p) => n + p.dials, 0), conv = people.reduce((n, p) => n + p.conversations, 0);
  const booked = people.reduce((n, p) => n + p.booked, 0);
  const target = people.reduce((n, p) => n + (p.target || 0), 0) || 1;
  const pace = paceTarget(target), diff = dials - pace, hm = new Date().getHours() * 60 + new Date().getMinutes(), wkend = [0, 6].includes(new Date().getDay());
  const live = !wkend && pace > 0 && hm < 17 * 60 + 30;
  const paceTxt = wkend ? 'Weekend' : pace <= 0 ? 'The day starts at 9:00' : !live ? (dials >= target ? 'Target hit today' : (target - dials) + ' short of today’s target') : diff >= 0 ? diff + ' ahead of pace' : -diff + ' behind pace';
  const now = new Date();
  const top = '<header class="bd-top"><div class="bd-brand"><svg class="lockup" viewBox="-30 -20 1165 290" aria-label="Kestrel"><use href="#lockup"/></svg><span class="bd-live' + (BD.error ? ' down' : '') + '"><i></i><span>' + (BD.error ? 'Reconnecting' : 'Live') + '</span></span></div>' +
    '<div class="bd-clock"><b>' + now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) + '</b><span>' + esc(now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })) + '</span></div>' + controls + '</header>';
  const hero = '<section class="bd-card bd-hero"><div class="bd-label">Dials today</div><div class="bd-big"><span class="bd-count" data-to="' + dials + '">' + (before ? (before.people || []).reduce((n, p) => n + p.dials, 0) : dials) + '</span><span class="bd-of">/ ' + target + '</span></div>' +
    '<div class="bd-prog" role="img" aria-label="' + dials + ' of ' + target + ' dials, ' + esc(paceTxt) + '"><i style="width:' + clamp(pct(dials, target), 0, 100) + '%"></i>' + (live && pace < target ? '<b class="bd-pace" style="left:' + pct(pace, target) + '%"></b>' : '') + '</div>' +
    '<div class="bd-pacetxt ' + (live ? (diff >= 0 ? 'up' : 'down') : dials >= target ? 'up' : '') + '">' + esc(paceTxt) + (live ? '<span> · the marker is where we should be by now</span>' : '') + '</div>' +
    '<div class="bd-tiles"><div><span>Conversations</span><b>' + conv + '</b><em>' + pct(conv, dials) + '% of dials</em></div><div><span>Booked today</span><b>' + booked + '</b><em>' + (booked ? 'calls for clients' : 'first one gets the board') + '</em></div><div><span>Accepted this month</span><b>' + (d.accepted_month || 0) + '</b><em>by clients</em></div></div></section>';
  const maxD = Math.max(1, ...people.map(p => Math.max(p.dials, p.target || 0)));
  const rows = people.length ? people.map((p, i) => {
    const prev = before && (before.people || []).find(x => x.id === p.id);
    const bump = prev && (prev.booked !== p.booked || prev.dials !== p.dials);
    return '<div class="bd-row' + (i === 0 && (p.booked || p.dials) ? ' lead' : '') + (bump ? ' bump' : '') + '"><span class="bd-rank">' + (i + 1) + '</span><span class="bd-av" style="--c:' + esc(p.colour || '#fe6924') + '">' + esc(initials(p.name)) + '</span>' +
      '<span class="bd-who"><b>' + esc(p.name) + '</b><span class="bd-mini"><i style="width:' + clamp(pct(p.dials, maxD), 0, 100) + '%"></i>' + (p.target ? '<b style="left:' + clamp(pct(p.target, maxD), 0, 100) + '%"></b>' : '') + '</span></span>' +
      '<span class="bd-n"><b>' + p.dials + '</b><em>dials</em></span><span class="bd-n"><b>' + p.conversations + '</b><em>convos</em></span><span class="bd-n bk"><b>' + p.booked + '</b><em>booked</em></span></div>';
  }).join('') : '<p class="bd-empty">Setters appear here once they’re invited and linked to HubSpot.</p>';
  const board = '<section class="bd-card bd-leader"><div class="bd-h"><h2>Leaderboard</h2><span>Today · booked, then dials</span></div><div class="bd-rows">' + rows + '</div></section>';
  const evs = (d.events || []).slice(0, 8);
  const feed = '<section class="bd-card bd-feed"><div class="bd-h"><h2>Today’s bookings</h2><span>' + (d.events || []).filter(e => e.kind === 'booked').length + ' booked · ' + (d.events || []).filter(e => e.kind === 'accepted').length + ' accepted</span></div>' +
    (evs.length ? '<div class="bd-evs">' + evs.map(e => '<div class="bd-ev ' + e.kind + '"><span class="bd-t">' + esc(new Date(e.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })) + '</span><span class="bd-dot" style="--c:' + esc(e.colour || '#fe6924') + '"></span><span class="grow">' + (e.kind === 'accepted' ? '<b>' + esc(e.client) + '</b> accepted ' + esc(e.setter) + '’s call' : '<b>' + esc(e.setter) + '</b> booked a call for <b>' + esc(e.client) + '</b>') + '</span><span class="pill ' + (e.kind === 'accepted' ? 'g' : e.qa_status === 'pass' ? 'b' : '') + '">' + (e.kind === 'accepted' ? 'Accepted' : e.qa_status === 'pass' ? 'Checked' : e.qa_status === 'fix' ? 'Being fixed' : e.qa_status === 'reject' ? 'Rejected' : 'Being checked') + '</span></div>').join('') + '</div>'
      : '<p class="bd-empty">No bookings yet today. The first one gets the whole board.</p>') + '</section>';
  BD.el.innerHTML = top + '<div class="bd-grid">' + hero + board + heatHtml(d.heat || []) + feed + '</div>' +
    '<footer class="bd-foot">Calls arrive from HubSpot every 10 minutes' + (d.synced_at ? ', last at ' + esc(new Date(d.synced_at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })) : '') + '. Bookings show within 20 seconds. ' + esc(d.company || 'Kestrel') + ' Command · ' + esc(versionLabel()) + '</footer>';
  const cnt = $('.bd-count', BD.el); if (cnt) countUp(cnt, Number(cnt.textContent), Number(cnt.dataset.to));
}
function countUp(el, from, to) {
  if (from === to || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { el.textContent = to; return; }
  const t0 = performance.now(), dur = 1200;
  const step = t => { const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3); el.textContent = Math.round(from + (to - from) * e); if (k < 1 && el.isConnected) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}
function heatHtml(heat) {
  // Share of dials that became a conversation, by weekday and hour, over the last 4 weeks.
  const cell = {}; heat.forEach(c => { cell[c.d + ':' + c.h] = c; });
  const MIN = 8, rates = [];
  for (let d = 1; d <= 5; d++) for (const h of HEAT_HOURS) { const c = cell[d + ':' + h]; if (c && c.dials >= MIN) rates.push(c.conv / c.dials); }
  const lo = rates.length ? Math.min(...rates) : 0, hi = rates.length ? Math.max(...rates) : 0;
  const bin = r => hi > lo ? Math.min(4, Math.floor((r - lo) / (hi - lo) * 5)) : 2;
  let best = null;
  for (let d = 1; d <= 5; d++) for (const h of HEAT_HOURS) { const c = cell[d + ':' + h]; if (c && c.dials >= MIN && (!best || c.conv / c.dials > best.r)) best = { d, h, r: c.conv / c.dials }; }
  const hh = h => String(h).padStart(2, '0');
  const grid = '<div class="bd-heat" role="table" aria-label="Share of dials that became a conversation, by day and hour"><span></span>' + HEAT_HOURS.map(h => '<span class="bd-hx" role="columnheader">' + hh(h) + '</span>').join('') +
    DAYS.map((name, i) => '<span class="bd-hy" role="rowheader">' + name + '</span>' + HEAT_HOURS.map(h => {
      const c = cell[(i + 1) + ':' + h], enough = c && c.dials >= MIN, r = enough ? c.conv / c.dials : 0;
      const tip = name + ' ' + hh(h) + ':00 to ' + hh(h + 1) + ':00 · ' + (c ? c.dials + ' dials, ' + c.conv + ' conversations' + (enough ? ' (' + Math.round(r * 100) + '%)' : ', too few to judge') : 'no calls');
      const isBest = best && best.d === i + 1 && best.h === h;
      return '<span role="cell" class="bd-cell' + (enough ? '' : ' few') + (isBest ? ' best' : '') + '" data-tip="' + esc(tip) + '"' + (enough ? ' style="background:' + HEAT_STEPS[bin(r)] + '"' : '') + '>' + (isBest ? Math.round(r * 100) + '%' : '') + '</span>';
    }).join('')).join('') + '</div>';
  const legend = '<div class="bd-legend"><span>Fewer pick up</span>' + HEAT_STEPS.map(c => '<i style="background:' + c + '"></i>').join('') + '<span>More pick up</span><span class="bd-fewkey"><i></i>Too few calls</span></div>';
  return '<section class="bd-card bd-heatcard"><div class="bd-h"><h2>When prospects pick up</h2><span>' + (best ? 'Best hour: ' + DAYS[best.d - 1] + ' ' + hh(best.h) + ':00, ' + Math.round(best.r * 100) + '% of dials became a conversation' : 'Last 4 weeks of calls. Fills in as you dial.') + '</span></div>' + grid + legend + '</section>';
}
function playNext() {
  if (BD.playing || !BD.queue.length || !BD.el) return;
  const e = BD.queue.shift(), d = BD.data || {};
  BD.playing = true;
  const nth = (d.events || []).filter(x => x.kind === 'booked' && x.setter === e.setter && T(x.at) <= T(e.at)).length;
  const pay = d.pay_per_call || 50;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const c = document.createElement('div'); c.className = 'cele ' + e.kind + (reduce ? ' still' : ''); c.setAttribute('role', 'status');
  const colours = ['#fe6924', '#ffb347', '#4cc9ff', '#7c4dff', '#e24bd2', '#f2e9df'];
  const bits = reduce ? '' : Array.from({ length: 90 }, () => '<i style="left:' + (Math.random() * 100).toFixed(1) + '%;--d:' + (2.6 + Math.random() * 1.8).toFixed(2) + 's;--w:' + (0.3 + Math.random() * 1).toFixed(2) + 's;--x:' + Math.round(Math.random() * 160 - 80) + 'px;--r:' + Math.round(Math.random() * 720 - 360) + 'deg;background:' + colours[Math.floor(Math.random() * colours.length)] + ';width:' + Math.round(7 + Math.random() * 8) + 'px;height:' + Math.round(4 + Math.random() * 6) + 'px"></i>').join('');
  c.innerHTML = '<div class="cele-streak"></div><svg class="cele-star" viewBox="-30 -20 345 290" aria-hidden="true"><use href="#star" x="-30" y="-20" width="345" height="290"/></svg><div class="cele-bits">' + bits + '</div>' +
    '<div class="cele-card"><div class="cele-kick">' + (e.kind === 'accepted' ? 'Client accepted' : 'New booking') + '</div><h2>' + (e.kind === 'accepted' ? esc(e.client) + ' accepted ' + esc(e.setter) + '’s call' : esc(e.setter) + ' booked a call') + '</h2><p>' + (e.kind === 'accepted' ? gbp(pay) + ' earned · ' + (d.accepted_month || 0) + ' accepted this month' : 'for ' + esc(e.client) + ' · ' + ord(nth || 1) + ' today') + '</p></div>';
  document.body.appendChild(c);
  if (BD.sound) chime(e.kind === 'accepted');
  setTimeout(() => { c.classList.add('out'); }, 6200);
  setTimeout(() => { c.remove(); BD.playing = false; playNext(); }, 6800);
}
function chime(big) {
  try {
    const A = window.AudioContext || window.webkitAudioContext; if (!A) return;
    const ctx = BD.ctx || (BD.ctx = new A());
    (big ? [659.25, 830.61, 987.77, 1318.5] : [659.25, 987.77]).forEach((f, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + i * 0.14;
      o.type = 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.22, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
      o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + 1);
    });
  } catch (e) { /* no sound on this device */ }
}
document.addEventListener('keydown', e => {
  if (!BD.el) return;
  boardWake();
  if (e.key === 'Escape' && !BD.token && !document.querySelector('.tour')) { e.preventDefault(); e.stopImmediatePropagation(); stopBoard(); }
}, true);
// Hover details on the heat map
document.addEventListener('mouseover', e => {
  const c = e.target.closest && e.target.closest('.bd-cell'); const tip = $('#bdtip');
  if (!c) { if (tip) tip.hidden = true; return; }
  const t = tip || Object.assign(document.createElement('div'), { id: 'bdtip', className: 'bd-tip glass' });
  if (!tip) document.body.appendChild(t);
  t.textContent = c.dataset.tip; t.hidden = false;
  const r = c.getBoundingClientRect();
  t.style.left = clamp(r.left + r.width / 2 - t.offsetWidth / 2, 8, window.innerWidth - t.offsetWidth - 8) + 'px';
  t.style.top = Math.max(8, r.top - t.offsetHeight - 8) + 'px';
});

/* Admin: the TV link */
const blCache = { key: '', v: undefined };
function boardLinkStatus() {
  const key = String(S.loadedAt);
  if (blCache.key !== key) {
    blCache.key = key;
    sb.rpc('board_link_status').then(r => { if (r.error) return; blCache.v = r.data || null; if (UI.route === 'admin' && (UI.sub.admin || 'accounts') === 'accounts' && $('#sheet').hidden) renderView(); });
  }
  return blCache.v;
}
function boardCard() {
  const st = boardLinkStatus();
  const status = st === undefined ? '<p class="s">Checking the TV link…</p>' : st ? '<p class="s">A TV link is on. Made ' + esc(fDT(st.created_at)) + (st.last_seen_at ? ', last opened ' + esc(ago(T(st.last_seen_at))) : ', not opened yet') + '.</p>' : '<p class="s">No TV link yet.</p>';
  return card('Office wallboard', 'For a TV on the sales floor', '<p class="muted">Live dials against the day’s target, the leaderboard, today’s bookings and when prospects pick up. A celebration plays for every booking and every call a client accepts. It shows first names and client names, never prospect details.</p>' + status +
    '<div class="actions mt"><button class="btn sm" data-act="openBoard">' + icon('tv') + 'Open the wallboard</button>' + (can('users.manage') ? '<button class="btn sm' + (st ? '' : ' primary') + '" data-act="boardLink">' + icon('key') + (st ? 'Make a new TV link' : 'Make a TV link') + '</button>' + (st ? '<button class="btn sm ghost" data-act="boardRevoke">Turn off the TV link</button>' : '') : '') + '</div>', '', 'mt');
}
// Two clicks for anything that cuts off the TV: the first arms the button for 4 seconds.
function armed(el, msg) {
  if (el.dataset.armed) return true;
  const was = el.innerHTML; el.dataset.armed = '1'; el.innerHTML = esc(msg);
  setTimeout(() => { if (el.isConnected) { delete el.dataset.armed; el.innerHTML = was; } }, 4000);
  return false;
}
async function makeBoardLink(btn) {
  if (blCache.v && !armed(btn, 'Click again: the TV’s current link stops')) return;
  const t = await act(btn, async () => { const r = await sb.rpc('board_link_create'); if (r.error) throw r.error; return r.data; });
  if (!t) return;
  blCache.v = { created_at: new Date().toISOString(), last_seen_at: null };
  renderView();
  const r = { data: t };
  const url = location.origin + location.pathname + '#board=' + r.data;
  openSheet(sheet('Your TV link', 'Shown once. Copy it now.', '<p class="muted">Open this link in the browser on the office TV, then press Full screen. It shows the wallboard and nothing else, and keeps itself up to date.</p>' +
    field('TV link', '<input class="field mono" readonly value="' + esc(url) + '" data-k="bl_url">') +
    '<div class="actions"><button class="btn primary" data-act="copyBoardLink">' + icon('copy') + 'Copy the link</button></div>' +
    '<p class="s mt">Anyone with this link can see the board, so keep it on the office TV. If it gets out, make a new one here and the old one stops working.</p>', '<button class="btn" data-act="close">Done</button>'), { label: 'TV link' });
}
Object.assign(ACT, {
  openBoard: () => startBoard({}),
  closeBoard: () => stopBoard(),
  boardFull: () => { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); else document.documentElement.requestFullscreen().catch(() => toast('Full screen isn’t available in this browser. Try the browser’s own full screen (F11).')); },
  boardSound: () => { BD.sound = !BD.sound; if (BD.sound) chime(false); renderBoard(BD.data); },
  boardLink: el => makeBoardLink(el),
  boardRevoke: async el => {
    if (!armed(el, 'Click again to turn it off')) return;
    const r = await sb.rpc('board_link_revoke');
    if (r.error) return toast(r.error.message);
    blCache.key = ''; toast('TV link turned off. The wallboard on the TV has stopped.'); renderView();
  },
  copyBoardLink: async () => { const i = $('[data-k="bl_url"]'); try { await navigator.clipboard.writeText(i.value); toast('Copied. Paste it into the TV’s browser.'); } catch (e) { i.select(); toast('Select the link and copy it.'); } }
});

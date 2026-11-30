/* ---------- Shell: tabs, menus, banner, sheet, toast, tooltip ---------- */
const PRIMARY = {
  rep: ['command', 'calls', 'bookings', 'earnings', 'playbook'],
  lead: ['command', 'calls', 'team', 'bookings', 'pipeline', 'earnings', 'playbook'],
  manager: ['command', 'calls', 'bookings', 'clients', 'campaigns', 'team', 'money', 'reports', 'pipeline', 'compliance', 'earnings', 'playbook'],
  admin: ['command', 'calls', 'bookings', 'clients', 'campaigns', 'team', 'money', 'reports', 'pipeline', 'compliance', 'earnings', 'playbook', 'admin']
};
function allowedTabs() {
  const u = viewer(); if (!u) return [];
  const order = PRIMARY[u.role] || PRIMARY.rep;
  const ok = TABS.filter(t => can('tab.' + t.id));
  return ok.sort((a, b) => { const ia = order.indexOf(a.id), ib = order.indexOf(b.id); return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib); });
}
function tabBadge(id) {
  if (id === 'bookings' && can('qa.review')) { const sc = scopeIds(); return D('bookings').filter(b => b.qa_status === 'pending' && (!sc || sc.has(b.setter_id)) && (b.setter_id !== viewer().id || viewer().role === 'admin')).length; }
  if (id === 'money' && can('tab.money')) return overdueInv().length;
  return 0;
}
function tabHtml(t, cls) {
  const n = tabBadge(t.id);
  return '<a class="tab ' + (cls || '') + '" href="#' + t.id + '" data-tab="' + t.id + '"' + (UI.route === t.id ? ' aria-current="page"' : '') + '>' + icon(t.icon) + '<span>' + esc(t.label) + '</span>' + (n ? '<span class="count" aria-label="' + n + ' waiting">' + n + '</span>' : '') + '</a>';
}
function renderChrome() {
  const dock = $('#dock');
  const tabs = S.gate ? [] : allowedTabs();
  const oi = $('#tabs .tab-ind'), prev = oi ? [oi.style.transform, oi.style.width, oi.style.opacity] : null;
  $('#tabs').innerHTML = '<span class="tab-ind" aria-hidden="true"></span>' + tabs.map(t => tabHtml(t)).join('') +
    '<button class="tab more-btn" type="button" data-act="moreMenu" hidden>' + icon('more') + '<span>More</span></button>';
  $('#tabs').hidden = !tabs.length;
  if (prev) { const ni = $('#tabs .tab-ind'); ni.style.transition = 'none'; ni.style.transform = prev[0]; ni.style.width = prev[1]; ni.style.opacity = prev[2]; void ni.offsetWidth; ni.style.transition = ''; }
  const dockTabs = tabs.slice(0, tabs.length > 5 ? 4 : 5);
  const extra = tabs.slice(dockTabs.length);
  const activeExtra = extra.find(t => t.id === UI.route);
  dock.innerHTML = dockTabs.map(t => tabHtml(t)).join('') + (extra.length ? '<button class="tab" type="button" data-act="moreSheet"' + (activeExtra ? ' aria-current="page"' : '') + '>' + icon(activeExtra ? activeExtra.icon : 'more') + '<span>' + esc(activeExtra ? activeExtra.label : 'More') + '</span></button>' : '');
  dock.hidden = !tabs.length;
  const u = viewer();
  $('#who').innerHTML = u ? '<button class="whobtn" type="button" data-act="whoMenu" aria-haspopup="menu">' + avatar(u) + '<span><span class="nm">' + esc(u.name) + '</span><br><span class="rl">' + esc(ROLES[u.role].label) + '</span></span></button>' : '';
  renderBanner();
  requestAnimationFrame(fitTabs);
}
function fitTabs() {
  const nav = $('#tabs'); if (!nav || nav.hidden || getComputedStyle(nav).display === 'none') return;
  const items = $$('.tab[data-tab]', nav), more = $('.more-btn', nav);
  const limit = nav.clientWidth - 3;
  const right = () => Math.max(0, ...items.concat([more]).filter(i => !i.hidden).map(i => i.offsetLeft + i.offsetWidth));
  const label = over => { const t = TABS.find(x => x.id === UI.route); const a = over.includes(UI.route); more.innerHTML = a ? icon(t.icon) + '<span>' + esc(t.label) + '</span>' + icon('more') : icon('more') + '<span>More</span>'; if (a) more.setAttribute('aria-current', 'page'); else more.removeAttribute('aria-current'); };
  items.forEach(i => { i.hidden = false; }); more.hidden = true;
  let overflow = [];
  if (right() > limit) {
    more.hidden = false; label([]);
    for (let i = items.length - 1; i >= 1 && right() > limit; i--) { items[i].hidden = true; overflow.unshift(items[i].dataset.tab); label(overflow); }
  }
  UI.overflow = overflow;
  const activeOver = overflow.includes(UI.route);
  const act = activeOver ? more : items.find(i => i.dataset.tab === UI.route && !i.hidden);
  const ind = $('.tab-ind', nav);
  if (act) { ind.style.opacity = 1; ind.style.width = act.offsetWidth + 'px'; ind.style.transform = 'translateX(' + (act.offsetLeft - 3) + 'px)'; } else ind.style.opacity = 0;
}
function renderBanner() {
  const b = $('#banner'); const parts = [];
  if (!S.gate && S.me) {
    const st = syncState();
    if (can('integrations.manage', S.me) && !st.portal_id && !st.connected_at) parts.push('<p><b>HubSpot isn’t connected yet.</b> <span>Calls from Trellus appear here once it is.</span> <a class="btn sm" href="#admin" data-act="goIntegrations">Connect HubSpot</a></p>');
    else if (can('sync.run', S.me) && st.error) parts.push('<p><b>HubSpot sync problem.</b> <span>' + esc(st.error) + '</span> ' + (can('integrations.manage', S.me) ? '<a class="btn sm" href="#admin" data-act="goIntegrations">Open integrations</a>' : '') + '</p>');
    if (S.viewAs && viewer() !== S.me) { const v = viewer(); parts.push('<p><b>Previewing as ' + esc(v.name) + '</b> <span>(' + esc(ROLES[v.role].label) + '). You see their screens. Changes are still made with your own account.</span> <button class="btn sm" data-act="exitPreview">Back to my view</button></p>'); }
  }
  b.innerHTML = parts.join('<div style="height:6px"></div>');
  b.hidden = !parts.length;
}

/* Popovers */
let popEl = null;
function closePop() { if (popEl) { popEl.remove(); popEl = null; } }
function openPop(anchor, html) {
  closePop();
  popEl = document.createElement('div'); popEl.className = 'pop glass'; popEl.setAttribute('role', 'menu'); popEl.innerHTML = html;
  document.body.appendChild(popEl);
  const r = anchor.getBoundingClientRect(), w = popEl.offsetWidth;
  popEl.style.top = (r.bottom + 8) + 'px';
  popEl.style.left = clamp(r.right - w, 8, window.innerWidth - w - 8) + 'px';
  const f = popEl.querySelector('button,a'); if (f) f.focus();
}
function whoMenuHtml() {
  const me = S.me, v = viewer();
  let h = '<div class="pop-head">' + avatar(v, 40) + '<div><b>' + esc(v.name) + '</b><div class="muted" style="font-size:13px">' + esc(v.title || ROLES[v.role].label) + ' · ' + esc(ROLES[v.role].label) + '</div><div class="muted" style="font-size:12.5px">' + esc(v.email) + '</div></div></div>';
  if (can('preview.as', me)) {
    h += '<div class="pop-sec">Preview as</div><div class="pop-list">';
    for (const r of ['admin', 'manager', 'lead', 'rep']) for (const u of D('profiles').filter(x => x.role === r && x.active)) h += '<button class="mi" data-act="previewAs" data-id="' + esc(u.id) + '"' + (v.id === u.id ? ' aria-current="true"' : '') + '>' + avatar(u, 24) + '<span>' + esc(u.name) + '</span><span class="pill" style="margin-left:auto">' + esc(ROLES[u.role].short) + '</span></button>';
    h += '</div>';
  }
  h += '<div class="pop-sec">Account</div><button class="mi" data-act="openWelcome">' + icon('book') + 'Getting started</button><button class="mi" data-act="tourStart">' + icon('eye') + 'Take the tour</button><button class="mi" data-act="openBoard">' + icon('tv') + 'Office wallboard</button><button class="mi" data-act="changeEmail">' + icon('mail') + 'Change my sign-in email</button><button class="mi" data-act="changePw">' + icon('key') + 'Change my password</button><button class="mi" data-act="signOut">' + icon('arrow') + 'Sign out</button>';
  h += can('integrations.manage', me) ? '<button class="mi pop-ver" data-act="openUpdates">' + icon('sync') + '<span>' + esc(versionLabel()) + '</span><span class="s" style="margin-left:auto">What’s new</span></button>' : '<div class="pop-ver">' + esc(versionLabel()) + '</div>';
  return h;
}
function moreMenuHtml() {
  const tabs = allowedTabs().filter(t => (UI.overflow || []).includes(t.id));
  return tabs.map(t => tabHtml(t, 'mi')).join('');
}

/* Sheet */
let sheetOpener = null;
function openSheet(html, opts) {
  opts = opts || {};
  sheetOpener = document.activeElement;
  const sh = $('#sheet');
  sh.innerHTML = html; sh.hidden = false; $('#scrim').hidden = false;
  sh.style.width = opts.wide ? 'min(820px, calc(100vw - 24px))' : '';
  sh.setAttribute('aria-label', opts.label || 'Details');
  document.body.style.overflow = 'hidden';
  drawCharts(sh);
  const f = sh.querySelector('[autofocus]') || sh.querySelector('.x'); if (f) f.focus();
}
function closeSheet() {
  const sh = $('#sheet'); if (sh.hidden) return;
  sh.hidden = true; $('#scrim').hidden = true; sh.innerHTML = ''; document.body.style.overflow = '';
  if (sheetOpener && document.body.contains(sheetOpener)) sheetOpener.focus();
  UI.sheet = null;
}
function sheet(title, sub, body, foot) {
  return '<header><div><h2>' + esc(title) + '</h2>' + (sub ? '<p class="sub">' + sub + '</p>' : '') + '</div><button class="x" data-act="close" aria-label="Close">' + icon('x') + '</button></header><div class="body">' + body + '</div>' + (foot ? '<footer>' + foot + '</footer>' : '');
}

/* Toast */
let toastTimer = 0;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.hidden = false; t.style.animation = 'none'; void t.offsetWidth; t.style.animation = ''; clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 3200); }

/* Tooltip */
const tip = document.createElement('div'); tip.className = 'tip glass'; tip.hidden = true; document.body.appendChild(tip);
document.addEventListener('pointerover', e => { const el = e.target.closest && e.target.closest('[data-tip]'); if (!el) { tip.hidden = true; return; } tip.textContent = el.getAttribute('data-tip'); tip.hidden = false; moveTip(e); });
document.addEventListener('pointermove', e => { if (!tip.hidden) moveTip(e); });
document.addEventListener('scroll', () => { tip.hidden = true; }, true);
function moveTip(e) { const w = tip.offsetWidth, h = tip.offsetHeight; let x = e.clientX + 14, y = e.clientY - h - 12; if (x + w > window.innerWidth - 8) x = e.clientX - w - 14; if (y < 8) y = e.clientY + 18; tip.style.left = x + 'px'; tip.style.top = y + 'px'; }

/* ---------- Charts (drawn after layout so text stays a readable size) ---------- */
const CHM = new Map(); let chN = 0;
function chart(cfg) { const id = 'ch' + (++chN); CHM.set(id, cfg); return '<div class="fig' + (cfg.tall ? ' tall' : '') + (cfg.short ? ' short' : '') + '" data-ch="' + id + '" role="img" aria-label="' + esc(cfg.label || '') + '"></div>'; }
function drawCharts(root) {
  $$('.fig[data-ch]', root || document).forEach(el => { const cfg = CHM.get(el.dataset.ch); if (cfg) el.innerHTML = renderChart(cfg, el.clientWidth || 600, el.clientHeight || 240); });
}
function pruneCharts() { const live = new Set($$('.fig[data-ch]').map(e => e.dataset.ch)); for (const k of CHM.keys()) if (!live.has(k)) CHM.delete(k); }
function niceStep(raw, int) { if (raw <= 0) return 1; const p = Math.pow(10, Math.floor(Math.log10(raw))), n = raw / p; const opts = int && p < 10 ? [1, 2, 5, 10] : [1, 2, 2.5, 5, 10]; for (const o of opts) if (n <= o + 1e-9) return Math.max(int ? 1 : 0, o * p); return 10 * p; }
function niceMax(v) { if (v <= 0) return 1; const p = Math.pow(10, Math.floor(Math.log10(v))); const n = v / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p; }
function renderChart(c, W, H) {
  const fmt = c.fmt || (v => Math.round(v).toLocaleString('en-GB'));
  const L = c.labels, n = L.length;
  const all = [];
  (c.bars || []).forEach(s => all.push(...s.values.filter(v => v != null)));
  (c.lines || []).forEach(s => all.push(...s.values.filter(v => v != null)));
  if (c.target) all.push(c.target);
  const isInt = all.every(v => Number.isInteger(v));
  const step = niceStep(Math.max(1, ...all) * 1.05 / 4, isInt), yMax = step * 4;
  const yLen = Math.max(...[0, 1, 2, 3, 4].map(k => String(fmt(yMax * k / 4)).length));
  const pl = Math.max(30, yLen * 7.2 + 12), pr = 8, pt = 12, pb = 26;
  const iw = W - pl - pr, ih = H - pt - pb, band = iw / n;
  const y = v => pt + ih - (v / yMax) * ih, xc = i => pl + band * i + band / 2;
  let g = '';
  for (let k = 0; k <= 4; k++) { const v = yMax * k / 4, yy = y(v); g += '<line x1="' + pl + '" x2="' + (W - pr) + '" y1="' + yy + '" y2="' + yy + '" stroke="rgba(242,233,223,' + (k ? .07 : .18) + ')"/>'; g += '<text x="' + (pl - 8) + '" y="' + (yy + 4) + '" text-anchor="end">' + esc(fmt(v)) + '</text>'; }
  const every = Math.ceil(n / Math.max(1, Math.floor(iw / 46)));
  L.forEach((l, i) => { if ((n - 1 - i) % every === 0) { const x = xc(i), w = String(l).length * 3.4; const anc = x + w > W - 2 ? 'end' : x - w < 2 ? 'start' : 'middle'; g += '<text x="' + (anc === 'end' ? W - 2 : anc === 'start' ? 2 : x) + '" y="' + (H - 7) + '" text-anchor="' + anc + '">' + esc(l) + '</text>'; } });
  const bars = c.bars || [], nb = bars.length;
  if (nb) {
    const gw = Math.min(band * .68, 30 * nb), bw = (gw - (nb - 1) * 2) / nb;
    bars.forEach((s, si) => s.values.forEach((v, i) => {
      if (!v) return; const x = xc(i) - gw / 2 + si * (bw + 2), top = y(v), h = pt + ih - top, r = Math.min(4, bw / 2, h);
      g += '<path d="M' + x + ',' + (pt + ih) + 'V' + (top + r) + 'Q' + x + ',' + top + ' ' + (x + r) + ',' + top + 'H' + (x + bw - r) + 'Q' + (x + bw) + ',' + top + ' ' + (x + bw) + ',' + (top + r) + 'V' + (pt + ih) + 'Z" fill="' + s.colour + '"' + (s.faded && s.faded[i] ? ' opacity=".45"' : '') + '/>';
    }));
  }
  if (c.target) { const ty = y(c.target); g += '<line x1="' + pl + '" x2="' + (W - pr) + '" y1="' + ty + '" y2="' + ty + '" stroke="#f2e9df" stroke-opacity=".55" stroke-dasharray="4 4"/><text x="' + (W - pr) + '" y="' + (ty - 6) + '" text-anchor="end" class="vl">' + esc(c.targetLabel || 'Target') + '</text>'; }
  (c.lines || []).forEach(s => {
    let d = '', pts = '';
    s.values.forEach((v, i) => { if (v == null) return; d += (d ? 'L' : 'M') + xc(i).toFixed(1) + ',' + y(v).toFixed(1); if (!s.dash && n <= 31) pts += '<circle cx="' + xc(i) + '" cy="' + y(v) + '" r="3.5" fill="' + s.colour + '" stroke="#111419" stroke-width="2"/>'; });
    g += '<path d="' + d + '" fill="none" stroke="' + s.colour + '" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"' + (s.dash ? ' stroke-dasharray="5 5" stroke-opacity=".8"' : '') + '/>' + pts;
    if (s.endLabel) { const li = s.values.map((v, i) => v == null ? -1 : i).filter(i => i >= 0).pop(); if (li != null && li >= 0) g += '<text x="' + Math.min(xc(li) + 8, W - pr - 2) + '" y="' + (y(s.values[li]) - 8) + '" text-anchor="end" class="vl">' + esc(s.name) + '</text>'; }
  });
  L.forEach((l, i) => {
    const rows = [l];
    bars.forEach(s => rows.push(s.name + ': ' + (s.values[i] == null ? '—' : fmt(s.values[i]))));
    (c.lines || []).forEach(s => rows.push(s.name + ': ' + (s.values[i] == null ? '—' : fmt(s.values[i]))));
    if (c.extra && c.extra[i]) rows.push(c.extra[i]);
    g += '<rect x="' + (pl + band * i) + '" y="' + pt + '" width="' + band + '" height="' + ih + '" fill="transparent" class="hit" data-tip="' + esc(rows.join('\n')) + '"/>';
  });
  return '<svg viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '">' + g + '</svg>';
}
function ring(p, colour, label, size) {
  size = size || 86; const r = size / 2 - 7, C = 2 * Math.PI * r, v = clamp(p, 0, 1);
  return '<div class="ring" style="width:' + size + 'px;height:' + size + 'px"><svg viewBox="0 0 ' + size + ' ' + size + '" width="' + size + '" height="' + size + '"><circle cx="' + size / 2 + '" cy="' + size / 2 + '" r="' + r + '" fill="none" stroke="rgba(255,255,255,.08)" stroke-width="8"/><circle cx="' + size / 2 + '" cy="' + size / 2 + '" r="' + r + '" fill="none" stroke="' + colour + '" stroke-width="8" stroke-linecap="round" stroke-dasharray="' + (C * v).toFixed(1) + ' ' + C.toFixed(1) + '"/></svg><b>' + esc(label) + '</b></div>';
}
function legend(items) { return '<div class="legend">' + items.map(i => '<span><i style="background:' + i[1] + (i[2] ? ';height:2px;border-radius:0;vertical-align:3px' : '') + '"></i>' + esc(i[0]) + '</span>').join('') + '</div>'; }
function hbars(rows, opts) {
  opts = opts || {}; const max = Math.max(1, ...rows.map(r => r.max != null ? r.max : r.v));
  return '<div class="hrows' + (opts.cls ? ' ' + opts.cls : '') + '">' + rows.map(r => '<div class="hrow" data-tip="' + esc(r.tip || (r.l + ': ' + (r.vl || r.v))) + '"><span>' + esc(r.l) + '</span><span class="track"><i class="' + (r.c || '') + '" style="width:' + (r.v / max * 100).toFixed(1) + '%"></i></span><span class="num">' + esc(r.vl != null ? r.vl : r.v) + '</span></div>').join('') + '</div>';
}
const COL = { s1: '#4c7dff', s2: '#fe6924', s3: '#2fb880', s4: '#9a6bff', ink: '#f2e9df' };
const TGT = () => Object.assign({ dials: 80, conversations: 8, bookingsWeek: 5 }, settings().targets || {});

/* Small builders */
function kpi(label, value, foot, extra) { return '<div class="card glass kpi">' + '<div class="lbl"><span>' + esc(label) + '</span>' + (extra || '') + '</div><div class="val">' + value + '</div>' + (foot ? '<div class="foot">' + foot + '</div>' : '') + '</div>'; }
function kpiRing(label, value, foot, p, colour) { return '<div class="card glass kpi kpi-ring"><div><div class="lbl"><span>' + esc(label) + '</span></div><div class="val">' + value + '</div>' + (foot ? '<div class="foot">' + foot + '</div>' : '') + '</div>' + ring(p, colour || COL.s2, Math.round(clamp(p, 0, 9.99) * 100) + '%', 66) + '</div>'; }
function head(title, sub, actions) { return '<div class="head"><div><h1>' + esc(title) + '</h1>' + (sub ? '<p>' + sub + '</p>' : '') + '</div>' + (actions ? '<div class="actions">' + actions + '</div>' : '') + '</div>'; }
function seg(name, options, cur) { return '<div class="seg" role="group">' + options.map(o => '<button type="button" data-act="seg" data-seg="' + name + '" data-v="' + esc(o[0]) + '" aria-pressed="' + (cur === o[0]) + '">' + esc(o[1]) + '</button>').join('') + '</div>'; }
function opt(v, l, cur) { return '<option value="' + esc(v) + '"' + (String(cur) === String(v) ? ' selected' : '') + '>' + esc(l) + '</option>'; }
function field(label, inner) { return '<div><label class="lb">' + esc(label) + '</label>' + inner + '</div>'; }
function empty(msg) { return '<div class="empty">' + msg + '</div>'; }
function card(title, sub, body, right, cls) { return '<section class="card glass ' + (cls || '') + '"><header><div><h2>' + esc(title) + '</h2>' + (sub ? '<p class="sub">' + sub + '</p>' : '') + '</div>' + (right || '') + '</header>' + body + '</section>'; }

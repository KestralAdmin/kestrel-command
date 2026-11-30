/* ---------- Sign-in, first-run setup and setting a password ---------- */
const STAR = '<svg class="gate-star" viewBox="-30 -20 345 290"><use href="#star"/></svg>';
function gateHtml() {
  const g = S.gate, msg = S.authMsg ? '<div class="block mt">' + esc(S.authMsg) + '</div>' : '';
  if (g === 'loading') return '<div class="loading glass"><svg class="spin" viewBox="-30 -20 345 290"><use href="#star"/></svg><p>Opening the command station…</p></div>';
  if (g === 'config') return '<div class="gate glass">' + STAR + '<h1>Not connected</h1><p class="muted">This copy of Kestrel Command has no database settings. Deploy it with the GitHub workflow so config.js is written.</p></div>';
  if (g === 'offline') return '<div class="gate glass">' + STAR + '<h1>Can’t reach the server</h1><p class="muted">Check your connection, then reload the page.</p>' + msg + '</div>';
  if (g === 'setup') return '<div class="signin-wrap"><div class="gate glass signin">' + STAR + '<h1>Set up Kestrel Command</h1><p class="muted">Create the owner account. You’ll be the admin and can invite your team straight after.</p>' +
    '<form class="form" data-form="setup">' + field('Setup code', '<input class="field mono" data-k="su_code" autocomplete="off" required autofocus>') + '<p class="s" style="margin:-6px 0 0">The KESTREL_SETUP_CODE you saved in GitHub.</p>' +
    field('Your name', '<input class="field" data-k="su_name" autocomplete="name" required>') + field('Work email', '<input class="field" type="email" data-k="su_email" autocomplete="username" required>') +
    '<div class="row">' + field('Password', '<input class="field" type="password" data-k="su_pw" autocomplete="new-password" minlength="10" required>') + field('Type it again', '<input class="field" type="password" data-k="su_pw2" autocomplete="new-password" minlength="10" required>') + '</div><p class="s" style="margin:0">At least 10 characters.</p>' +
    '<button class="btn primary big wide" type="submit">Create the owner account</button></form>' + msg + '</div><p class="ver-foot">Kestrel Command · ' + esc(versionLabel()) + '</p></div>';
  if (g === 'set-password') return '<div class="signin-wrap"><div class="gate glass signin">' + STAR + '<h1>Choose your password</h1><p class="muted">' + esc(S.session && S.session.user ? S.session.user.email : '') + '</p>' +
    '<form class="form" data-form="setPassword"><div class="row">' + field('New password', '<input class="field" type="password" data-k="np_pw" autocomplete="new-password" minlength="10" required autofocus>') + field('Type it again', '<input class="field" type="password" data-k="np_pw2" autocomplete="new-password" minlength="10" required>') + '</div><p class="s" style="margin:0">At least 10 characters. You’ll sign in with your email and this password from now on.</p>' +
    '<button class="btn primary big wide" type="submit">Save and continue</button></form>' + msg + '</div></div>';
  if (g === 'inactive') return '<div class="gate glass">' + STAR + '<h1>Your account is switched off</h1><p class="muted">Ask your admin if you think this is a mistake.</p><div class="actions mt" style="justify-content:center"><button class="btn" data-act="signOut">Sign out</button></div></div>';
  if (g === 'noprofile') return '<div class="gate glass">' + STAR + '<h1>No Kestrel account</h1><p class="muted">You’re signed in, but there’s no Kestrel account for this email. Ask your admin to invite you.</p><div class="actions mt" style="justify-content:center"><button class="btn" data-act="signOut">Sign out</button></div></div>';
  // Sign in
  return '<div class="signin-wrap"><div class="gate glass signin">' + STAR + '<h1>Sign in to Kestrel Command</h1><p class="muted">' + esc((S.status && S.status.company) || 'Kestrel') + ' internal sales platform.</p>' +
    '<form class="form" data-form="signin" autocomplete="on">' + field('Work email', '<input class="field" type="email" data-k="si_email" autocomplete="username" value="' + esc(UI.signinEmail || '') + '" required autofocus>') + field('Password', '<input class="field" type="password" data-k="si_pw" autocomplete="current-password" required>') +
    '<button class="btn primary big wide" type="submit">Sign in</button></form>' + msg +
    '<div class="signin-foot"><p class="s">New here, or forgotten your password? Ask your admin for a sign-in link.</p></div></div><p class="ver-foot">Kestrel Command · ' + esc(versionLabel()) + '</p></div>';
}

async function doSignin(btn) {
  const email = $('[data-k="si_email"]').value.trim().toLowerCase(), pw = $('[data-k="si_pw"]').value;
  UI.signinEmail = email;
  await act(btn, async () => {
    const { error } = await sb.auth.signInWithPassword({ email, password: pw });
    if (error) { S.authMsg = /invalid/i.test(error.message) ? 'That email and password don’t match.' : /banned|disabled/i.test(error.message) ? 'Your account is switched off.' : friendly(error); renderView(true); return; }
    S.authMsg = '';
  });
}
async function doSetup(btn) {
  const v = k => ($('[data-k="' + k + '"]') || {}).value || '';
  if (v('su_pw').length < 10) { toast('Use a password of at least 10 characters.'); return; }
  if (v('su_pw') !== v('su_pw2')) { toast('The two passwords don’t match.'); return; }
  await act(btn, async () => {
    await fn('admin', { action: 'bootstrap', setup_code: v('su_code').trim(), name: v('su_name').trim(), email: v('su_email').trim().toLowerCase(), password: v('su_pw') });
    S.status = Object.assign({}, S.status, { initialised: true });
    const { error } = await sb.auth.signInWithPassword({ email: v('su_email').trim().toLowerCase(), password: v('su_pw') });
    if (error) throw new Error(friendly(error));
  });
}
async function doSetPassword(btn) {
  const a = $('[data-k="np_pw"]').value, b = $('[data-k="np_pw2"]').value;
  if (a.length < 10) { toast('Use at least 10 characters.'); return; }
  if (a !== b) { toast('The two passwords don’t match.'); return; }
  await act(btn, async () => {
    const { error } = await sb.auth.updateUser({ password: a });
    if (error) throw new Error(friendly(error));
    UI.mustSetPassword = false; S.authMsg = '';
    toast('Password saved.');
    await enterApp();
  });
}
async function doChangePw(btn) {
  const a = $('[data-k="cp_pw"]').value, b = $('[data-k="cp_pw2"]').value;
  if (a.length < 10) { toast('Use at least 10 characters.'); return; }
  if (a !== b) { toast('The two passwords don’t match.'); return; }
  await act(btn, async () => { const { error } = await sb.auth.updateUser({ password: a }); if (error) throw new Error(friendly(error)); closeSheet(); toast('Password changed.'); });
}

/* After Supabase confirms who this is: load their Kestrel account and data. */
let entering = null;
function enterApp() { if (!entering) entering = enterAppInner().finally(() => { entering = null; }); return entering; }
async function enterAppInner() {
  const { data } = await sb.auth.getSession();
  S.session = data.session;
  if (!S.session) { S.gate = 'signin'; renderAll(); return; }
  if (UI.mustSetPassword) { S.gate = 'set-password'; renderAll(); return; }
  const r = await sb.from('profiles').select('*').eq('id', S.session.user.id).maybeSingle();
  if (r.error) { S.gate = 'offline'; S.authMsg = friendly(r.error); renderAll(); return; }
  if (!r.data) { S.gate = r.error ? 'offline' : 'noprofile'; renderAll(); return; }
  S.me = r.data;
  if (!S.me.active) { S.gate = 'inactive'; renderAll(); return; }
  S.gate = 'loading'; renderAll();
  await loadAll();
  S.me = byId('profiles', S.me.id) || S.me;
  if (!UI.signedInLogged) { UI.signedInLogged = true; sb.rpc('touch_sign_in').then(() => {}, () => {}); }
  subscribe();
  S.gate = null;
  renderAll();
  maybeWelcome();
}

async function boot() {
  const h = location.hash.replace('#', '');
  const tv = /^board=([0-9a-f]{20,200})$/i.exec(h);
  if (tv && sb) return startBoard({ token: tv[1] });
  if (/error_description=/.test(h)) {
    const p = new URLSearchParams(h);
    S.authMsg = /expired/i.test(p.get('error_description') || '') ? 'That sign-in link has expired. Ask your admin for a new one.' : (p.get('error_description') || 'That sign-in link didn’t work.').replace(/\+/g, ' ');
  }
  if (/type=(recovery|invite)/.test(h)) UI.mustSetPassword = true;
  if (TABS.some(t => t.id === h)) UI.route = h;
  if (!sb) { S.gate = 'config'; renderAll(); return; }
  sb.auth.onAuthStateChange((event, session) => {
    S.session = session;
    if (event === 'PASSWORD_RECOVERY') { UI.mustSetPassword = true; setTimeout(enterApp, 0); }
    else if (event === 'SIGNED_IN' && !S.me) setTimeout(enterApp, 0);
    else if (event === 'SIGNED_OUT') { S.me = null; S.viewAs = null; S.gate = 'signin'; if (channel) { sb.removeChannel(channel); channel = null; } TABLES.forEach(t => setRows(t, [])); renderAll(); }
  });
  try {
    const st = await sb.rpc('kestrel_status');
    if (st.error) throw st.error;
    S.status = st.data;
  } catch (e) { S.gate = 'offline'; S.authMsg = friendly(e); renderAll(); return; }
  if (!S.status.initialised) { S.gate = 'setup'; renderAll(); return; }
  const { data } = await sb.auth.getSession();
  if (data.session) await enterApp(); else { S.gate = 'signin'; renderAll(); }
  if (/access_token=|error_description=/.test(location.hash)) { try { history.replaceState(null, '', location.pathname + location.search + '#' + UI.route); } catch (e) { /* ignore */ } }
}

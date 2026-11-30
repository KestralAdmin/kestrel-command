// Browser tests for the front end, using a fake Supabase client and made-up data.
const { chromium } = require('/opt/node-tools/node_modules/playwright');
const fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '../../web');
const FAKE = fs.readFileSync(path.join(__dirname, 'fake-supabase.js'), 'utf8');
const SEED = fs.readFileSync(path.join(__dirname, 'seed.json'), 'utf8');
const OUT = process.env.OUT || '/tmp/kp-shots';
fs.mkdirSync(OUT, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };

async function page(browser, opts = {}) {
  const ctx = await browser.newContext({ viewport: opts.viewport || { width: 1440, height: 900 }, deviceScaleFactor: opts.mobile ? 2 : 1, isMobile: !!opts.mobile, hasTouch: !!opts.mobile });
  await ctx.route('**/*', route => {
    const u = new URL(route.request().url());
    if (u.hostname !== 'kestrel.test') return route.abort();
    let p = u.pathname === '/' ? '/index.html' : u.pathname;
    if (opts.version && p === '/version.json') return route.fulfill({ contentType: 'application/json', body: JSON.stringify(opts.version) });
    if (opts.version && p === '/index.html') return route.fulfill({ contentType: 'text/html', body: fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').replace('<meta name="kestrel-version" content="dev">', '<meta name="kestrel-version" content="18">') });
    if (p === '/vendor/supabase.js') return route.fulfill({ contentType: 'text/javascript', body: 'window.__SEED__=' + SEED + ';' + (opts.empty ? 'window.__EMPTY__=true;' : '') + (opts.board ? 'window.__BOARD__=' + JSON.stringify(opts.board) + ';' : '') + FAKE });
    if (p === '/config.js') return route.fulfill({ contentType: 'text/javascript', body: 'window.KESTREL={supabaseUrl:"https://example.supabase.co",supabaseKey:"sb_publishable_test",siteUrl:"https://kestrel.test"};' });
    const f = path.join(ROOT, p);
    if (!fs.existsSync(f)) return route.fulfill({ status: 404, body: 'nf' });
    const type = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' }[path.extname(f)] || 'text/plain';
    route.fulfill({ contentType: type, body: fs.readFileSync(f) });
  });
  const pg = await ctx.newPage();
  pg.errors = [];
  pg.on('pageerror', e => pg.errors.push(e.message));
  pg.on('console', m => { if (m.type() === 'error' && !m.text().includes('ERR_FAILED')) pg.errors.push(m.text()); });
  await pg.goto('https://kestrel.test/' + (opts.hash || ''));
  await sleep(400);
  return pg;
}
async function signIn(pg, who) {
  await pg.fill('[data-k="si_email"]', who + '@kestrel.test');
  await pg.fill('[data-k="si_pw"]', 'password123!');
  await pg.click('[data-form="signin"] [type="submit"]');
  await sleep(900);
}
const tabs = pg => pg.evaluate(() => [...document.querySelectorAll('#tabs .tab[data-tab]')].map(a => a.dataset.tab).join(','));
const text = (pg, s) => pg.evaluate(s => (document.querySelector(s) || {}).innerText || '', s);
async function visit(pg, route, shot) { await pg.evaluate(r => { location.hash = r; }, '#' + route); await sleep(450); if (shot) await pg.screenshot({ path: OUT + '/' + shot + '.png', fullPage: true }); return text(pg, '#view'); }

(async () => {
  const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome' });
  const errs = [];

  // First run: owner setup screen
  const s0 = await page(browser, { empty: true });
  ok((await text(s0, '#view')).includes('Set up Kestrel Command'), 'first run shows owner setup');
  await s0.screenshot({ path: OUT + '/setup.png' });
  ok(!(await s0.evaluate(() => !!document.getElementById('boot'))), 'boot screen is gone once the app is ready');

  // Boot screen: the logo in the middle, then it fades to the app
  const bt = await page(browser, { hash: '?splash' });
  ok(await bt.evaluate(() => { const b = document.getElementById('boot'); return !!b && getComputedStyle(b).opacity === '1' && !!b.querySelector('.boot-star'); }), 'boot screen shows the logo while the app starts');
  await sleep(2400);
  ok(!(await bt.evaluate(() => !!document.getElementById('boot'))), 'boot screen fades away after it plays');
  ok((await text(bt, '#view')).includes('Sign in to Kestrel Command'), 'app is ready under the boot screen');
  errs.push(...bt.errors);
  errs.push(...s0.errors);

  // Version: the number shows, and a newer deploy offers a reload
  const vp = await page(browser, { version: { version: 19, sha: 'abc1234', built_at: new Date().toISOString(), updates: [{ version: 19, sha: 'abc1234', date: new Date().toISOString(), message: 'Guided tour and version numbers' }, { version: 18, sha: 'def5678', date: new Date(Date.now() - 3600e3).toISOString(), message: 'Trellus summaries and transcripts' }] } });
  ok((await text(vp, '#view')).includes('Version 18'), 'sign-in screen shows the version');
  ok((await text(vp, '#updatebar')).includes('Version 19 is ready'), 'a newer version offers a reload');
  await vp.screenshot({ path: OUT + '/update-ready.png' });
  await signIn(vp, 'evan'); await vp.click('#sheet [data-act="close"]'); await sleep(200);
  await vp.click('[data-act="whoMenu"]'); await sleep(150); await vp.click('.pop [data-act="openUpdates"]'); await sleep(300);
  ok((await text(vp, '#sheet')).includes('Trellus summaries and transcripts') && (await text(vp, '#sheet')).includes('You’re on this one'), 'updates list shows each version');
  errs.push(...vp.errors);

  // A TV opens the board with its link and sees nothing else
  const tvTok = 'ab12'.repeat(12);
  const tv = await page(browser, { hash: '#board=' + tvTok, board: { token: tvTok, created_at: new Date().toISOString(), last_seen_at: null }, viewport: { width: 1920, height: 1080 } });
  await sleep(500);
  ok(!!(await tv.$('#board .bd-count')) && !(await tv.$('[data-act="closeBoard"]')), 'TV link opens the board without signing in');
  ok(await tv.evaluate(() => getComputedStyle(document.querySelector('.top')).display === 'none' && !document.querySelector('[data-form="signin"]')), 'TV link shows nothing but the board');
  await tv.screenshot({ path: OUT + '/wallboard-tv.png' });
  errs.push(...tv.errors);
  const tvOff = await page(browser, { hash: '#board=' + 'cd34'.repeat(12) });
  await sleep(400);
  ok((await text(tvOff, '#board')).includes('turned off'), 'an old TV link says it has been turned off');
  errs.push(...tvOff.errors);

  // Sign-in
  const a = await page(browser);
  await a.screenshot({ path: OUT + '/signin.png' });
  ok((await text(a, '#view')).includes('Sign in to Kestrel Command'), 'sign-in screen');
  await a.fill('[data-k="si_email"]', 'evan@kestrel.test'); await a.fill('[data-k="si_pw"]', 'wrong'); await a.click('[data-form="signin"] [type="submit"]'); await sleep(300);
  ok((await text(a, '#view')).includes('don’t match'), 'wrong password message');
  await signIn(a, 'evan');
  ok((await text(a, '#sheet')).includes('Welcome to Kestrel Command, Evan'), 'first sign-in opens the welcome guide');
  ok((await a.$$('#sheet .wstep')).length >= 8, 'owner sees their first steps');
  await a.screenshot({ path: OUT + '/admin-welcome.png' });
  ok(!!(await a.$('#sheet [data-act="tourStart"]')), 'welcome guide offers the tour');
  await a.click('#sheet [data-act="close"]'); await sleep(200);

  // Guided tour, from the account menu
  await a.click('[data-act="whoMenu"]'); await sleep(150); await a.click('.pop [data-act="tourStart"]'); await sleep(500);
  const tourN = await a.evaluate(() => Number((document.querySelector('.tour-count') || {}).textContent.split(' of ')[1]));
  ok(tourN >= 10, 'owner tour has its steps: ' + tourN);
  let holes = 0;
  for (let i = 1; i < tourN; i++) {
    await a.click('.tour [data-act="tourNext"]'); await sleep(450);
    const h = await a.evaluate(() => { const r = document.querySelector('.tour-hole').getBoundingClientRect(); const p = document.querySelector('.tour-pop').getBoundingClientRect(); return { w: r.width, inView: p.top >= 0 && p.bottom <= innerHeight && p.left >= 0 && p.right <= innerWidth }; });
    if (h.w > 0) holes++;
    if (!h.inView) ok(false, 'tour card stays on screen at step ' + (i + 1));
    if (i === 3) await a.screenshot({ path: OUT + '/tour-tab.png' });
    if (i === tourN - 3) await a.screenshot({ path: OUT + '/tour-late.png' });
  }
  ok(holes >= tourN - 3, 'each tour step lights up its part of the screen: ' + holes);
  await a.click('.tour [data-act="tourNext"]'); await sleep(300);
  ok(!(await a.$('.tour')), 'Finish closes the tour');
  ok(await a.evaluate(() => !document.querySelector('#view .wstep:not(.done) [data-act="tourStart"]')), 'tour step ticks itself off');

  // Office wallboard, opened from the dashboard
  await a.click('[data-act="openBoard"]'); await sleep(600);
  ok((await text(a, '#board')).toLowerCase().includes('dials today') && (await a.$$('#board .bd-row')).length >= 3, 'wallboard shows dials and the leaderboard');
  ok((await a.$$('#board .bd-cell')).length === 55 && !!(await a.$('#board .bd-cell.best')), 'wallboard heat map marks the best hour');
  await a.screenshot({ path: OUT + '/wallboard.png' });
  await a.evaluate(() => { const db = window.__DB__; db.bookings.push(Object.assign({}, db.bookings[0], { id: 'b-new', setter_id: 'u-tom', client_id: 'c-linden', created_at: new Date().toISOString(), qa_status: 'pending', decision: 'pending', decision_at: null })); document.dispatchEvent(new Event('visibilitychange')); });
  await sleep(1300);
  ok((await text(a, '.cele')).includes('Tom booked a call') && (await text(a, '.cele')).includes('Linden People Partners'), 'a new booking plays the celebration');
  await a.screenshot({ path: OUT + '/wallboard-celebration.png' });
  await sleep(6000);
  ok(!(await a.$('.cele')), 'the celebration clears itself');
  ok((await text(a, '#board .bd-feed')).includes('Tom booked a call for Linden People Partners'), 'the booking joins today’s feed');
  await a.mouse.move(400, 300); await sleep(100);
  ok(await a.evaluate(() => !document.querySelector('#board').classList.contains('idle')), 'moving the mouse brings the buttons back');
  await a.keyboard.press('Escape'); await sleep(200);
  ok(!(await a.$('#board')), 'Escape closes the wallboard');

  // The TV link, from Admin > Accounts
  await visit(a, 'admin'); await a.click('[data-act="seg"][data-seg="admin"][data-v="accounts"]'); await sleep(300);
  ok((await text(a, '#view')).includes('Office wallboard'), 'admin sees the wallboard card');
  await a.click('[data-act="boardLink"]'); await sleep(400);
  ok((await a.inputValue('[data-k="bl_url"]')).includes('#board=ab12ab12'), 'admin gets a TV link');
  await a.keyboard.press('Escape'); await sleep(200);
  ok((await text(a, '#view')).includes('A TV link is on'), 'the card shows the link is on');
  await visit(a, 'command');

  // Version number and updates
  await a.click('[data-act="whoMenu"]'); await sleep(150);
  ok((await text(a, '.pop')).includes('Development copy'), 'account menu shows the version');
  await a.keyboard.press('Escape');
  ok((await text(a, '#view')).includes('Getting started'), 'checklist card on the dashboard');
  ok((await tabs(a)).startsWith('command'), 'admin signed in: ' + await tabs(a));
  const all = ['command', 'calls', 'bookings', 'clients', 'campaigns', 'team', 'money', 'reports', 'pipeline', 'compliance', 'earnings', 'playbook', 'admin'];
  for (const r of all) { const t = await visit(a, r, 'admin-' + r); ok(t.length > 50 && !t.includes('Something went wrong'), 'admin ' + r + ' renders'); }
  // Calls feed and call sheet
  await visit(a, 'calls'); await sleep(300);
  const callRows = await a.$$eval('#view tbody tr', r => r.length);
  ok(callRows > 0, 'calls listed: ' + callRows);
  await a.click('#view tbody tr'); await sleep(400);
  ok((await text(a, '#sheet')).includes('Summary and notes'), 'call sheet opens');
  ok((await text(a, '#sheet')).includes('Contract ends in March'), 'HTML notes shown as text');
  await a.screenshot({ path: OUT + '/admin-call-sheet.png' });
  await a.keyboard.press('Escape');
  // Admin: integrations, invite
  await visit(a, 'admin'); await a.click('[data-act="seg"][data-v="integrations"]'); await sleep(300);
  await sleep(300);
  ok(/With a recording/.test(await text(a, '#view')), 'Trellus card shows what’s coming through from HubSpot');
  await a.screenshot({ path: OUT + '/admin-integrations.png', fullPage: true });
  await a.click('[data-act="loadOutcomes"]'); await sleep(400);
  ok((await a.$$('[data-disp]')).length >= 4, 'outcomes loaded for mapping');
  await a.click('[data-act="saveOutcomes"]'); await sleep(400);
  await a.click('[data-act="seg"][data-v="accounts"]'); await sleep(200);
  await a.click('[data-act="inviteUser"]'); await sleep(200);
  await a.fill('[data-k="iv_name"]', 'Chloe Evans'); await a.fill('[data-k="iv_email"]', 'chloe@kestrel.test'); await a.selectOption('[data-k="iv_lead"]', 'u-marcus');
  await a.click('[data-act="doInvite"]'); await sleep(500);
  ok((await text(a, '#sheet')).includes('Sign-in link for Chloe Evans'), 'invite shows sign-in link');
  await a.screenshot({ path: OUT + '/admin-invite-link.png' });
  await a.keyboard.press('Escape');
  await a.click('[data-act="seg"][data-v="clearance"]'); await sleep(200);
  await a.screenshot({ path: OUT + '/admin-clearance.png', fullPage: true });
  // Campaign detail
  await visit(a, 'campaigns'); await a.click('#view tbody tr'); await sleep(500);
  ok((await text(a, '#view')).includes('Why people were left out'), 'campaign detail');
  await a.screenshot({ path: OUT + '/admin-campaign.png', fullPage: true });
  await a.click('[data-act="editCampaign"][data-id]'); await sleep(300);
  await a.fill('[data-k="cm_list"]', 'IT'); await sleep(600);
  ok((await a.$$('[data-act="pickList"]')).length === 2, 'HubSpot list search');
  await a.click('[data-act="addStep"]'); await sleep(100);
  ok((await a.$$('.step-edit')).length === 3, 'add email step');
  await a.screenshot({ path: OUT + '/admin-campaign-edit.png' });
  await a.keyboard.press('Escape');
  // Money: draft invoice
  await visit(a, 'money');
  const drafts = await a.$$('[data-act="draftInvoice"]');
  ok(drafts.length >= 1, 'invoice proposals: ' + drafts.length);
  if (drafts.length) { await drafts[0].click(); await sleep(500); ok((await text(a, '#sheet')).includes('Invoice KES-'), 'invoice drafted'); await a.keyboard.press('Escape'); }
  errs.push(...a.errors);

  // Team leader
  const l = await page(browser); await signIn(l, 'marcus');
  ok(await tabs(l) === 'command,calls,team,bookings,pipeline,earnings,playbook', 'lead tabs: ' + await tabs(l));
  await l.screenshot({ path: OUT + '/lead-command.png', fullPage: true });
  await visit(l, 'bookings');
  const qaRows = await l.$$eval('#view tbody tr', r => r.length);
  ok(qaRows === 3, 'lead sees 2 to check and 1 sent back: ' + qaRows);
  await l.click('#view tbody tr'); await sleep(300);
  for (const cb of await l.$$('[data-qa]')) await cb.check();
  await l.click('[data-act="qa"][data-v="pass"]'); await sleep(400);
  ok((await text(l, '#sheet')).includes('Passed'), 'lead passes a booking');
  await l.keyboard.press('Escape');
  await visit(l, 'team'); await l.click('#view tbody tr'); await sleep(400);
  ok((await text(l, '#sheet')).includes('Coaching notes'), 'person sheet');
  await l.screenshot({ path: OUT + '/lead-person.png' });
  await l.keyboard.press('Escape');
  await visit(l, 'calls'); await sleep(300); await l.click('#view tbody tr'); await sleep(400);
  ok(!!(await l.$('[data-act="saveReview"]')), 'lead can review a team call');
  await l.selectOption('[data-score="opening"]', '4'); await l.fill('[data-k="rv_comment"]', 'Good opener');
  await l.click('[data-act="saveReview"]'); await sleep(400);
  ok((await text(l, '#sheet')).includes('Good opener'), 'review saved');
  await l.keyboard.press('Escape');
  errs.push(...l.errors);

  // Rep
  const r = await page(browser); await signIn(r, 'tom');
  ok((await text(r, '#sheet')).includes('Book anyone who says yes'), 'rep welcome guide explains their day');
  await r.click('#sheet [data-act="close"]'); await sleep(200);
  await r.click('[data-act="wHide"]'); await sleep(200);
  ok(!(await text(r, '#view')).includes('Getting started'), 'checklist can be hidden');
  await sleep(300);
  ok(/Finish booking|to finish booking/.test(await text(r, '#view')), 'meetings logged from calls ask to be booked');
  await r.click('[data-act="goAlert"][data-go="book"]'); await sleep(500);
  ok((await r.inputValue('[data-k="bk_notes"]')).includes('Spoke to the MD'), 'booking notes filled in from the call summary');
  ok(!(await r.inputValue('[data-k="bk_notes"]')).includes('Transcript'), 'booking notes leave out the transcript');
  await r.keyboard.press('Escape'); await sleep(200);
  ok(await tabs(r) === 'command,calls,bookings,earnings,playbook', 'rep tabs: ' + await tabs(r));
  await r.screenshot({ path: OUT + '/rep-command.png', fullPage: true });
  await visit(r, 'admin');
  ok(!(await text(r, '#view')).includes('Accounts and sign-in links'), 'rep cannot open admin');
  await visit(r, 'calls'); await sleep(300);
  const repCalls = await r.evaluate(() => [...document.querySelectorAll('#view tbody tr')].every(tr => tr.innerText.includes('Tom')));
  ok(repCalls, 'rep sees only own calls');
  await r.evaluate(() => { const tr = [...document.querySelectorAll('#view tbody tr')].find(t => /meeting/i.test(t.innerText)); if (tr) tr.click(); }); await sleep(500);
  ok(await r.evaluate(() => !!document.querySelector('#sheet details.tx .transcript b')), 'call shows the Trellus transcript with speakers');
  await r.screenshot({ path: OUT + '/call-transcript.png' });
  await r.keyboard.press('Escape'); await sleep(200);
  await r.click('#view tbody tr'); await sleep(400);
  await r.click('#sheet [data-act="bookFromCall"]'); await sleep(400);
  ok((await r.inputValue('[data-k="bk_firm"]')).length > 0, 'booking prefilled from call');
  await r.fill('[data-k="bk_need"]', 'Contract ends in March');
  await r.click('[data-act="saveBooking"]'); await sleep(500);
  ok((await text(r, '#toast')).includes('Booked'), 'rep books a call');
  await visit(r, 'bookings', 'rep-bookings');
  await r.click('[data-act="newBooking"]'); await sleep(300);
  await r.fill('[data-k="bk_find"]', 'Oliver'); await sleep(800);
  await r.click('[data-act="pickContact"]'); await sleep(200);
  ok((await r.inputValue('[data-k="bk_firm"]')) === 'Calder Accountants Ltd', 'HubSpot contact search fills the form');
  await r.keyboard.press('Escape');
  await visit(r, 'earnings', 'rep-earnings');
  errs.push(...r.errors);

  // Manager
  const m = await page(browser); await signIn(m, 'hannah');
  ok(!(await tabs(m)).includes('admin'), 'manager has no admin tab');
  await visit(m, 'bookings'); await m.click('[data-act="seg"][data-v="waiting"]'); await sleep(200);
  await m.click('#view tbody tr'); await sleep(300);
  await m.click('[data-act="decide"][data-v="accepted"]'); await sleep(400);
  ok((await text(m, '#sheet')).includes('Accepted'), 'manager records client acceptance');
  await m.keyboard.press('Escape');
  await visit(m, 'compliance', 'manager-compliance');
  await m.click('[data-act="addScreening"]'); await sleep(200);
  await m.fill('[data-k="sc_list"]', 'IT'); await sleep(700);
  await m.click('[data-act="pickScreenList"]'); await m.click('[data-act="saveScreening"]'); await sleep(400);
  ok((await text(m, '#view')).includes('IT support, Surrey'), 'screening recorded');
  await visit(m, 'reports', 'manager-reports');
  await visit(m, 'pipeline', 'manager-pipeline');
  errs.push(...m.errors);

  // Phone
  const p = await page(browser, { viewport: { width: 390, height: 844 }, mobile: true });
  await p.screenshot({ path: OUT + '/phone-signin.png' });
  await signIn(p, 'tom');
  await p.click('#sheet [data-act="tourStart"]'); await sleep(500);
  ok(!!(await p.$('.tour')), 'tour starts from the welcome guide on a phone');
  for (let i = 0; i < 3; i++) { await p.keyboard.press('ArrowRight'); await sleep(450); }
  await p.screenshot({ path: OUT + '/phone-tour.png' });
  ok(await p.evaluate(() => { const r = document.querySelector('.tour-hole').getBoundingClientRect(); const d = document.querySelector('#dock').getBoundingClientRect(); return r.width > 0 && r.top >= d.top - 12; }), 'phone tour points at the bottom bar');
  await p.keyboard.press('Escape'); await sleep(200);
  ok(!(await p.$('.tour')), 'Escape leaves the tour');
  await p.screenshot({ path: OUT + '/phone-rep-command.png', fullPage: true });
  await visit(p, 'calls', 'phone-calls');
  await p.click('#view tbody tr'); await sleep(400); await p.screenshot({ path: OUT + '/phone-call-sheet.png' });
  errs.push(...p.errors);
  const pa = await page(browser, { viewport: { width: 390, height: 844 }, mobile: true }); await signIn(pa, 'evan');
  await visit(pa, 'command', 'phone-admin-command'); await visit(pa, 'campaigns'); await pa.click('#view tbody tr'); await sleep(400); await pa.screenshot({ path: OUT + '/phone-campaign.png', fullPage: true });
  errs.push(...pa.errors);

  // Change own sign-in email
  await a.click('[data-act="whoMenu"]'); await sleep(150); await a.click('.pop [data-act="changeEmail"]'); await sleep(200);
  await a.fill('[data-k="ce_email"]', 'evan@kestrelcollective.co.uk'); await a.fill('[data-k="ce_pw"]', 'password123!');
  await a.click('[data-form="changeEmail"] [type="submit"]'); await sleep(500);
  ok((await text(a, '#toast')).includes('evan@kestrelcollective.co.uk'), 'owner changes their sign-in email');

  // Sign out
  await a.click('[data-act="whoMenu"]'); await sleep(150); await a.click('.pop [data-act="signOut"]'); await sleep(300);
  ok((await text(a, '#view')).includes('Sign in to Kestrel Command'), 'sign out returns to sign-in');

  console.log(`\n${pass} passed, ${fail} failed`);
  console.log('ERRORS:', errs.length ? Array.from(new Set(errs)).join('\n') : 'none');
  await browser.close();
  process.exit(fail || errs.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });

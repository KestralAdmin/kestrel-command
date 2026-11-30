// Row-level security tests against a local Postgres with the Supabase stub.
// Run: tests/reset_db.sh && node tests/rls.test.js
const { Client } = require(process.env.PG_MODULE || 'pg');
const db = new Client({ host: '/tmp', port: 55432, user: 'postgres', database: 'kestrel_test' });
let pass = 0, fail = 0;
const ok = (cond, name) => { if (cond) { pass++; } else { fail++; console.log('FAIL', name); } };

async function as(uid, fn) {
  await db.query('begin');
  try {
    if (uid === 'anon') await db.query('set local role anon');
    else { await db.query('set local role authenticated'); await db.query("select set_config('request.jwt.claim.sub', $1, true)", [uid]); }
    const r = await fn();
    await db.query('commit');
    return r;
  } catch (e) { await db.query('rollback'); throw e; }
}
async function tryAs(uid, sql, params) { try { const r = await as(uid, () => db.query(sql, params)); return { ok: true, rows: r.rows, count: r.rowCount }; } catch (e) { return { ok: false, err: e.message }; } }

(async () => {
  await db.connect();
  const ids = {};
  for (const [k, role, lead] of [['A', 'admin'], ['M', 'manager'], ['L', 'lead'], ['R1', 'rep', 'L'], ['R2', 'rep', 'L'], ['R3', 'rep']]) {
    const u = (await db.query("insert into auth.users (email) values ($1) returning id", [k.toLowerCase() + '@k.test'])).rows[0].id;
    ids[k] = u;
    await db.query('insert into public.profiles (id, email, name, role, team_lead, is_owner, hubspot_owner_id) values ($1,$2,$3,$4,$5,$6,$7)',
      [u, k.toLowerCase() + '@k.test', 'Person ' + k, role, lead ? ids[lead] : null, k === 'A', 'own_' + k]);
  }
  const c1 = (await db.query("insert into public.clients (name) values ('Client One') returning id")).rows[0].id;
  const c2 = (await db.query("insert into public.clients (name) values ('Client Two') returning id")).rows[0].id;
  await db.query('insert into public.client_setters values ($1,$2),($1,$3),($4,$5)', [c1, ids.R1, ids.R2, c2, ids.R3]);
  let n = 0;
  for (const k of ['R1', 'R2', 'R3', 'L']) for (let i = 0; i < 5; i++) {
    await db.query("insert into public.hs_calls (id, owner_id, ts, disposition, duration_ms, status) values ($1, $2, now() - ($3 || ' hours')::interval, $4, $5, 'COMPLETED')",
      ['call' + (++n), 'own_' + k, String(i), i % 2 ? 'f240bbac-87c9-4f6e-bf70-924b57d47db7' : '73a0d17f-1163-4015-bdd5-ec830791da20', i * 30000]);
  }

  // Anonymous visitors
  ok((await tryAs('anon', 'select public.kestrel_status() s')).rows[0].s.initialised === true, 'anon can read status');
  ok(!(await tryAs('anon', 'select * from public.profiles')).ok, 'anon cannot read profiles');

  // Clients visibility
  ok((await tryAs(ids.R1, 'select id from public.clients')).rows.length === 1, 'rep sees only own client');
  ok((await tryAs(ids.L, 'select id from public.clients')).rows.length === 1, 'lead sees team clients');
  ok((await tryAs(ids.M, 'select id from public.clients')).rows.length === 2, 'manager sees all clients');

  // Bookings: create
  const ins = "insert into public.bookings (client_id, firm, contact, call_at, need, qa_status, decision) values ($1, 'Acme Ltd', 'Jane', now() + interval '2 days', 'Contract ending', 'pass', 'accepted') returning id, setter_id, qa_status, decision";
  const b1 = await tryAs(ids.R1, ins, [c1]);
  ok(b1.ok && b1.rows[0].setter_id === ids.R1 && b1.rows[0].qa_status === 'pending' && b1.rows[0].decision === 'pending', 'rep creates booking; approval fields forced to pending');
  ok(!(await tryAs(ids.R1, ins, [c2])).ok, 'rep cannot book for a client they are not on');
  const b3 = await tryAs(ids.R3, ins, [c2]);
  const bid = b1.rows[0].id, bid3 = b3.rows[0].id;
  const bL = await tryAs(ids.L, ins, [c1]);
  ok(bL.ok, 'lead can book too');

  ok((await tryAs(ids.R1, 'select id from public.bookings')).rows.length === 1, 'rep sees own bookings only');
  ok((await tryAs(ids.L, 'select id from public.bookings')).rows.length === 2, 'lead sees own and team bookings');
  ok((await tryAs(ids.M, 'select id from public.bookings')).rows.length === 3, 'manager sees all bookings');

  // Quality check rules
  const allChecks = JSON.stringify({ person: true, fit: true, need: true, time: true, invite: true, notes: true });
  ok(!(await tryAs(ids.R1, "update public.bookings set qa_status = 'pass', qa_checks = $2 where id = $1", [bid, allChecks])).ok, 'rep cannot pass own booking');
  ok(!(await tryAs(ids.L, "update public.bookings set qa_status = 'pass', qa_checks = '{\"person\":true}' where id = $1", [bid])).ok, 'pass needs all six checks');
  ok(!(await tryAs(ids.L, "update public.bookings set qa_status = 'pass', qa_checks = $2 where id = $1", [bL.rows[0].id, allChecks])).ok, 'lead cannot pass their own booking');
  ok((await tryAs(ids.L, "update public.bookings set qa_status = 'pass', qa_checks = $2 where id = $1", [bid3, allChecks])).count === 0, 'lead cannot touch a booking outside their team');
  ok(!(await tryAs(ids.R1, "update public.bookings set decision = 'accepted' where id = $1", [bid])).ok, 'client decision needs a passed check');
  const fix = await tryAs(ids.L, "update public.bookings set qa_status = 'fix', qa_reason = 'Wrong person' where id = $1 returning qa_by", [bid]);
  ok(fix.ok && fix.rows[0].qa_by === ids.L, 'lead sends back; checker recorded');
  ok((await tryAs(ids.R1, "update public.bookings set notes = 'Spoke to the MD', qa_status = 'pending' where id = $1", [bid])).ok, 'setter fixes and resubmits');
  ok((await tryAs(ids.L, "update public.bookings set qa_status = 'pass', qa_checks = $2 where id = $1", [bid, allChecks])).ok, 'lead passes a team booking');
  ok(!(await tryAs(ids.R1, "update public.bookings set need = 'changed' where id = $1", [bid])).ok, 'details locked after passing');
  ok(!(await tryAs(ids.R1, "update public.bookings set decision = 'accepted' where id = $1", [bid])).ok, 'rep cannot record client decision');
  ok(!(await tryAs(ids.L, "update public.bookings set decision = 'accepted' where id = $1", [bid])).ok, 'lead cannot record client decision by default');
  ok(!(await tryAs(ids.M, "update public.bookings set decision = 'rejected' where id = $1", [bid])).ok, 'rejection needs a reason');
  const acc = await tryAs(ids.M, "update public.bookings set decision = 'accepted' where id = $1 returning decision_at", [bid]);
  ok(acc.ok && acc.rows[0].decision_at, 'manager records acceptance with a time');
  const forge = await tryAs(ids.R1, "update public.bookings set qa_by = $2 where id = $1 returning qa_by", [bid, ids.R1]);
  ok(!forge.ok || forge.rows[0].qa_by !== ids.R1, 'rep cannot forge checker');
  ok((await tryAs(ids.R1, "update public.bookings set outcome = 'held' where id = $1", [bid])).ok, 'setter can record the call happened');
  ok(!(await tryAs(ids.R1, 'delete from public.bookings where id = $1', [bid])).ok || (await tryAs(ids.R1, 'select id from public.bookings where id = $1', [bid])).rows.length === 1, 'rep cannot delete bookings');

  // Clearance matrix changes take effect
  await db.query("update public.settings set data = jsonb_set(data, '{perms,lead}', (data->'perms'->'lead') || '[\"client.decide\"]'::jsonb)");
  ok((await tryAs(ids.L, "update public.bookings set decision = 'pending' where id = $1", [bid])).ok, 'lead can decide once granted in the matrix');

  // Calls from HubSpot
  ok((await tryAs(ids.R1, 'select id from public.hs_calls')).rows.length === 5, 'rep sees own calls');
  ok((await tryAs(ids.L, 'select id from public.hs_calls')).rows.length === 15, 'lead sees own and team calls');
  ok((await tryAs(ids.M, 'select id from public.hs_calls')).rows.length === 20, 'manager sees all calls');
  const st = await tryAs(ids.R1, 'select * from public.call_stats_daily');
  ok(st.ok && st.rows.every(r => r.user_id === ids.R1) && st.rows.reduce((t, r) => t + r.dials, 0) === 5, 'stats view respects scope');
  const conv = st.rows.reduce((t, r) => t + r.conversations, 0);
  ok(conv === 2, 'connected outcomes count as conversations (' + conv + ')');
  ok((await tryAs(ids.R1, 'select id from public.calls_feed')).rows.length === 5, 'calls feed respects scope');
  ok(!(await tryAs(ids.M, "insert into public.hs_calls (id, ts) values ('x', now())")).ok || false, 'nobody writes HubSpot mirror directly') ;

  // Money
  ok((await tryAs(ids.R1, 'select id from public.invoices')).rows.length === 0, 'rep cannot see invoices');
  const inv = await tryAs(ids.M, "insert into public.invoices (client_id, kind, lines) values ($1, 'monthly', $2) returning id, total, number", [c1, JSON.stringify([{ d: 'Fee', q: 1, u: 1500 }, { d: 'Calls', q: 3, u: 150 }])]);
  ok(inv.ok && Number(inv.rows[0].total) === 1950 && /^KES-\d+$/.test(inv.rows[0].number), 'invoice total computed from lines');
  ok((await tryAs(ids.M, "update public.invoices set status = 'sent' where id = $1", [inv.rows[0].id])).ok, 'manager sends invoice');
  ok(!(await tryAs(ids.M, "update public.invoices set lines = '[]' where id = $1", [inv.rows[0].id])).ok, 'sent invoices are locked');
  ok(!(await tryAs(ids.M, 'insert into public.payouts (setter_id, amount) values ($1, 50)', [ids.R1])).ok, 'manager cannot pay setters by default');
  ok((await tryAs(ids.A, 'insert into public.payouts (setter_id, amount) values ($1, 50)', [ids.R1])).ok, 'admin pays setters');
  ok((await tryAs(ids.R1, 'select id from public.payouts')).rows.length === 1 && (await tryAs(ids.R3, 'select id from public.payouts')).rows.length === 0, 'payouts visible to the setter only');

  // Accounts
  ok((await tryAs(ids.R1, "update public.profiles set role = 'admin' where id = $1", [ids.R1])).count === 0, 'rep cannot promote themselves');
  ok((await tryAs(ids.A, "update public.profiles set role = 'lead' where id = $1", [ids.R1])).ok, 'admin changes a role');
  ok(!(await tryAs(ids.A, "update public.profiles set role = 'manager' where id = $1", [ids.A])).ok, 'admin cannot change own role');
  ok(!(await tryAs(ids.A, "update public.profiles set email = 'x@y.z' where id = $1", [ids.M])).ok, 'emails change only through account management');
  await db.query("update public.profiles set role = 'admin' where id = $1", [ids.M]);
  ok(!(await tryAs(ids.M, "update public.profiles set active = false where id = $1", [ids.A])).ok, 'owner cannot be switched off');
  ok((await tryAs(ids.A, "update public.profiles set role = 'manager' where id = $1", [ids.M])).ok, 'admin demotes another admin when one remains');
  ok(!(await tryAs(ids.M, "update public.settings set data = data || '{\"company\":\"X\"}'")).ok || (await tryAs(ids.M, "update public.settings set data = data || '{\"company\":\"X\"}'")).count === 0, 'manager cannot change settings');
  ok((await tryAs(ids.A, "update public.settings set data = data || '{\"company\":\"Kestrel\"}'")).count === 1, 'admin changes settings');

  // Switched-off accounts lose access
  await db.query('update public.profiles set active = false where id = $1', [ids.R3]);
  ok((await tryAs(ids.R3, 'select id from public.bookings')).rows.length === 0 && (await tryAs(ids.R3, 'select id from public.profiles')).rows.length === 0, 'switched-off account sees nothing');
  await db.query('update public.profiles set active = true where id = $1', [ids.R3]);

  // Coaching and reviews
  ok((await tryAs(ids.L, 'insert into public.coaching (user_id, text) values ($1, $2)', [ids.R2, 'Slow the opener down'])).ok, 'lead coaches a team member');
  ok(!(await tryAs(ids.L, 'insert into public.coaching (user_id, text) values ($1, $2)', [ids.R3, 'x'])).ok, 'lead cannot coach outside team');
  ok((await tryAs(ids.R2, 'select id from public.coaching')).rows.length === 1 && (await tryAs(ids.R3, 'select id from public.coaching')).rows.length === 0, 'coaching visible to the person and their leaders');
  ok((await tryAs(ids.L, "insert into public.call_reviews (call_id, user_id, scores) values ('call7', $1, '{\"opening\":4}')", [ids.R2])).ok, 'lead reviews a team call');

  // Do-not-contact list
  ok((await tryAs(ids.R1, "insert into public.suppression (kind, value, reason) values ('phone', '01632960001', 'Asked not to be called')")).ok, 'rep adds to do-not-contact');
  ok((await tryAs(ids.R1, "delete from public.suppression where value = '01632960001'")).count === 0, 'rep cannot remove from do-not-contact');
  ok((await tryAs(ids.A, "delete from public.suppression where value = '01632960001'")).count === 1, 'admin removes from do-not-contact');

  // Audit
  const au = await tryAs(ids.A, 'select action from public.audit');
  ok(au.ok && au.rows.some(r => r.action === 'Booked a call') && au.rows.some(r => r.action === 'Passed quality check') && au.rows.some(r => r.action === 'Changed role'), 'database writes the audit log');
  ok((await tryAs(ids.R1, 'select id from public.audit')).rows.length === 0, 'rep cannot read audit log');
  ok((await tryAs(ids.R1, 'select public.touch_sign_in()')).ok, 'sign-in recorded');
  ok(!(await tryAs(ids.R1, "insert into public.audit (user_id, action) values ($1, 'Fake')", [ids.A])).ok, 'cannot write audit as someone else');

  // Secrets are out of reach
  ok(!(await tryAs(ids.A, 'select * from private.secrets')).ok, 'secrets table not readable through the API roles');

  // Outcome re-mapping
  await db.query("update public.settings set data = jsonb_set(data, '{dispositions}', '{\"73a0d17f-1163-4015-bdd5-ec830791da20\": {\"category\": \"voicemail\", \"label\": \"No answer\"}}')");
  ok(!(await tryAs(ids.M, 'select public.recompute_call_categories()')).ok, 'manager cannot re-map outcomes');
  const rc = await tryAs(ids.A, 'select public.recompute_call_categories() n');
  ok(rc.ok && rc.rows[0].n === 20, 'admin re-maps outcomes');
  ok((await db.query("select count(*)::int n from public.hs_calls where category = 'voicemail'")).rows[0].n === 12, 'mapping applied');

  // Office wallboard
  ok(!(await tryAs('anon', 'select public.wallboard()')).ok, 'wallboard needs a link or a sign-in');
  ok(!(await tryAs('anon', "select public.wallboard('0123456789abcdef0123456789abcdef')")).ok, 'a made-up wallboard link does not work');
  ok(!(await tryAs(ids.M, 'select public.board_link_create()')).ok, 'only an admin makes a wallboard link');
  const wl = await tryAs(ids.A, 'select public.board_link_create() t');
  ok(wl.ok && /^[0-9a-f]{48}$/.test(wl.rows[0].t), 'admin makes a wallboard link');
  const wb = await tryAs('anon', 'select public.wallboard($1) b', [wl.rows[0].t]);
  ok(wb.ok, 'the TV link opens the board: ' + (wb.err || ''));
  const b = wb.ok ? wb.rows[0].b : {};
  ok(Array.isArray(b.people) && b.people.length === 4 && b.people.every(p => /^Person [A-Z]/.test(p.name) && !('email' in p)), 'board lists setters by short name only');
  ok(b.people && b.people.reduce((n, p) => n + p.dials, 0) >= 0 && Array.isArray(b.heat) && b.heat.length > 0, 'board has dials and the heat map');
  ok(Array.isArray(b.events) && b.events.every(e => !('firm' in e) && !('contact' in e)), 'board events carry no prospect details');
  ok(!(await tryAs('anon', 'select * from public.bookings')).ok || (await tryAs('anon', 'select * from public.bookings')).rows.length === 0, 'the TV link gives no other access');
  ok((await tryAs(ids.R1, 'select public.wallboard() b')).ok, 'signed-in setters can open the board');
  const bls = await tryAs(ids.A, 'select public.board_link_status() s');
  ok(bls.ok && bls.rows[0].s && bls.rows[0].s.last_seen_at, 'admin sees when the TV last checked in');
  const wl2 = await tryAs(ids.A, 'select public.board_link_create() t');
  ok(!(await tryAs('anon', 'select public.wallboard($1)', [wl.rows[0].t])).ok, 'a new link turns the old one off');
  ok((await tryAs('anon', 'select public.wallboard($1)', [wl2.rows[0].t])).ok, 'the new link works');
  await tryAs(ids.A, 'select public.board_link_revoke()');
  ok(!(await tryAs('anon', 'select public.wallboard($1)', [wl2.rows[0].t])).ok, 'turning the link off stops it');
  ok((await db.query("select count(*)::int n from public.audit where action like '%wallboard link%'")).rows[0].n === 3, 'wallboard link changes are audited');

  console.log(`\n${pass} passed, ${fail} failed`);
  await db.end();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });

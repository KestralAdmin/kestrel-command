// Account management: first-run owner setup, inviting people, sign-in links, switching accounts off, integration keys.
import { createClient } from 'npm:@supabase/supabase-js@2.118.0';
import { adminClient, audit, env, getCaller, handle, HttpError, json, randomToken, readBody, requirePerm, secretKey, setSecret, getSecret, siteUrl } from '../_shared/util.ts';
import { HubSpot } from '../_shared/hubspot.ts';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ROLES = ['rep', 'lead', 'manager', 'admin'];
const COLOURS = ['#4cc9ff', '#7aa6ff', '#ffb347', '#ff8a57', '#6fe3ff', '#b18cff', '#45d69b', '#ff7eb6', '#ffd166'];

Deno.serve(handle(async (req) => {
  const db = adminClient();
  const body = await readBody(req);
  const action = String(body.action || '');

  // First run only: create the owner's account. Needs the setup code set when the platform was deployed.
  if (action === 'bootstrap') {
    const code = env('KESTREL_SETUP_CODE');
    if (!code) throw new HttpError(400, 'No setup code was configured when the platform was deployed.');
    if (String(body.setup_code || '') !== code) throw new HttpError(403, 'That setup code isn’t right.');
    const { count } = await db.from('profiles').select('id', { count: 'exact', head: true });
    if ((count || 0) > 0) throw new HttpError(409, 'The workspace is already set up. Sign in instead.');
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    const name = String(body.name || '').trim();
    if (!name || !EMAIL_RE.test(email)) throw new HttpError(400, 'Add your name and work email.');
    if (password.length < 10) throw new HttpError(400, 'Use a password of at least 10 characters.');
    const { data, error } = await db.auth.admin.createUser({ email, password, email_confirm: true });
    if (error || !data.user) throw new HttpError(400, error?.message || 'Couldn’t create the account.');
    const { error: pe } = await db.from('profiles').insert({ id: data.user.id, email, name, role: 'admin', title: 'Founder', is_owner: true, colour: '#fe6924', target_dials: 60, invited_at: new Date().toISOString(), activated_at: new Date().toISOString() });
    if (pe) { await db.auth.admin.deleteUser(data.user.id); throw new HttpError(500, pe.message); }
    await audit(db, data.user.id, 'Set up the workspace', name);
    return json({ ok: true });
  }

  const caller = await getCaller(req, db);

  if (action === 'invite') {
    requirePerm(caller, 'users.manage');
    const email = String(body.email || '').trim().toLowerCase();
    const name = String(body.name || '').trim();
    const role = String(body.role || 'rep');
    if (!name || !EMAIL_RE.test(email)) throw new HttpError(400, 'Add their name and work email.');
    if (!ROLES.includes(role)) throw new HttpError(400, 'Pick a role.');
    const { data: existing } = await db.from('profiles').select('id').eq('email', email).maybeSingle();
    if (existing) throw new HttpError(409, 'Someone already has that email.');
    const { data: created, error } = await db.auth.admin.createUser({ email, password: randomToken(24), email_confirm: true });
    if (error || !created.user) throw new HttpError(400, error?.message || 'Couldn’t create the account.');
    const { count } = await db.from('profiles').select('id', { count: 'exact', head: true });
    const profile = {
      id: created.user.id, email, name, role,
      title: String(body.title || '').trim() || null,
      team_lead: role === 'rep' && body.team_lead ? String(body.team_lead) : null,
      target_dials: Math.max(0, Number(body.target_dials) || 80),
      colour: COLOURS[(count || 0) % COLOURS.length],
      invited_at: new Date().toISOString(),
    };
    const { error: pe } = await db.from('profiles').insert(profile);
    if (pe) { await db.auth.admin.deleteUser(created.user.id); throw new HttpError(500, pe.message); }
    const link = await signInLink(db, email);
    await audit(db, caller.id, 'Added account', `${name} as ${role}`);
    return json({ ok: true, user_id: created.user.id, link });
  }

  if (action === 'link') {
    requirePerm(caller, 'users.manage');
    const { data: p } = await db.from('profiles').select('id, email, name, is_owner').eq('id', String(body.user_id || '')).maybeSingle();
    if (!p) throw new HttpError(404, 'Account not found.');
    if (p.is_owner && caller.id !== p.id) throw new HttpError(403, 'Only the owner can reset the owner’s sign-in.');
    const link = await signInLink(db, p.email);
    await db.from('profiles').update({ invited_at: new Date().toISOString() }).eq('id', p.id);
    await audit(db, caller.id, 'Issued sign-in link', p.name);
    return json({ ok: true, link });
  }

  if (action === 'set_active') {
    requirePerm(caller, 'users.manage');
    const id = String(body.user_id || '');
    const active = !!body.active;
    if (id === caller.id) throw new HttpError(400, 'You can’t switch yourself off.');
    const { data: p } = await db.from('profiles').select('id, name, role, is_owner, active').eq('id', id).maybeSingle();
    if (!p) throw new HttpError(404, 'Account not found.');
    if (p.is_owner) throw new HttpError(403, 'The owner stays active.');
    if (!active && p.role === 'admin') {
      const { count } = await db.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'admin').eq('active', true).neq('id', id);
      if (!count) throw new HttpError(400, 'Keep at least one active admin.');
    }
    const { error } = await db.auth.admin.updateUserById(id, { ban_duration: active ? 'none' : '876000h' });
    if (error) throw new HttpError(500, error.message);
    await db.from('profiles').update({ active }).eq('id', id);
    await audit(db, caller.id, active ? 'Switched account on' : 'Switched account off', p.name);
    return json({ ok: true });
  }

  // Change a sign-in email. Your own needs your current password; someone else's needs account management.
  if (action === 'set_email') {
    const id = String(body.user_id || caller.id);
    const email = String(body.email || '').trim().toLowerCase();
    if (!EMAIL_RE.test(email)) throw new HttpError(400, 'Enter a valid email address.');
    const self = id === caller.id;
    if (!self) requirePerm(caller, 'users.manage');
    const { data: p } = await db.from('profiles').select('id, name, email, is_owner').eq('id', id).maybeSingle();
    if (!p) throw new HttpError(404, 'Account not found.');
    if (p.is_owner && !self) throw new HttpError(403, 'Only the owner can change the owner’s email.');
    if (p.email === email) return json({ ok: true, email });
    const { data: taken } = await db.from('profiles').select('id').eq('email', email).maybeSingle();
    if (taken) throw new HttpError(409, 'Someone already signs in with that email.');
    if (self) {
      const check = createClient(env('SUPABASE_URL') || '', secretKey(), { auth: { persistSession: false, autoRefreshToken: false } });
      const { error: pe } = await check.auth.signInWithPassword({ email: p.email, password: String(body.password || '') });
      if (pe) throw new HttpError(403, 'Your current password isn’t right.');
      try { await check.auth.signOut({ scope: 'local' }); } catch { /* the check session simply expires */ }
    }
    const { error } = await db.auth.admin.updateUserById(id, { email, email_confirm: true });
    if (error) throw new HttpError(400, error.message);
    const { error: ue } = await db.from('profiles').update({ email }).eq('id', id);
    if (ue) throw new HttpError(500, ue.message);
    await audit(db, caller.id, 'Changed sign-in email', `${p.name}: ${p.email} to ${email}`);
    return json({ ok: true, email });
  }

  if (action === 'delete') {
    requirePerm(caller, 'users.manage');
    const id = String(body.user_id || '');
    if (id === caller.id) throw new HttpError(400, 'You can’t remove yourself.');
    const { data: p } = await db.from('profiles').select('id, name, is_owner').eq('id', id).maybeSingle();
    if (!p) throw new HttpError(404, 'Account not found.');
    if (p.is_owner) throw new HttpError(403, 'The owner can’t be removed.');
    const { count: b } = await db.from('bookings').select('id', { count: 'exact', head: true }).eq('setter_id', id);
    const { count: po } = await db.from('payouts').select('id', { count: 'exact', head: true }).eq('setter_id', id);
    if ((b || 0) + (po || 0) > 0) throw new HttpError(409, 'They have bookings or payments on record. Switch the account off instead, so the history stays.');
    const { error } = await db.auth.admin.deleteUser(id);
    if (error) throw new HttpError(500, error.message);
    await audit(db, caller.id, 'Removed account', p.name);
    return json({ ok: true });
  }

  if (action === 'integrations') {
    requirePerm(caller, 'integrations.manage');
    return json({ ok: true, hubspot: !!(await getSecret(db, 'hubspot_token')) || !!env('HUBSPOT_TOKEN'), site_url: siteUrl() || null, setup_code_set: !!env('KESTREL_SETUP_CODE') });
  }

  if (action === 'set_hubspot_key') {
    requirePerm(caller, 'integrations.manage');
    const key = String(body.key || '').trim();
    if (!key) {
      await setSecret(db, 'hubspot_token', '');
      await audit(db, caller.id, 'Disconnected HubSpot', '');
      return json({ ok: true, connected: false });
    }
    const hs = new HubSpot(key);
    let info: any;
    try { info = await hs.account(); } catch (e) { throw new HttpError(400, e instanceof Error ? e.message : 'HubSpot rejected that key.'); }
    try { await hs.owners(); } catch (e) { throw new HttpError(400, 'The key works but can’t read owners. Add the crm.objects.owners.read scope. ' + (e instanceof Error ? e.message : '')); }
    await setSecret(db, 'hubspot_token', key);
    const { data: st } = await db.from('sync_state').select('value').eq('key', 'hubspot').maybeSingle();
    await db.from('sync_state').upsert({ key: 'hubspot', value: { ...(st?.value || {}), portal_id: info?.portalId ?? null, time_zone: info?.timeZone ?? null, connected_at: new Date().toISOString(), error: null } }, { onConflict: 'key' });
    await audit(db, caller.id, 'Connected HubSpot', `Account ${info?.portalId ?? ''}`);
    return json({ ok: true, connected: true, portal_id: info?.portalId ?? null });
  }

  throw new HttpError(400, 'Unknown action.');
}));

// A one-time link that signs the person in and takes them to the "set your password" screen.
async function signInLink(db: ReturnType<typeof adminClient>, email: string): Promise<string> {
  const redirectTo = siteUrl() ? siteUrl() + '/' : undefined;
  const { data, error } = await db.auth.admin.generateLink({ type: 'recovery', email, options: redirectTo ? { redirectTo } : undefined });
  if (error || !data?.properties?.action_link) throw new HttpError(500, error?.message || 'Couldn’t create a sign-in link.');
  return data.properties.action_link;
}

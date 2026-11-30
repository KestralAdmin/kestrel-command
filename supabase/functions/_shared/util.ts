// Shared helpers for Kestrel's edge functions.
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.118.0';

export const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-key',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
}

export function env(name: string): string | undefined {
  const v = Deno.env.get(name);
  return v && v.length ? v : undefined;
}

// The new secret key if the project has one, otherwise the legacy service_role key.
export function secretKey(): string {
  const keys = env('SUPABASE_SECRET_KEYS');
  if (keys) {
    try { const parsed = JSON.parse(keys); if (parsed.default) return parsed.default; const first = Object.values(parsed)[0]; if (typeof first === 'string') return first; } catch { /* fall through */ }
  }
  const legacy = env('SUPABASE_SERVICE_ROLE_KEY');
  if (!legacy) throw new HttpError(500, 'The server is missing its secret key.');
  return legacy;
}

export function adminClient(): SupabaseClient {
  const url = env('SUPABASE_URL');
  if (!url) throw new HttpError(500, 'The server is missing its project URL.');
  return createClient(url, secretKey(), { auth: { persistSession: false, autoRefreshToken: false } });
}

export type Caller = {
  id: string;
  email: string;
  profile: Record<string, any>;
  settings: Record<string, any>;
  can: (perm: string) => boolean;
};

export async function getSettings(db: SupabaseClient): Promise<Record<string, any>> {
  const { data, error } = await db.from('settings').select('data').eq('id', 1).maybeSingle();
  if (error) throw new HttpError(500, error.message);
  return (data?.data as Record<string, any>) || {};
}

// Works out who is calling from their sign-in token, and what their role allows.
export async function getCaller(req: Request, db: SupabaseClient): Promise<Caller> {
  const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '').trim();
  if (!token) throw new HttpError(401, 'Sign in first.');
  const { data, error } = await db.auth.getUser(token);
  if (error || !data?.user) throw new HttpError(401, 'Your session has ended. Sign in again.');
  const { data: profile } = await db.from('profiles').select('*').eq('id', data.user.id).maybeSingle();
  if (!profile || !profile.active) throw new HttpError(403, 'Your account is switched off.');
  const settings = await getSettings(db);
  const perms = new Set<string>(((settings.perms || {})[profile.role] || []) as string[]);
  return {
    id: data.user.id,
    email: data.user.email || '',
    profile,
    settings,
    can: (perm: string) => profile.role === 'admin' || perms.has(perm),
  };
}

export function requirePerm(caller: Caller, perm: string) {
  if (!caller.can(perm)) throw new HttpError(403, 'You don’t have clearance for that.');
}

export async function readBody(req: Request): Promise<Record<string, any>> {
  try { const b = await req.json(); return b && typeof b === 'object' ? b : {}; } catch { return {}; }
}

export async function audit(db: SupabaseClient, userId: string | null, action: string, detail = '') {
  await db.from('audit').insert({ user_id: userId, action: action.slice(0, 80), detail: detail.slice(0, 400) });
}

export async function getSecret(db: SupabaseClient, name: string): Promise<string | null> {
  const { data, error } = await db.rpc('server_get_secret', { secret_name: name });
  if (error) throw new HttpError(500, error.message);
  return (data as string) || null;
}

export async function setSecret(db: SupabaseClient, name: string, value: string) {
  const { error } = await db.rpc('server_set_secret', { secret_name: name, secret_value: value });
  if (error) throw new HttpError(500, error.message);
}

export function randomToken(bytes = 24): string {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return Array.from(a, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function siteUrl(): string {
  return (env('SITE_URL') || '').replace(/\/+$/, '');
}

export function handle(fn: (req: Request) => Promise<Response>) {
  return async (req: Request) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
    try { return await fn(req); }
    catch (e) {
      const status = e instanceof HttpError ? e.status : 500;
      const message = e instanceof Error ? e.message : 'Something went wrong.';
      if (status >= 500) console.error(e);
      return json({ error: message }, status);
    }
  };
}

// ---------- Email rules shared by campaign building and unsubscribe links ----------
const FREE_DOMAINS = new Set(['gmail.com', 'googlemail.com', 'hotmail.com', 'hotmail.co.uk', 'outlook.com', 'live.com', 'live.co.uk', 'yahoo.com', 'yahoo.co.uk', 'icloud.com', 'me.com', 'aol.com', 'btinternet.com', 'sky.com', 'virginmedia.com', 'talktalk.net', 'protonmail.com', 'proton.me', 'msn.com', 'mail.com', 'gmx.com', 'gmx.co.uk', 'ntlworld.com', 'blueyonder.co.uk', 'tiscali.co.uk']);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isCorporateName(name: string | null | undefined): boolean {
  return /\b(ltd|limited|llp|plc)\b\.?/i.test(String(name || ''));
}

export type Candidate = { email?: string | null; company?: string | null };
export type Verdict = { status: 'queued' | 'excluded'; reason: string | null };

// PECR: business emails without consent only go to corporate subscribers (limited companies, LLPs, PLCs),
// never to personal addresses, and never to anyone on the do-not-contact list.
export function classifyRecipient(c: Candidate, suppressedEmails: Set<string>, suppressedDomains: Set<string>): Verdict {
  const email = String(c.email || '').trim().toLowerCase();
  if (!email || !EMAIL_RE.test(email)) return { status: 'excluded', reason: 'No valid email address' };
  const domain = email.split('@')[1];
  if (suppressedEmails.has(email) || suppressedDomains.has(domain)) return { status: 'excluded', reason: 'On the do-not-contact list' };
  if (FREE_DOMAINS.has(domain)) return { status: 'excluded', reason: 'Personal email address' };
  if (!c.company) return { status: 'excluded', reason: 'Company type unknown' };
  if (!isCorporateName(c.company)) return { status: 'excluded', reason: 'Not a limited company or LLP' };
  return { status: 'queued', reason: null };
}

async function hmac(key: string, text: string): Promise<string> {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(text.toLowerCase()));
  return btoa(String.fromCharCode(...new Uint8Array(sig))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '').slice(0, 32);
}
export function b64url(s: string) { return btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
export function unb64url(s: string) { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return decodeURIComponent(escape(atob(s))); }

export async function unsubKey(db: SupabaseClient): Promise<string> {
  let k = await getSecret(db, 'unsubscribe_key');
  if (!k) { k = randomToken(32); await setSecret(db, 'unsubscribe_key', k); }
  return k;
}
export async function unsubscribeLink(db: SupabaseClient, email: string, knownKey?: string): Promise<string> {
  const key = knownKey || await unsubKey(db);
  return `${siteUrl()}/unsubscribe.html?e=${b64url(email.toLowerCase())}&t=${await hmac(key, email)}`;
}
export async function checkUnsubscribe(db: SupabaseClient, e: string, t: string): Promise<string | null> {
  let email = '';
  try { email = unb64url(e).toLowerCase(); } catch { return null; }
  if (!EMAIL_RE.test(email)) return null;
  const key = await unsubKey(db);
  return (await hmac(key, email)) === t ? email : null;
}

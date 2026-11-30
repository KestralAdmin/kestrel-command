'use strict';
/* ---------- Utilities ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const DAY = 864e5, HOUR = 36e5;
const now = () => Date.now();
const pad2 = n => String(n).padStart(2, '0');
const T = v => (v == null ? null : typeof v === 'number' ? v : Date.parse(v));
const dayKey = t => { const d = new Date(T(t)); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); };
const monthKey = t => { const d = new Date(T(t)); return d.getFullYear() + '-' + pad2(d.getMonth() + 1); };
const sod = t => { const d = new Date(T(t)); d.setHours(0, 0, 0, 0); return d.getTime(); };
const som = t => { const d = new Date(T(t)); d.setHours(0, 0, 0, 0); d.setDate(1); return d.getTime(); };
const addMonths = (t, n) => { const d = new Date(T(t)); d.setDate(1); d.setMonth(d.getMonth() + n); return d.getTime(); };
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthLabel = (t, withYear) => { const d = new Date(T(t)); return MONTHS[d.getMonth()] + (withYear ? ' ' + d.getFullYear() : ''); };
const monthLong = t => new Date(T(t)).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
const fDate = t => t ? new Date(T(t)).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '—';
const fDateY = t => t ? new Date(T(t)).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
const fDT = t => t ? new Date(T(t)).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—';
const fTime = t => new Date(T(t)).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const fDur = ms => { const s = Math.round((ms || 0) / 1000); return s < 60 ? s + 's' : Math.floor(s / 60) + 'm ' + pad2(s % 60) + 's'; };
const ago = t => { const s = (now() - T(t)) / 1000; if (s < 60) return 'just now'; if (s < 3600) return Math.round(s / 60) + 'm ago'; if (s < 86400) return Math.round(s / 3600) + 'h ago'; const d = Math.round(s / 86400); return d === 1 ? 'yesterday' : d + 'd ago'; };
const until = t => { const s = (T(t) - now()) / 1000; if (s < 0) return ago(t); if (s < 3600) return 'in ' + Math.round(s / 60) + 'm'; if (s < 86400) return 'in ' + Math.round(s / 3600) + 'h'; return 'in ' + Math.round(s / 86400) + 'd'; };
const gbp = n => '£' + Math.round(Number(n) || 0).toLocaleString('en-GB');
const gbpk = n => { n = Number(n) || 0; const a = Math.abs(n), s = n < 0 ? '−' : ''; if (a >= 1e6) return s + '£' + (a / 1e6).toFixed(2).replace(/0$/, '').replace(/\.0$/, '') + 'm'; if (a >= 1e4) return s + '£' + Math.round(a / 1000) + 'k'; if (a >= 1000) return s + '£' + (a / 1000).toFixed(1).replace(/\.0$/, '') + 'k'; return s + '£' + Math.round(a); };
const pct = (a, b) => b ? Math.round(a / b * 100) : 0;
const sum = (arr, f) => arr.reduce((t, x) => t + (f ? f(x) : x), 0);
const initials = n => String(n || '?').split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase();
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const clone = o => JSON.parse(JSON.stringify(o));
const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; };
const isWeekend = t => { const d = new Date(T(t)).getDay(); return d === 0 || d === 6; };
const firstName = n => String(n || '').split(' ')[0];
const toInput = t => { const d = new Date(T(t)); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + 'T' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()); };
const fromInput = v => { const t = new Date(v).getTime(); return isNaN(t) ? null : t; };
const iso = t => new Date(T(t)).toISOString();
const digits = s => String(s || '').replace(/\D+/g, '').replace(/^44/, '0');
const httpsOnly = u => (u && /^https:\/\//i.test(u) ? u : null);
// HubSpot call notes arrive as HTML. Read them as plain text without ever running them.
function htmlToText(html) {
  if (!html) return '';
  const doc = new DOMParser().parseFromString('<div>' + String(html).replace(/<(br|\/p|\/li|\/div|\/h\d)\s*\/?>/gi, '$&\n') + '</div>', 'text/html');
  return (doc.body.textContent || '').replace(/\n{3,}/g, '\n\n').trim();
}

/* ---------- Constants ---------- */
const ROLES = {
  rep: { label: 'Sales rep', short: 'Rep', level: 1, colour: '#4cc9ff' },
  lead: { label: 'Team leader', short: 'Lead', level: 2, colour: '#8f6bff' },
  manager: { label: 'Manager', short: 'Manager', level: 3, colour: '#45d69b' },
  admin: { label: 'Admin', short: 'Admin', level: 4, colour: '#fe6924' }
};
const PERM_LIST = [
  ['tab.command', 'Command dashboard', 'tab'], ['tab.calls', 'Calls from HubSpot and Trellus', 'tab'], ['tab.bookings', 'Bookings', 'tab'], ['tab.earnings', 'Earnings', 'tab'], ['tab.playbook', 'Playbook', 'tab'],
  ['tab.team', 'Team', 'tab'], ['tab.pipeline', 'Kestrel pipeline (from HubSpot)', 'tab'], ['tab.clients', 'Clients', 'tab'], ['tab.campaigns', 'Email campaigns', 'tab'], ['tab.money', 'Money', 'tab'],
  ['tab.reports', 'Reports', 'tab'], ['tab.compliance', 'Compliance', 'tab'], ['tab.admin', 'Admin', 'tab'],
  ['booking.create', 'Book calls for clients', 'do'], ['suppression.add', 'Add to the do-not-contact list', 'do'], ['qa.review', 'Quality-check bookings', 'do'], ['calls.review', 'Review calls and coach', 'do'],
  ['clients.edit', 'Create and edit clients', 'do'], ['client.decide', 'Record client accept or reject', 'do'], ['campaigns.edit', 'Build email campaigns', 'do'], ['campaigns.send', 'Send email campaigns', 'do'],
  ['invoices.edit', 'Create and mark invoices', 'do'], ['screening.record', 'Record TPS/CTPS screening', 'do'], ['playbook.edit', 'Edit the playbook', 'do'], ['sync.run', 'Run a HubSpot sync', 'do'],
  ['users.manage', 'Manage accounts', 'admin'], ['settings.edit', 'Change prices, pay and targets', 'admin'], ['payouts.pay', 'Pay setters', 'admin'], ['suppression.remove', 'Remove from the do-not-contact list', 'admin'],
  ['integrations.manage', 'Connect HubSpot and email', 'admin'], ['audit.view', 'Read the audit log', 'admin'], ['data.export', 'Export data', 'admin'], ['preview.as', 'Preview as any person', 'admin'],
  ['scope.team', 'See their team’s data', 'scope'], ['scope.all', 'See everyone’s data', 'scope']
];
const ADMIN_ONLY = new Set(['tab.admin', 'users.manage', 'settings.edit', 'integrations.manage', 'data.export', 'preview.as']);
const TABS = [
  { id: 'command', label: 'Command', icon: 'grid' }, { id: 'calls', label: 'Calls', icon: 'phone' }, { id: 'bookings', label: 'Bookings', icon: 'cal' },
  { id: 'clients', label: 'Clients', icon: 'case' }, { id: 'campaigns', label: 'Campaigns', icon: 'mail' }, { id: 'team', label: 'Team', icon: 'users' },
  { id: 'pipeline', label: 'Pipeline', icon: 'flow' }, { id: 'money', label: 'Money', icon: 'pound' }, { id: 'earnings', label: 'Earnings', icon: 'coin' },
  { id: 'reports', label: 'Reports', icon: 'chart' }, { id: 'compliance', label: 'Compliance', icon: 'shield' }, { id: 'playbook', label: 'Playbook', icon: 'book' }, { id: 'admin', label: 'Admin', icon: 'key' }
];
const CATEGORIES = [
  ['no_answer', 'No answer'], ['voicemail', 'Voicemail'], ['gatekeeper', 'Gatekeeper'], ['wrong_number', 'Wrong number'],
  ['conversation', 'Conversation'], ['interested', 'Tell me more'], ['meeting', 'Meeting booked'], ['not_interested', 'Not interested'], ['do_not_call', 'Do not call'], ['other', 'Other']
];
const catLabel = k => (CATEGORIES.find(c => c[0] === k) || [k, k || 'Unknown'])[1];
const CONV = new Set(['conversation', 'interested', 'meeting', 'not_interested', 'do_not_call']);
const catPill = k => '<span class="pill ' + (k === 'meeting' ? 'o' : k === 'interested' ? 'v' : k === 'do_not_call' ? 'r' : CONV.has(k) ? 'b' : '') + '">' + esc(catLabel(k)) + '</span>';
const QA_CHECKS = [['person', 'Right person, a decision maker'], ['fit', 'Firm fits the client’s profile'], ['need', 'A real need was stated'], ['time', 'Time confirmed by the prospect'], ['invite', 'Calendar invite accepted'], ['notes', 'Notes sent to the client']];
const REVIEW_POINTS = [['opening', 'Opening'], ['discovery', 'Questions'], ['objections', 'Objections'], ['ask', 'Asked for the meeting'], ['compliance', 'Compliance']];
const PLAN_SALES = [0, 1000, 3134, 7050, 10155, 12981, 16182, 19095, 20099, 24158, 26353, 28351, 26672];
const NICHES = ['IT support', 'HR consultancy', 'Office fit-out'];

/* ---------- Icons ---------- */
const IC = {
  grid: '<rect x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="13.5" y="3.5" width="7" height="7" rx="2"/><rect x="3.5" y="13.5" width="7" height="7" rx="2"/><rect x="13.5" y="13.5" width="7" height="7" rx="2"/>',
  flow: '<rect x="3" y="4" width="5" height="16" rx="1.5"/><rect x="9.5" y="4" width="5" height="11" rx="1.5"/><rect x="16" y="4" width="5" height="7" rx="1.5"/>',
  phone: '<path d="M6.6 3.5h2.6l1.4 4-2 1.3a11 11 0 0 0 6.6 6.6l1.3-2 4 1.4v2.6a2 2 0 0 1-2.2 2A16.6 16.6 0 0 1 4.6 5.7a2 2 0 0 1 2-2.2z"/>',
  cal: '<rect x="3.5" y="5" width="17" height="15" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/><path d="M8.5 14.5l2 2 4-4"/>',
  case: '<rect x="3" y="7" width="18" height="13" rx="2.5"/><path d="M9 7V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V7M3 12.5h18"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M3.5 7l8.5 6 8.5-6"/>',
  pound: '<path d="M16 6.5a4 4 0 0 0-7 2.6V20M6.5 13h7M6.5 20h11"/>',
  users: '<circle cx="9" cy="8.5" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 5.2a3.5 3.5 0 0 1 0 6.6M18 14.2a6.5 6.5 0 0 1 3.5 5.8"/>',
  coin: '<circle cx="12" cy="12" r="8.5"/><path d="M14.5 9a2.5 2.5 0 0 0-4.5 1.5V16M8.5 13h4M8.5 16h7"/>',
  chart: '<path d="M4 20V4M4 20h16"/><path d="M8 15l3.5-4 3 2.5L20 7"/>',
  shield: '<path d="M12 3l7.5 3v5.5c0 4.6-3.2 8-7.5 9.5-4.3-1.5-7.5-4.9-7.5-9.5V6z"/><path d="M9 12l2.2 2.2L15.5 10"/>',
  book: '<path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5z"/><path d="M5 19.5A1.5 1.5 0 0 0 6.5 21H19"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l8-8M16 7l2.5 2.5M14 9l2 2"/>',
  more: '<circle cx="5.5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="18.5" cy="12" r="1.6"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  alert: '<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17.2v.3"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  out: '<path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v4.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2.5"/><path d="M16 8V5.5A1.5 1.5 0 0 0 14.5 4h-9A1.5 1.5 0 0 0 4 5.5v9A1.5 1.5 0 0 0 5.5 16H8"/>',
  sync: '<path d="M20 11a8 8 0 0 0-14.3-4.6L4 8M4 4v4h4"/><path d="M4 13a8 8 0 0 0 14.3 4.6L20 16M20 20v-4h-4"/>',
  play: '<circle cx="12" cy="12" r="8.5"/><path d="M10 8.5l5.5 3.5-5.5 3.5z"/>',
  down: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
  tv: '<rect x="2.5" y="4.5" width="19" height="12.5" rx="2"/><path d="M8 20.5h8M12 17v3.5"/>',
  expand: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  sound: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 010 6M18 6.5a7.5 7.5 0 010 11"/>',
  mute: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>'
};
const icon = (k, cls) => '<svg class="' + (cls || '') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (IC[k] || '') + '</svg>';

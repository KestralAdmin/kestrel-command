-- Kestrel Command: reporting views, live updates and starting settings.

-- Calls per person per day (UK time). security_invoker means each viewer only counts the calls they may see.
create or replace view public.call_stats_daily with (security_invoker = true) as
select p.id as user_id,
       (c.ts at time zone 'Europe/London')::date as day,
       count(*)::int as dials,
       count(*) filter (where c.category in ('conversation', 'interested', 'meeting', 'not_interested', 'do_not_call'))::int as conversations,
       count(*) filter (where c.category in ('interested', 'meeting'))::int as interested,
       count(*) filter (where c.category = 'meeting')::int as meetings,
       (coalesce(sum(c.duration_ms) filter (where c.category in ('conversation', 'interested', 'meeting', 'not_interested', 'do_not_call')), 0) / 1000)::int as talk_seconds
from public.hs_calls c
join public.profiles p on p.hubspot_owner_id = c.owner_id
where coalesce(c.direction, 'OUTBOUND') <> 'INBOUND'
group by 1, 2;

-- Calls with names attached, for the Calls screen.
create or replace view public.calls_feed with (security_invoker = true) as
select c.id, c.ts, c.owner_id, p.id as user_id, c.category, c.disposition, c.status, c.direction,
       c.duration_ms, c.title, c.body, c.recording_url, c.to_number, c.contact_id, c.company_id,
       nullif(trim(coalesce(ct.first_name, '') || ' ' || coalesce(ct.last_name, '')), '') as contact_name,
       ct.job_title as contact_role, ct.email as contact_email, coalesce(ct.phone, ct.mobile, c.to_number) as contact_phone,
       coalesce(co.name, ct.company_name) as company_name, co.employees as company_size,
       (select count(*) from public.call_reviews r where r.call_id = c.id)::int as reviews
from public.hs_calls c
left join public.profiles p on p.hubspot_owner_id = c.owner_id
left join public.hs_contacts ct on ct.id = c.contact_id
left join public.hs_companies co on co.id = coalesce(c.company_id, ct.company_id);

grant select on public.call_stats_daily, public.calls_feed to authenticated;
revoke all on public.call_stats_daily, public.calls_feed from anon;

-- Live updates for the screens (Supabase Realtime respects the same row-level security).
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.bookings, public.clients, public.client_setters, public.invoices,
      public.payouts, public.profiles, public.settings, public.suppression, public.screenings, public.playbook,
      public.campaigns, public.coaching, public.call_reviews, public.sync_state;
  end if;
end $$;

-- Starting settings. The clearance matrix ("perms") is what the Admin > Clearance screen edits.
insert into public.settings (id, data) values (1, jsonb_build_object(
  'company', 'Kestrel',
  'pricing', jsonb_build_object('pilot', 200, 'pilotCap', 10, 'deposit', 500, 'monthly', 1500, 'perCall', 150, 'upMonthly', 3000, 'upPerCall', 200, 'toolsPerClient', 200),
  'pay', jsonb_build_object('perCall', 50, 'bonus', 100),
  'targets', jsonb_build_object('dials', 80, 'conversations', 8, 'bookingsWeek', 5),
  'vat', jsonb_build_object('threshold', 90000, 'warn', 75000),
  'retentionMonths', 12,
  'start', '2026-12',
  'acceptHours', 48,
  'lia', 'Kestrel contacts business decision makers about services relevant to their role. Data comes from public business sources, is kept to name, role and work contact details, and anyone can opt out at any time.',
  'email', jsonb_build_object('sender', null, 'footer', 'You''re receiving this because your work address is listed publicly for your role. Reply STOP or use this link to opt out: {{unsubscribe}}'),
  'dispositions', '{}'::jsonb,
  'perms', jsonb_build_object(
    'rep', jsonb_build_array('tab.command', 'tab.calls', 'tab.bookings', 'booking.create', 'tab.earnings', 'tab.playbook', 'suppression.add'),
    'lead', jsonb_build_array('tab.command', 'tab.calls', 'tab.bookings', 'booking.create', 'tab.earnings', 'tab.playbook', 'suppression.add',
                              'tab.team', 'tab.pipeline', 'qa.review', 'calls.review', 'scope.team'),
    'manager', jsonb_build_array('tab.command', 'tab.calls', 'tab.bookings', 'booking.create', 'tab.earnings', 'tab.playbook', 'suppression.add',
                              'tab.team', 'tab.pipeline', 'qa.review', 'calls.review', 'scope.team',
                              'tab.clients', 'clients.edit', 'client.decide', 'tab.campaigns', 'campaigns.edit', 'tab.money', 'invoices.edit',
                              'tab.reports', 'tab.compliance', 'screening.record', 'playbook.edit', 'scope.all', 'sync.run'))
)) on conflict (id) do nothing;

insert into public.playbook (title, body, sort) values
('Kestrel opener', 'Hi [name], it’s [you] from Kestrel. We book qualified sales calls for [niche] firms, and you only pay for the calls that qualify. Quick question: how do most of your new clients find you today?
If they say referrals: “Most firms we work with said the same. Would 5 qualified calls a month, on a pilot capped at 10, be worth 20 minutes to look at?”', 1),
('Objection answers', 'We get enough work through referrals → Great, that means you’re good at it. The pilot is for the months referrals go quiet, and you only pay for calls you accept.
We’ve tried agencies before → What went wrong? You only pay for calls that pass a quality check and that you accept within 48 hours.
Send me something → Happy to. What would make it worth a 20-minute call once you’ve read it?
No budget → The pilot is £200 a call, capped at 10. What is one new client worth to you?
Not now → When would be better? I’ll put a note in for then.', 2),
('Discovery call (20 minutes)', '5 minutes on their business, 10 on these questions, 5 on the pilot and the next step.
1. How do new clients find you today, and how many do you win a month?
2. What is one new client worth to you in the first year?
3. Who would take the calls, and how many could they handle a month?
4. What does your ideal client look like: sector, size, location, job title?
5. What would make a 30-day pilot a clear success for you?', 3),
('What counts as a qualified call', 'Right person: a decision maker or budget holder.
Fits the client’s profile: sector, size and area.
A real need, stated by the prospect.
The time confirmed by the prospect, with the invite accepted.
Notes sent to the client before the call.', 4),
('Rules for setters', 'Only call numbers on lists screened against TPS and CTPS in the last 28 days.
If someone says don’t call again, set the outcome to Do not call in Trellus. It goes on the do-not-contact list automatically.
Never email sole traders or partnerships.
Keep lists, scripts and client details inside Kestrel’s tools.
You’re paid £50 for each accepted call once the client has paid, and £100 when a pilot you worked on becomes a client.', 5);

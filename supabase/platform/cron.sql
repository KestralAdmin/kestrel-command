-- Scheduled jobs. Applied by scripts/deploy.sh on every deploy with the project URL and a fresh cron key.
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.unschedule(jobid) from cron.job where jobname in ('kestrel-hubspot-sync', 'kestrel-auto-accept');

-- Pull new calls (logged by Trellus), contacts and deals from HubSpot every 10 minutes.
select cron.schedule('kestrel-hubspot-sync', '*/10 * * * *', $job$
  select net.http_post(
    url := '__PROJECT_URL__/functions/v1/hubspot',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-key', '__CRON_KEY__'),
    body := '{"action":"sync"}'::jsonb,
    timeout_milliseconds := 120000);
$job$);

-- Bookings the client hasn't answered within the agreed time count as accepted.
select cron.schedule('kestrel-auto-accept', '7 * * * *', $job$
  with hrs as (select coalesce((select (data ->> 'acceptHours')::int from public.settings where id = 1), 48) as h),
  acc as (
    update public.bookings b set decision = 'accepted', decision_at = b.qa_at + make_interval(hours => hrs.h), decision_reason = 'No reply within the agreed time'
    from hrs where b.qa_status = 'pass' and b.decision = 'pending' and b.qa_at < now() - make_interval(hours => hrs.h)
    returning b.firm)
  insert into public.audit (action, detail) select 'Client didn''t reply: call accepted', firm from acc;
$job$);

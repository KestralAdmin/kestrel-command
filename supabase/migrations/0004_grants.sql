-- Explicit grants, so the platform works whether or not the project grants API access to new tables automatically.
grant usage on schema public to anon, authenticated, service_role;
grant execute on function public.call_category(text, text, int) to authenticated, service_role;
grant execute on function public.kestrel_status() to anon, authenticated, service_role;
grant select on public.call_stats_daily, public.calls_feed to authenticated, service_role;

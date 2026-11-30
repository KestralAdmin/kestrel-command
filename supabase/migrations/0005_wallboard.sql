-- Office wallboard: live team numbers for a TV on the sales floor.
-- Signed-in staff can open it. A TV can open it with a board link, which shows this board and nothing else.
-- The board only carries first names, client names and counts: no prospect details.

create extension if not exists pgcrypto with schema extensions;

create table if not exists private.board_links (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz,
  revoked_at timestamptz
);

-- Makes a new TV link and turns off any older one. The link itself is shown once; only its hash is kept.
create or replace function public.board_link_create() returns text
language plpgsql security definer set search_path = '' as $$
declare t text;
begin
  if not private.can('users.manage') then
    raise exception 'Only an admin can make a wallboard link.' using errcode = '42501';
  end if;
  update private.board_links set revoked_at = now() where revoked_at is null;
  t := encode(extensions.gen_random_bytes(24), 'hex');
  insert into private.board_links (token_hash, created_by) values (encode(extensions.digest(t, 'sha256'), 'hex'), auth.uid());
  perform private.add_audit('Made a new wallboard link', 'Any older wallboard link stopped working');
  return t;
end $$;

create or replace function public.board_link_revoke() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.can('users.manage') then
    raise exception 'Only an admin can turn off the wallboard link.' using errcode = '42501';
  end if;
  update private.board_links set revoked_at = now() where revoked_at is null;
  perform private.add_audit('Turned off the wallboard link', '');
end $$;

create or replace function public.board_link_status() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.can('users.manage') then return null; end if;
  return (select jsonb_build_object('created_at', l.created_at, 'last_seen_at', l.last_seen_at)
            from private.board_links l where l.revoked_at is null order by l.created_at desc limit 1);
end $$;

-- Everything the board shows, in one call.
create or replace function public.wallboard(p_token text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  ok boolean := false;
  link uuid;
  today date := (now() at time zone 'Europe/London')::date;
  day_start timestamptz := (today::timestamp at time zone 'Europe/London');
  month_start timestamptz := (date_trunc('month', today)::timestamp at time zone 'Europe/London');
  conv text[] := array['conversation', 'interested', 'meeting', 'not_interested', 'do_not_call'];
  s jsonb;
begin
  if p_token is not null and length(p_token) between 20 and 200 then
    select l.id into link from private.board_links l
     where l.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex') and l.revoked_at is null;
    if link is not null then
      ok := true;
      update private.board_links set last_seen_at = now()
       where id = link and (last_seen_at is null or last_seen_at < now() - interval '5 minutes');
    end if;
  end if;
  if not ok and private.my_role() is not null then ok := true; end if;
  if not ok then
    raise exception 'This wallboard link has been turned off. Ask your admin for a new one.' using errcode = '42501';
  end if;

  select coalesce(st.data, '{}'::jsonb) into s from public.settings st where st.id = 1;

  return jsonb_build_object(
    'now', now(),
    'company', coalesce(s ->> 'company', 'Kestrel'),
    'pay_per_call', coalesce((s -> 'pay' ->> 'perCall')::numeric, 50),
    'synced_at', (select ss.value ->> 'last_ok' from public.sync_state ss where ss.key = 'hubspot'),
    'people', coalesce((
      select jsonb_agg(x order by x.booked desc, x.dials desc, x.name)
      from (
        select p.id,
               split_part(p.name, ' ', 1) || coalesce(' ' || left(nullif(split_part(p.name, ' ', 2), ''), 1) || '.', '') as name,
               p.colour, p.role, p.target_dials as target,
               coalesce(c.dials, 0) as dials, coalesce(c.conv, 0) as conversations,
               (select count(*) from public.bookings b where b.setter_id = p.id and b.created_at >= day_start)::int as booked,
               (select count(*) from public.bookings b where b.setter_id = p.id and b.decision = 'accepted' and b.decision_at >= month_start)::int as accepted_month
          from public.profiles p
          left join (
            select h.owner_id, count(*)::int as dials, count(*) filter (where h.category = any (conv))::int as conv
              from public.hs_calls h
             where h.ts >= day_start and coalesce(h.direction, 'OUTBOUND') <> 'INBOUND'
             group by h.owner_id
          ) c on c.owner_id = p.hubspot_owner_id
         where p.active and p.role in ('rep', 'lead')
      ) x), '[]'::jsonb),
    'accepted_month', (select count(*) from public.bookings b where b.decision = 'accepted' and b.decision_at >= month_start)::int,
    'events', coalesce((
      select jsonb_agg(e order by e.at desc)
      from (
        select * from (
          select b.id::text || ':booked' as id, 'booked' as kind, b.created_at as at,
                 split_part(p.name, ' ', 1) as setter, p.colour, cl.name as client, b.call_at, b.qa_status, b.decision
            from public.bookings b join public.profiles p on p.id = b.setter_id join public.clients cl on cl.id = b.client_id
           where b.created_at >= day_start
          union all
          select b.id::text || ':accepted', 'accepted', b.decision_at,
                 split_part(p.name, ' ', 1), p.colour, cl.name, b.call_at, b.qa_status, b.decision
            from public.bookings b join public.profiles p on p.id = b.setter_id join public.clients cl on cl.id = b.client_id
           where b.decision = 'accepted' and b.decision_at >= day_start
        ) u order by u.at desc limit 40
      ) e), '[]'::jsonb),
    'heat', coalesce((
      select jsonb_agg(jsonb_build_object('d', t.d, 'h', t.hr, 'dials', t.n, 'conv', t.cv))
      from (
        select extract(isodow from h.ts at time zone 'Europe/London')::int as d,
               extract(hour from h.ts at time zone 'Europe/London')::int as hr,
               count(*)::int as n, count(*) filter (where h.category = any (conv))::int as cv
          from public.hs_calls h
         where h.ts >= now() - interval '28 days' and coalesce(h.direction, 'OUTBOUND') <> 'INBOUND'
         group by 1, 2
      ) t), '[]'::jsonb)
  );
end $$;

revoke all on function public.board_link_create(), public.board_link_revoke(), public.board_link_status() from public, anon;
grant execute on function public.board_link_create(), public.board_link_revoke(), public.board_link_status() to authenticated;
revoke all on function public.wallboard(text) from public;
grant execute on function public.wallboard(text) to anon, authenticated;

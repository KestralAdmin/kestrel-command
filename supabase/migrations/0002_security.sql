-- Kestrel Command: who can see and change what.
-- Every table has row-level security. Roles: rep, lead (team leader), manager, admin.
-- The clearance matrix lives in settings.data->'perms' so the admin can change it; admin always has everything.

-- ---------- Helpers (security definer so policies can read profiles and settings) ----------
create or replace function private.my_role() returns text
language sql stable security definer set search_path = '' as $$
  select p.role from public.profiles p where p.id = auth.uid() and p.active
$$;

create or replace function private.can(perm text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select case when p.role = 'admin' then true
                else coalesce((select (s.data -> 'perms' -> p.role) ? perm from public.settings s where s.id = 1), false) end
    from public.profiles p where p.id = auth.uid() and p.active
  ), false)
$$;

create or replace function private.in_scope(target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when auth.uid() is null or private.my_role() is null then false
    when private.can('scope.all') then true
    when target = auth.uid() then true
    when private.can('scope.team') then exists (select 1 from public.profiles p where p.id = target and p.team_lead = auth.uid())
    else false end
$$;

create or replace function private.owner_in_scope(owner text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when private.can('scope.all') then true
    when owner is null then false
    else exists (select 1 from public.profiles p where p.hubspot_owner_id = owner and private.in_scope(p.id)) end
$$;

create or replace function private.client_visible(cid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.can('scope.all')
      or exists (select 1 from public.client_setters cs where cs.client_id = cid and private.in_scope(cs.user_id))
$$;

create or replace function private.add_audit(act text, det text) returns void
language sql security definer set search_path = '' as $$
  insert into public.audit (user_id, action, detail)
  values ((select id from public.profiles where id = auth.uid()), left(act, 80), left(det, 400))
$$;

grant usage on schema private to authenticated, service_role;
grant execute on function private.my_role(), private.can(text), private.in_scope(uuid), private.owner_in_scope(text), private.client_visible(uuid) to authenticated, service_role;
revoke all on table private.secrets from public, anon, authenticated;
grant all on table private.secrets to service_role;

-- ---------- Table access: signed-in people only; nothing for anonymous visitors ----------
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;

alter table public.profiles enable row level security;
alter table public.settings enable row level security;
alter table public.clients enable row level security;
alter table public.client_setters enable row level security;
alter table public.invoices enable row level security;
alter table public.bookings enable row level security;
alter table public.payouts enable row level security;
alter table public.coaching enable row level security;
alter table public.call_reviews enable row level security;
alter table public.suppression enable row level security;
alter table public.screenings enable row level security;
alter table public.playbook enable row level security;
alter table public.campaigns enable row level security;
alter table public.campaign_recipients enable row level security;
alter table public.audit enable row level security;
alter table public.hs_owners enable row level security;
alter table public.hs_calls enable row level security;
alter table public.hs_contacts enable row level security;
alter table public.hs_companies enable row level security;
alter table public.hs_deals enable row level security;
alter table public.hs_lists enable row level security;
alter table public.sync_state enable row level security;

-- profiles: everyone signed in sees the team; only admins change accounts (new accounts are made by the admin function)
create policy profiles_read on public.profiles for select to authenticated using (private.my_role() is not null);
create policy profiles_admin_update on public.profiles for update to authenticated using (private.can('users.manage')) with check (private.can('users.manage'));

create policy settings_read on public.settings for select to authenticated using (private.my_role() is not null);
create policy settings_write on public.settings for update to authenticated using (private.can('settings.edit')) with check (private.can('settings.edit'));

create policy clients_read on public.clients for select to authenticated using (private.client_visible(id));
create policy clients_insert on public.clients for insert to authenticated with check (private.can('clients.edit'));
create policy clients_update on public.clients for update to authenticated using (private.can('clients.edit')) with check (private.can('clients.edit'));
create policy clients_delete on public.clients for delete to authenticated using (private.my_role() = 'admin');

create policy client_setters_read on public.client_setters for select to authenticated using (private.my_role() is not null);
create policy client_setters_write on public.client_setters for all to authenticated using (private.can('clients.edit')) with check (private.can('clients.edit'));

create policy invoices_read on public.invoices for select to authenticated using (private.can('tab.money'));
create policy invoices_insert on public.invoices for insert to authenticated with check (private.can('invoices.edit'));
create policy invoices_update on public.invoices for update to authenticated using (private.can('invoices.edit')) with check (private.can('invoices.edit'));
create policy invoices_delete on public.invoices for delete to authenticated using (private.can('invoices.edit') and status = 'draft');

create policy bookings_read on public.bookings for select to authenticated using (private.in_scope(setter_id));
create policy bookings_insert on public.bookings for insert to authenticated with check (setter_id = auth.uid() and private.can('booking.create') and private.client_visible(client_id));
create policy bookings_update on public.bookings for update to authenticated using (private.in_scope(setter_id)) with check (private.in_scope(setter_id));
create policy bookings_delete on public.bookings for delete to authenticated using (private.my_role() = 'admin' and invoice_id is null);

create policy payouts_read on public.payouts for select to authenticated using (private.in_scope(setter_id));
create policy payouts_insert on public.payouts for insert to authenticated with check (private.can('payouts.pay'));
create policy payouts_delete on public.payouts for delete to authenticated using (private.my_role() = 'admin');

create policy coaching_read on public.coaching for select to authenticated using (private.in_scope(user_id));
create policy coaching_insert on public.coaching for insert to authenticated with check (by_id = auth.uid() and user_id <> auth.uid() and private.can('calls.review') and private.in_scope(user_id));
create policy coaching_delete on public.coaching for delete to authenticated using (by_id = auth.uid() or private.my_role() = 'admin');

create policy call_reviews_read on public.call_reviews for select to authenticated using (private.in_scope(user_id));
create policy call_reviews_insert on public.call_reviews for insert to authenticated with check (reviewer_id = auth.uid() and user_id <> auth.uid() and private.can('calls.review') and private.in_scope(user_id));
create policy call_reviews_delete on public.call_reviews for delete to authenticated using (reviewer_id = auth.uid() or private.my_role() = 'admin');

create policy suppression_read on public.suppression for select to authenticated using (private.my_role() is not null);
create policy suppression_insert on public.suppression for insert to authenticated with check (private.can('suppression.add'));
create policy suppression_delete on public.suppression for delete to authenticated using (private.can('suppression.remove'));

create policy screenings_read on public.screenings for select to authenticated using (private.my_role() is not null);
create policy screenings_write on public.screenings for all to authenticated using (private.can('screening.record')) with check (private.can('screening.record'));

create policy playbook_read on public.playbook for select to authenticated using (private.my_role() is not null);
create policy playbook_write on public.playbook for all to authenticated using (private.can('playbook.edit')) with check (private.can('playbook.edit'));

create policy campaigns_read on public.campaigns for select to authenticated using (private.can('tab.campaigns'));
create policy campaigns_write on public.campaigns for all to authenticated using (private.can('campaigns.edit')) with check (private.can('campaigns.edit'));
create policy recipients_read on public.campaign_recipients for select to authenticated using (private.can('tab.campaigns'));
create policy recipients_update on public.campaign_recipients for update to authenticated using (private.can('campaigns.edit')) with check (private.can('campaigns.edit'));

create policy audit_read on public.audit for select to authenticated using (private.can('audit.view'));
create policy audit_insert on public.audit for insert to authenticated with check (user_id = auth.uid() and private.my_role() is not null);

create policy hs_owners_read on public.hs_owners for select to authenticated using (private.my_role() is not null);
create policy hs_calls_read on public.hs_calls for select to authenticated using (private.owner_in_scope(owner_id));
create policy hs_contacts_read on public.hs_contacts for select to authenticated using (private.my_role() is not null);
create policy hs_companies_read on public.hs_companies for select to authenticated using (private.my_role() is not null);
create policy hs_deals_read on public.hs_deals for select to authenticated using (private.can('tab.pipeline'));
create policy hs_lists_read on public.hs_lists for select to authenticated using (private.my_role() is not null);
create policy sync_state_read on public.sync_state for select to authenticated using (private.my_role() is not null);

-- ---------- Guards: who may change which fields ----------
create or replace function private.profiles_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then return new; end if; -- server functions
  if new.id <> old.id or new.email <> old.email or new.is_owner <> old.is_owner then
    raise exception 'Email and owner status are changed through account management, not directly.';
  end if;
  if old.id = auth.uid() and (new.role <> old.role or new.active <> old.active) then
    raise exception 'You can''t change your own role or switch yourself off.';
  end if;
  if old.is_owner and (new.role <> 'admin' or not new.active) then
    raise exception 'The owner stays an active admin.';
  end if;
  if old.role = 'admin' and old.active and (new.role <> 'admin' or not new.active)
     and not exists (select 1 from public.profiles p where p.role = 'admin' and p.active and p.id <> old.id) then
    raise exception 'Keep at least one active admin.';
  end if;
  if new.role <> 'rep' then new.team_lead := null; end if;
  if new.role <> old.role then perform private.add_audit('Changed role', new.name || ' to ' || new.role); end if;
  if new.active <> old.active then perform private.add_audit(case when new.active then 'Switched account on' else 'Switched account off' end, new.name); end if;
  return new;
end $$;
create trigger profiles_guard before update on public.profiles for each row execute function private.profiles_guard();

create or replace function private.bookings_before_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null then
    new.setter_id := auth.uid();
    new.qa_status := 'pending'; new.qa_by := null; new.qa_at := null; new.qa_checks := '{}'; new.qa_reason := null;
    new.decision := 'pending'; new.decision_at := null; new.decision_reason := null;
    new.outcome := 'upcoming'; new.invoice_id := null; new.created_at := now();
  end if;
  return new;
end $$;
create trigger bookings_before_insert before insert on public.bookings for each row execute function private.bookings_before_insert();

create or replace function private.bookings_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  qa_changed boolean := (new.qa_status, new.qa_checks, coalesce(new.qa_reason, '')) is distinct from (old.qa_status, old.qa_checks, coalesce(old.qa_reason, ''));
  detail_changed boolean := (new.firm, new.contact, coalesce(new.contact_role, ''), new.call_at, coalesce(new.size, ''), new.need, coalesce(new.timing, ''), coalesce(new.notes, ''))
                            is distinct from (old.firm, old.contact, coalesce(old.contact_role, ''), old.call_at, coalesce(old.size, ''), old.need, coalesce(old.timing, ''), coalesce(old.notes, ''));
begin
  if me is null then return new; end if;
  if new.setter_id <> old.setter_id or new.client_id <> old.client_id or new.created_at <> old.created_at then
    raise exception 'The setter, client and booking date can''t be changed.';
  end if;
  if qa_changed then
    if old.qa_status = 'fix' and new.qa_status = 'pending' and old.setter_id = me then
      new.qa_by := null; new.qa_at := null; new.qa_checks := '{}'; new.qa_reason := null;
    elsif private.can('qa.review') and private.in_scope(old.setter_id) and (old.setter_id <> me or private.my_role() = 'admin') and old.decision = 'pending' then
      if new.qa_status = 'pass' and not (
        coalesce((new.qa_checks ->> 'person')::boolean, false) and coalesce((new.qa_checks ->> 'fit')::boolean, false) and
        coalesce((new.qa_checks ->> 'need')::boolean, false) and coalesce((new.qa_checks ->> 'time')::boolean, false) and
        coalesce((new.qa_checks ->> 'invite')::boolean, false) and coalesce((new.qa_checks ->> 'notes')::boolean, false)) then
        raise exception 'All six quality points must be ticked to pass.';
      end if;
      new.qa_by := me; new.qa_at := now();
    else
      raise exception 'You can''t quality-check this booking.';
    end if;
  else
    new.qa_by := old.qa_by; new.qa_at := old.qa_at;
  end if;
  if new.decision is distinct from old.decision or coalesce(new.decision_reason, '') is distinct from coalesce(old.decision_reason, '') then
    if not private.can('client.decide') then raise exception 'You can''t record the client''s decision.'; end if;
    if new.qa_status <> 'pass' then raise exception 'A booking must pass its quality check before the client decides.'; end if;
    if new.decision = 'rejected' and coalesce(trim(new.decision_reason), '') = '' then raise exception 'Add the client''s reason.'; end if;
    new.decision_at := case when new.decision = 'pending' then null else now() end;
  else
    new.decision_at := old.decision_at;
  end if;
  if new.outcome is distinct from old.outcome and not (private.can('client.decide') or old.setter_id = me) then
    raise exception 'You can''t record whether this call happened.';
  end if;
  if new.invoice_id is distinct from old.invoice_id and not private.can('invoices.edit') then
    raise exception 'Only people who manage invoices can change this.';
  end if;
  if detail_changed and not ((old.setter_id = me and old.qa_status in ('pending', 'fix')) or private.can('client.decide')) then
    raise exception 'This booking has been checked, so its details are locked.';
  end if;
  return new;
end $$;
create trigger bookings_guard before update on public.bookings for each row execute function private.bookings_guard();

create or replace function private.invoices_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if auth.uid() is not null and old.status <> 'draft' and (new.lines <> old.lines or new.total <> old.total or new.client_id <> old.client_id) then
      raise exception 'Only draft invoices can be edited.';
    end if;
    if new.status = 'paid' and old.status <> 'paid' then new.paid_at := coalesce(new.paid_at, now()); end if;
    if new.status = 'sent' and old.status = 'draft' then new.issued_at := now(); new.due_at := now() + interval '14 days'; end if;
  end if;
  new.total := coalesce((select sum((l ->> 'q')::numeric * (l ->> 'u')::numeric) from jsonb_array_elements(new.lines) l), 0);
  return new;
end $$;
create trigger invoices_guard before insert or update on public.invoices for each row execute function private.invoices_guard();

create or replace function private.touch_updated() returns trigger
language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
create trigger campaigns_touch before update on public.campaigns for each row execute function private.touch_updated();
create trigger playbook_touch before update on public.playbook for each row execute function private.touch_updated();

create or replace function private.settings_touch() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.updated_at := now();
  new.updated_by := (select id from public.profiles where id = auth.uid());
  return new;
end $$;
create trigger settings_touch before update on public.settings for each row execute function private.settings_touch();

-- ---------- Audit log written by the database itself ----------
create or replace function private.audit_row() returns trigger
language plpgsql security definer set search_path = '' as $$
declare c text;
begin
  if auth.uid() is null then return coalesce(new, old); end if;
  if tg_table_name = 'bookings' then
    select name into c from public.clients where id = coalesce(new.client_id, old.client_id);
    if tg_op = 'INSERT' then perform private.add_audit('Booked a call', new.firm || ' for ' || coalesce(c, 'a client'));
    elsif tg_op = 'DELETE' then perform private.add_audit('Deleted booking', old.firm);
    else
      if new.qa_status <> old.qa_status then perform private.add_audit(case new.qa_status when 'pass' then 'Passed quality check' when 'fix' then 'Sent booking back' when 'reject' then 'Failed quality check' else 'Resubmitted booking' end, new.firm || coalesce(': ' || new.qa_reason, '')); end if;
      if new.decision <> old.decision then perform private.add_audit(case new.decision when 'accepted' then 'Client accepted call' when 'rejected' then 'Client rejected call' else 'Reset client decision' end, new.firm || ' for ' || coalesce(c, 'a client') || coalesce(': ' || new.decision_reason, '')); end if;
      if new.outcome <> old.outcome then perform private.add_audit('Recorded call outcome', new.firm || ': ' || new.outcome); end if;
    end if;
  elsif tg_table_name = 'clients' then
    if tg_op = 'INSERT' then perform private.add_audit('Added client', new.name || ' (' || new.plan || ')');
    elsif tg_op = 'DELETE' then perform private.add_audit('Deleted client', old.name);
    elsif new.plan <> old.plan then perform private.add_audit('Moved client to monthly plan', new.name);
    elsif new.status <> old.status then perform private.add_audit(case when new.status = 'ended' then 'Ended client' else 'Reopened client' end, new.name);
    else perform private.add_audit('Edited client', new.name); end if;
  elsif tg_table_name = 'invoices' then
    select name into c from public.clients where id = coalesce(new.client_id, old.client_id);
    if tg_op = 'INSERT' then perform private.add_audit('Drafted invoice', new.number || ' for ' || coalesce(c, '') || ', £' || new.total);
    elsif tg_op = 'DELETE' then perform private.add_audit('Deleted invoice draft', old.number);
    elsif new.status <> old.status then perform private.add_audit('Invoice ' || new.status, new.number || ', £' || new.total); end if;
  elsif tg_table_name = 'payouts' then
    select name into c from public.profiles where id = new.setter_id;
    perform private.add_audit('Paid setter', coalesce(c, '') || ', £' || new.amount);
  elsif tg_table_name = 'settings' then perform private.add_audit('Changed settings', 'Prices, pay, targets or clearance');
  elsif tg_table_name = 'suppression' then
    if tg_op = 'INSERT' then perform private.add_audit('Added to do-not-contact list', new.value);
    else perform private.add_audit('Removed from do-not-contact list', old.value); end if;
  elsif tg_table_name = 'screenings' and tg_op = 'INSERT' then perform private.add_audit('Recorded TPS/CTPS screening', new.list_name);
  elsif tg_table_name = 'campaigns' then
    if tg_op = 'INSERT' then perform private.add_audit('Created campaign', new.name);
    elsif tg_op = 'DELETE' then perform private.add_audit('Deleted campaign', old.name);
    elsif new.status <> old.status then perform private.add_audit('Campaign ' || new.status, new.name); end if;
  end if;
  return coalesce(new, old);
end $$;
create trigger audit_bookings after insert or update or delete on public.bookings for each row execute function private.audit_row();
create trigger audit_clients after insert or update or delete on public.clients for each row execute function private.audit_row();
create trigger audit_invoices after insert or update or delete on public.invoices for each row execute function private.audit_row();
create trigger audit_payouts after insert on public.payouts for each row execute function private.audit_row();
create trigger audit_settings after update on public.settings for each row execute function private.audit_row();
create trigger audit_suppression after insert or delete on public.suppression for each row execute function private.audit_row();
create trigger audit_screenings after insert on public.screenings for each row execute function private.audit_row();
create trigger audit_campaigns after insert or update or delete on public.campaigns for each row execute function private.audit_row();

-- ---------- Call outcomes: HubSpot outcome codes mapped to what Kestrel counts ----------
create or replace function public.call_category(disp text, call_status text, dur_ms int) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select s.data -> 'dispositions' -> disp ->> 'category' from public.settings s where s.id = 1 and disp is not null),
    case disp
      when 'f240bbac-87c9-4f6e-bf70-924b57d47db7' then 'conversation'
      when '73a0d17f-1163-4015-bdd5-ec830791da20' then 'no_answer'
      when '9d9162e7-6cf3-4944-bf63-4dff82258764' then 'no_answer'
      when 'b2cf5968-551e-4856-9783-52b3da59a7d0' then 'voicemail'
      when 'a4c4c377-d246-4b32-a13b-75a56a4cd0ff' then 'gatekeeper'
      when '17b47fee-58de-441e-a44c-c6300d46f273' then 'wrong_number'
      else null end,
    case when coalesce(dur_ms, 0) >= 60000 then 'conversation'
         when upper(coalesce(call_status, '')) in ('NO_ANSWER', 'BUSY', 'FAILED', 'CANCELED') then 'no_answer'
         else 'other' end)
$$;

create or replace function private.hs_calls_category() returns trigger
language plpgsql as $$
begin new.category := public.call_category(new.disposition, new.status, new.duration_ms); return new; end $$;
create trigger hs_calls_category before insert or update on public.hs_calls for each row execute function private.hs_calls_category();

-- ---------- Small RPCs the app calls ----------
create or replace function public.kestrel_status() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'initialised', exists (select 1 from public.profiles),
    'company', coalesce((select data ->> 'company' from public.settings where id = 1), 'Kestrel'))
$$;
grant execute on function public.kestrel_status() to anon, authenticated;

create or replace function public.touch_sign_in() returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set last_sign_in_at = now(), activated_at = coalesce(activated_at, now())
   where id = auth.uid() and active;
  if found then perform private.add_audit('Signed in', ''); end if;
end $$;
revoke execute on function public.touch_sign_in() from public, anon;
grant execute on function public.touch_sign_in() to authenticated;

create or replace function public.recompute_call_categories() returns int
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if not private.can('integrations.manage') then raise exception 'Not allowed.'; end if;
  update public.hs_calls set category = public.call_category(disposition, status, duration_ms);
  get diagnostics n = row_count;
  perform private.add_audit('Re-mapped call outcomes', n || ' calls');
  return n;
end $$;
revoke execute on function public.recompute_call_categories() from public, anon;
grant execute on function public.recompute_call_categories() to authenticated;

revoke execute on function private.add_audit(text, text) from public, anon, authenticated;

-- ---------- Server-only helpers for the edge functions (secret key only) ----------
create or replace function public.server_get_secret(secret_name text) returns text
language sql stable security definer set search_path = '' as $$
  select value from private.secrets where name = secret_name
$$;
create or replace function public.server_set_secret(secret_name text, secret_value text) returns void
language sql security definer set search_path = '' as $$
  insert into private.secrets (name, value, updated_at) values (secret_name, secret_value, now())
  on conflict (name) do update set value = excluded.value, updated_at = now()
$$;
revoke execute on function public.server_get_secret(text), public.server_set_secret(text, text) from public, anon, authenticated;
grant execute on function public.server_get_secret(text), public.server_set_secret(text, text) to service_role;

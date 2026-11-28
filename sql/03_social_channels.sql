-- =====================================================================
-- DCS 360 CRM - upgrade for Facebook Messenger + Instagram DMs
-- Safe to run more than once.
-- =====================================================================

alter table crm.leads add column if not exists fb_psid text;
alter table crm.leads add column if not exists ig_id   text;
create unique index if not exists leads_fb_psid_uidx on crm.leads (fb_psid) where fb_psid is not null;
create unique index if not exists leads_ig_id_uidx   on crm.leads (ig_id)   where ig_id   is not null;

-- one row per incoming Meta message id, so retries from Meta are never answered twice
create unique index if not exists activities_mid_uidx on crm.activities ((meta->>'mid')) where meta ? 'mid';

-- Find or create a lead from a Messenger PSID or Instagram IGSID
create or replace function crm.upsert_lead_by_social(p_channel text, p_id text, p_name text)
returns setof crm.leads language plpgsql as $$
declare v_id uuid;
begin
  if p_channel = 'facebook' then
    select id into v_id from crm.leads where fb_psid = p_id;
  else
    select id into v_id from crm.leads where ig_id = p_id;
  end if;

  if v_id is null then
    insert into crm.leads (fb_psid, ig_id, name, source, last_inbound_at)
    values (case when p_channel = 'facebook' then p_id end,
            case when p_channel = 'instagram' then p_id end,
            nullif(p_name, ''), p_channel, now())
    returning id into v_id;
  else
    update crm.leads set last_inbound_at = now(), updated_at = now(),
           name = coalesce(name, nullif(p_name, ''))
     where id = v_id;
  end if;
  return query select * from crm.leads where id = v_id;
end $$;

-- Log an incoming social message once. Returns is_new = false for Meta retries.
create or replace function crm.log_social_inbound(p_lead uuid, p_channel text, p_mid text, p_content text)
returns table (is_new boolean, activity_id bigint) language plpgsql as $$
declare v_id bigint;
begin
  insert into crm.activities (lead_id, type, channel, direction, actor, content, meta)
  values (p_lead, 'message', p_channel, 'in', 'customer', p_content, jsonb_build_object('mid', p_mid))
  on conflict ((meta->>'mid')) where meta ? 'mid' do nothing
  returning id into v_id;
  return query select v_id is not null, v_id;
end $$;

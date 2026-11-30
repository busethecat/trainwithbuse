-- ============================================================
-- Newsletter / waitlist subscribers with double opt-in
-- Used only by the email-capture Worker (workers/email-capture, service key).
-- Nothing here is readable or writable with the public key.
-- Safe to run more than once.
-- ============================================================

create table if not exists public.newsletter_subscribers (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (email = lower(email) and char_length(email) between 6 and 254),
  source text not null check (source in ('lab-waitlist', 'quiz', 'homepage')),   -- first signup
  sources text[] not null default '{}',                                            -- every form used since
  lang text not null default 'en' check (lang in ('en', 'de', 'tr')),
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'unsubscribed')),
  consent_text text not null,                     -- the exact checkbox text shown (set by the Worker, per form and language)
  consent_version text not null,
  meta jsonb not null default '{}'::jsonb,        -- e.g. quiz: {plan, title, newsletter}
  confirm_token uuid,                             -- one-time; cleared once confirmed
  confirm_sent_at timestamptz,                    -- max one confirmation email per 24 h
  unsubscribe_token uuid not null default gen_random_uuid(),
  created_at timestamptz not null default now(),
  confirmed_at timestamptz,
  unsubscribed_at timestamptz,
  updated_at timestamptz not null default now()
);
create index if not exists newsletter_status_idx on public.newsletter_subscribers (status);
alter table public.newsletter_subscribers enable row level security;   -- no policies: service key only
revoke all on public.newsletter_subscribers from anon, authenticated;

-- Abuse protection: one row per request, IP stored only as a salted SHA-256 hash, kept 7 days
create table if not exists public.email_capture_attempts (
  id bigint generated always as identity primary key,
  ip_hash text not null,
  email text,
  created_at timestamptz not null default now()
);
create index if not exists email_capture_attempts_ip_idx on public.email_capture_attempts (ip_hash, created_at desc);
create index if not exists email_capture_attempts_email_idx on public.email_capture_attempts (email, created_at desc);
alter table public.email_capture_attempts enable row level security;
revoke all on public.email_capture_attempts from anon, authenticated;

-- Sign-up. Returns what the Worker should do:
--   send            → send the confirmation email with confirm_token
--   already         → already confirmed (no confirmation email; same answer to the visitor;
--                     quiz: send_result = true → the Worker sends the result, max once per 24 h)
--   recently_sent   → a confirmation went out in the last 24 h (no email)
--   rate_limited    → too many requests from this IP or for this address
-- Limits: per IP 5 per 10 min and 20 per 24 h; per address 3 per hour.
create or replace function public.newsletter_subscribe(p_email text, p_source text, p_lang text, p_consent_text text,
                                                       p_consent_version text, p_ip_hash text, p_meta jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_email text := lower(trim(p_email));
  v_lang text := case when p_lang in ('en', 'de', 'tr') then p_lang else 'en' end;
  s public.newsletter_subscribers;
  v_token uuid;
begin
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(v_email) > 254 then raise exception 'invalid_email'; end if;
  if p_source not in ('lab-waitlist', 'quiz', 'homepage') then raise exception 'invalid_source'; end if;

  insert into public.email_capture_attempts (ip_hash, email) values (p_ip_hash, v_email);
  if (select count(*) from public.email_capture_attempts where ip_hash = p_ip_hash and created_at > now() - interval '10 minutes') > 5
     or (select count(*) from public.email_capture_attempts where ip_hash = p_ip_hash and created_at > now() - interval '24 hours') > 20
     or (select count(*) from public.email_capture_attempts where email = v_email and created_at > now() - interval '1 hour') > 3 then
    return jsonb_build_object('result', 'rate_limited');
  end if;

  select * into s from public.newsletter_subscribers where email = v_email for update;
  if not found then
    insert into public.newsletter_subscribers (email, source, sources, lang, consent_text, consent_version, meta)
    values (v_email, p_source, array[p_source], v_lang, p_consent_text, p_consent_version, coalesce(p_meta, '{}'::jsonb))
    returning * into s;
  else
    update public.newsletter_subscribers set
      sources = (select array_agg(distinct x) from unnest(sources || array[p_source]) x),
      lang = v_lang, meta = meta || coalesce(p_meta, '{}'::jsonb),
      -- a new sign-up after unsubscribing starts a new opt-in with the new consent text
      status = case when status = 'unsubscribed' then 'pending' else status end,
      consent_text = case when status = 'confirmed' then consent_text else p_consent_text end,
      consent_version = case when status = 'confirmed' then consent_version else p_consent_version end,
      updated_at = now()
    where id = s.id returning * into s;
  end if;

  if s.status = 'confirmed' then
    -- Address already confirmed (e.g. via the waitlist) and now asks for a quiz result: the Worker sends
    -- the result directly, at most once per 24 h (the address owner has already proven it is theirs)
    if p_source = 'quiz' and (s.confirm_sent_at is null or s.confirm_sent_at <= now() - interval '24 hours') then
      update public.newsletter_subscribers set confirm_sent_at = now(), updated_at = now() where id = s.id;
      return jsonb_build_object('result', 'already', 'send_result', true, 'lang', s.lang, 'unsubscribe_token', s.unsubscribe_token);
    end if;
    return jsonb_build_object('result', 'already', 'source', p_source, 'lang', s.lang);
  end if;
  if s.confirm_sent_at is not null and s.confirm_sent_at > now() - interval '24 hours' then
    return jsonb_build_object('result', 'recently_sent');
  end if;
  v_token := gen_random_uuid();
  update public.newsletter_subscribers set confirm_token = v_token, confirm_sent_at = now(), updated_at = now() where id = s.id;
  return jsonb_build_object('result', 'send', 'confirm_token', v_token, 'lang', s.lang, 'source', p_source);
end $$;

-- Confirm (one-time token, valid 7 days after it was sent)
create or replace function public.newsletter_confirm(p_token uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s public.newsletter_subscribers;
begin
  select * into s from public.newsletter_subscribers
  where confirm_token = p_token and confirm_sent_at > now() - interval '7 days' for update;
  if not found then return jsonb_build_object('ok', false); end if;
  update public.newsletter_subscribers set status = 'confirmed', confirmed_at = coalesce(confirmed_at, now()), unsubscribed_at = null,
    confirm_token = null, updated_at = now()
  where id = s.id returning * into s;
  return jsonb_build_object('ok', true, 'email', s.email, 'lang', s.lang, 'sources', s.sources, 'meta', s.meta,
                            'unsubscribe_token', s.unsubscribe_token);
end $$;

-- Unsubscribe (stable token from every email; also used by one-click List-Unsubscribe)
create or replace function public.newsletter_unsubscribe(p_token uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s public.newsletter_subscribers;
begin
  update public.newsletter_subscribers set status = 'unsubscribed', unsubscribed_at = coalesce(unsubscribed_at, now()),
    confirm_token = null, updated_at = now()
  where unsubscribe_token = p_token returning * into s;
  if not found then return jsonb_build_object('ok', false); end if;
  return jsonb_build_object('ok', true, 'lang', s.lang);
end $$;

-- Counts for one Berlin day (the daily summary to Buse: numbers only, no addresses)
create or replace function public.newsletter_daily_summary(p_day date)
returns jsonb language sql stable security definer set search_path = public as $$
  with b as (select (p_day::timestamp at time zone 'Europe/Berlin') as f, ((p_day + 1)::timestamp at time zone 'Europe/Berlin') as t)
  select jsonb_build_object(
    'day', p_day,
    'signups', (select count(*) from public.newsletter_subscribers, b where created_at >= b.f and created_at < b.t),
    'confirmed', (select count(*) from public.newsletter_subscribers, b where confirmed_at >= b.f and confirmed_at < b.t),
    'unsubscribed', (select count(*) from public.newsletter_subscribers, b where unsubscribed_at >= b.f and unsubscribed_at < b.t),
    'confirmed_by_form', (select coalesce(jsonb_object_agg(src, n), '{}'::jsonb) from (
        select unnest(sources) as src, count(*) as n from public.newsletter_subscribers, b
        where confirmed_at >= b.f and confirmed_at < b.t group by 1) x),
    'lab_waitlist_total', (select count(*) from public.newsletter_subscribers where status = 'confirmed' and 'lab-waitlist' = any (sources)),
    'confirmed_total', (select count(*) from public.newsletter_subscribers where status = 'confirmed'),
    'requests', (select count(*) from public.email_capture_attempts, b where created_at >= b.f and created_at < b.t) );
$$;

-- Housekeeping: attempts after 7 days; sign-ups never confirmed after 30 days
create or replace function public.newsletter_cleanup()
returns jsonb language plpgsql security definer set search_path = public as $$
declare a integer; p integer;
begin
  delete from public.email_capture_attempts where created_at < now() - interval '7 days';
  get diagnostics a = row_count;
  delete from public.newsletter_subscribers where status = 'pending' and confirmed_at is null and created_at < now() - interval '30 days';
  get diagnostics p = row_count;
  return jsonb_build_object('attempts_deleted', a, 'unconfirmed_deleted', p);
end $$;

revoke all on function public.newsletter_subscribe(text, text, text, text, text, text, jsonb), public.newsletter_confirm(uuid),
  public.newsletter_unsubscribe(uuid), public.newsletter_daily_summary(date), public.newsletter_cleanup() from public, anon, authenticated;
grant execute on function public.newsletter_subscribe(text, text, text, text, text, text, jsonb), public.newsletter_confirm(uuid),
  public.newsletter_unsubscribe(uuid), public.newsletter_daily_summary(date), public.newsletter_cleanup() to service_role;

notify pgrst, 'reload schema';

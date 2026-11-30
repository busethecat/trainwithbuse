-- ============================================================================
-- Member dashboard v2 — app-ready backend (Phase B)
-- Run once in Supabase → SQL Editor, AFTER class_attendance.sql and
-- class_memberships.sql. Written to be safe to run again.
--
-- What this adds
--   1. Profiles: weekly goal, language, email switches, opt-out token; a trigger
--      that creates the profile (incl. date of birth) when an account is created.
--   2. Stripe ↔ member links by ID: user_id + stripe_subscription_id on memberships,
--      stripe_customers, pending purchases for buyers without an account yet.
--   3. activity_events: one generic log (class | lab | coaching | healthkit | strava |
--      whoop). The badge engine reads only this table.
--   4. Badges: badge_definitions (all automatic) + badge_awards (one row per earn).
--   5. outbox: emails and Stripe jobs for the member-api Worker.
--   6. Cancellations (dashboard / portal / public §312k form), cancellation feedback,
--      birthday gifts.
--   7. api_me_dashboard(): the one JSON the web dashboard and the iOS / watchOS
--      apps read (POST /rest/v1/rpc/api_me_dashboard with the member's session).
--   8. Job functions the Worker cron calls with the service key.
--
-- Times: Berlin. Weeks: ISO weeks (Monday–Sunday) in Berlin time.
-- ============================================================================


-- ── 0. Helpers ──────────────────────────────────────────────────────────────
create or replace function public.berlin_week_start(p_at timestamptz)
returns date language sql immutable as $$
  select date_trunc('week', p_at at time zone 'Europe/Berlin')::date;
$$;

create or replace function public.berlin_week_key(p_week_start date)
returns text language sql immutable as $$
  select to_char(p_week_start, 'IYYY-"W"IW');
$$;

create or replace function public.is_admin()
returns boolean language sql stable as $$
  select coalesce(auth.jwt() ->> 'email', '') = 'hello@trainwithbuse.com';
$$;


-- ── 1. Profiles ─────────────────────────────────────────────────────────────
alter table public.user_profiles add column if not exists date_of_birth date;
alter table public.user_profiles add column if not exists lang text check (lang in ('en', 'de', 'tr'));
alter table public.user_profiles add column if not exists weekly_goal smallint not null default 2 check (weekly_goal between 1 and 4);
alter table public.user_profiles add column if not exists badge_emails boolean not null default true;
alter table public.user_profiles add column if not exists birthday_emails boolean not null default true;
alter table public.user_profiles add column if not exists email_prefs_token uuid not null default gen_random_uuid();
alter table public.user_profiles add column if not exists dob_prompt_dismissed_at timestamptz;
alter table public.user_profiles add column if not exists last_dashboard_at timestamptz;
create unique index if not exists user_profiles_email_prefs_token_key on public.user_profiles (email_prefs_token);

-- Creates the profile from the sign-up form's metadata (works even when email
-- confirmation means there is no session yet), then links Stripe records that
-- were bought with this email before the account existed.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  full_name text := coalesce(meta ->> 'full_name', meta ->> 'name', '');
begin
  begin
    insert into public.user_profiles (user_id, email, first_name, last_name, date_of_birth, gender, lang, updated_at)
    values (
      new.id, new.email,
      nullif(split_part(full_name, ' ', 1), ''),
      nullif(substr(full_name, length(split_part(full_name, ' ', 1)) + 2), ''),
      case when (meta ->> 'date_of_birth') ~ '^\d{4}-\d{2}-\d{2}$' then (meta ->> 'date_of_birth')::date end,
      nullif(meta ->> 'gender', ''),
      case when meta ->> 'lang' in ('en', 'de', 'tr') then meta ->> 'lang' end,
      now())
    on conflict (user_id) do update set
      date_of_birth = coalesce(public.user_profiles.date_of_birth, excluded.date_of_birth),
      lang = coalesce(public.user_profiles.lang, excluded.lang);
    perform public.link_member_records(new.id);
  exception when others then
    raise warning 'handle_new_user failed for %: %', new.id, sqlerrm;
  end;
  return new;
end $$;

-- Email changes happen only in our Profile page (Supabase confirms them); the
-- member-api Worker then updates the Stripe customer email by customer ID.
create or replace function public.handle_user_email_change()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  begin
    if new.email is distinct from old.email then
      update public.user_profiles set email = new.email, updated_at = now() where user_id = new.id;
      insert into public.outbox (kind, user_id, payload, dedupe_key)
      values ('stripe_customer_email', new.id, jsonb_build_object('email', new.email),
              'stripe_customer_email:' || new.id || ':' || new.email)
      on conflict (dedupe_key) do nothing;
    end if;
  exception when others then
    raise warning 'handle_user_email_change failed for %: %', new.id, sqlerrm;
  end;
  return new;
end $$;


-- ── 2. Stripe ↔ member links (by ID) ────────────────────────────────────────
create table if not exists public.stripe_customers (
  stripe_customer_id text primary key,
  user_id uuid references auth.users (id) on delete set null,
  email_at_link text,
  created_at timestamptz not null default now()
);
create index if not exists stripe_customers_user_idx on public.stripe_customers (user_id);
alter table public.stripe_customers enable row level security;   -- service key only

alter table public.class_memberships add column if not exists user_id uuid references auth.users (id) on delete set null;
alter table public.class_memberships add column if not exists stripe_subscription_id text;
alter table public.class_memberships add column if not exists billing_interval text check (billing_interval in ('month', 'year'));  -- year = one-off payment, 12 months, never auto-charged
alter table public.class_memberships add column if not exists cancel_requested_at timestamptz;
alter table public.class_memberships add column if not exists cancel_source text check (cancel_source in ('dashboard', 'portal', 'public_form', 'annual_auto'));
alter table public.class_memberships add column if not exists cancel_reason text check (cancel_reason in ('no_time', 'price', 'not_expected', 'other'));
alter table public.class_memberships add column if not exists renewal_offer_sent_at timestamptz;
alter table public.class_memberships add column if not exists feedback_token uuid not null default gen_random_uuid();
create unique index if not exists class_memberships_subscription_key on public.class_memberships (stripe_subscription_id) where stripe_subscription_id is not null;
create index if not exists class_memberships_user_idx on public.class_memberships (user_id);

update public.class_memberships set stripe_subscription_id = stripe_ref
where stripe_subscription_id is null and stripe_ref like 'sub\_%';

-- Purchases (Lab, coaching) made before the buyer had an account
create table if not exists public.pending_purchases (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  course_id text not null,
  stripe_session_id text not null,
  stripe_customer_id text,
  created_at timestamptz not null default now(),
  claimed_by uuid references auth.users (id) on delete set null,
  claimed_at timestamptz,
  unique (stripe_session_id, course_id)
);
alter table public.pending_purchases enable row level security;  -- service key only

-- Links records that were bought with this account's email before it existed.
-- Used once per account (at sign-up); afterwards everything is matched by ID.
create or replace function public.link_member_records(p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_email text;
begin
  select lower(email) into v_email from auth.users where id = p_user;
  if v_email is null then return; end if;

  update public.class_memberships set user_id = p_user
  where user_id is null and lower(email) = v_email;

  update public.stripe_customers set user_id = p_user
  where user_id is null and lower(email_at_link) = v_email;

  insert into public.purchases (user_id, course_id, created_at)
  select p_user, pp.course_id, pp.created_at
  from public.pending_purchases pp
  where pp.claimed_at is null and lower(pp.email) = v_email
    and not exists (select 1 from public.purchases pu where pu.user_id::text = p_user::text and pu.course_id = pp.course_id);

  update public.pending_purchases set claimed_by = p_user, claimed_at = now()
  where claimed_at is null and lower(email) = v_email;
end $$;
revoke all on function public.link_member_records(uuid) from public, anon, authenticated;
grant execute on function public.link_member_records(uuid) to service_role;

-- Existing memberships: link to accounts once, by email (the only time email is used)
update public.class_memberships m set user_id = u.id
from auth.users u
where m.user_id is null and lower(u.email) = lower(m.email);

-- Membership writes from the Stripe webhook. Matched by stripe_ref (subscription
-- ID, or checkout session ID for a one-time payment); never by email. Events older
-- than the last one applied are ignored, so a late "updated" can't undo a "deleted".
create or replace function public.upsert_class_membership(p jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_ref text := p ->> 'stripe_ref';
  v_event timestamptz := (p ->> 'event_at')::timestamptz;
  v_cancel boolean := coalesce((p ->> 'cancel_at_period_end')::boolean, false);
  m public.class_memberships;
begin
  for attempt in 1..2 loop
    select * into m from public.class_memberships where stripe_ref = v_ref for update;
    if found then
      if m.last_event_at > v_event then return; end if;
      update public.class_memberships set
        stripe_subscription_id = coalesce(stripe_subscription_id, p ->> 'stripe_subscription_id'),
        stripe_customer_id = coalesce(stripe_customer_id, p ->> 'stripe_customer_id'),
        user_id = coalesce(user_id, (p ->> 'user_id')::uuid),
        email = coalesce(email, p ->> 'email'),
        plan = coalesce(p ->> 'plan', plan),
        billing_interval = coalesce(p ->> 'billing_interval', billing_interval),
        status = coalesce(p ->> 'status', status),
        current_period_start = coalesce((p ->> 'current_period_start')::timestamptz, current_period_start),
        current_period_end = coalesce((p ->> 'current_period_end')::timestamptz, current_period_end),
        cancel_at_period_end = v_cancel,
        -- a renewal / undo clears the recorded cancellation
        cancel_requested_at = case when v_cancel then cancel_requested_at end,
        cancel_source = case when v_cancel then cancel_source end,
        cancel_reason = case when v_cancel then cancel_reason end,
        ended_at = (p ->> 'ended_at')::timestamptz,
        last_event_at = v_event,
        updated_at = now()
      where id = m.id;
      return;
    end if;
    begin
      insert into public.class_memberships (
        stripe_ref, stripe_subscription_id, stripe_customer_id, user_id, email, plan, billing_interval, status,
        current_period_start, current_period_end, cancel_at_period_end, ended_at, last_event_at)
      values (
        v_ref, p ->> 'stripe_subscription_id', p ->> 'stripe_customer_id', (p ->> 'user_id')::uuid,
        p ->> 'email', p ->> 'plan', p ->> 'billing_interval', p ->> 'status',
        (p ->> 'current_period_start')::timestamptz, (p ->> 'current_period_end')::timestamptz,
        v_cancel, (p ->> 'ended_at')::timestamptz, v_event);
      return;
    exception when unique_violation then
      -- created by a concurrent event a moment ago: loop once more and update it
    end;
  end loop;
end $$;
revoke all on function public.upsert_class_membership(jsonb) from public, anon, authenticated;
grant execute on function public.upsert_class_membership(jsonb) to service_role;

-- Records Lab / coaching purchases for an account; repeated calls (Stripe retries) add nothing
create or replace function public.record_purchases(p_user uuid, p_courses text[])
returns integer language plpgsql security definer set search_path = public as $$
declare
  n integer;
begin
  with ins as (
    insert into public.purchases (user_id, course_id, created_at)
    select p_user, c, now() from unnest(p_courses) as c
    where not exists (select 1 from public.purchases pu where pu.user_id::text = p_user::text and pu.course_id = c)
    returning 1)
  select count(*) into n from ins;
  return n;
end $$;
revoke all on function public.record_purchases(uuid, text[]) from public, anon, authenticated;
grant execute on function public.record_purchases(uuid, text[]) to service_role;

-- Start of a newly bought annual year: today, or the end of the year already paid
-- for (renewing early never loses days). Matched by user ID, or by email before linking.
create or replace function public.annual_period_start(p_user uuid, p_email text)
returns timestamptz language sql stable security definer set search_path = public as $$
  select greatest(now(), coalesce(max(m.current_period_end), now()))
  from public.class_memberships m
  where m.billing_interval = 'year' and m.status = 'paid' and m.current_period_end > now()
    and (m.user_id = p_user or (p_user is null and lower(m.email) = lower(p_email)));
$$;
revoke all on function public.annual_period_start(uuid, text) from public, anon, authenticated;
grant execute on function public.annual_period_start(uuid, text) to service_role;

-- Last day of paid access, as a Berlin date: the day before the renewal date.
-- One definition for the card, the cancel sheet and every email.
create or replace function public.membership_last_day(p_period_end timestamptz)
returns date language sql immutable as $$
  select ((p_period_end at time zone 'Europe/Berlin')::date - 1);
$$;

-- Class access: by user ID; email only for memberships not yet linked to an account
create or replace function public.has_live_classes_access(p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from public.class_memberships m
    join auth.users u on u.id = p_user
    where (m.user_id = p_user or (m.user_id is null and lower(m.email) = lower(u.email)))
      and ((m.status in ('active', 'trialing', 'paid') and m.current_period_end > now() - interval '1 day')
        or (m.status = 'past_due' and m.current_period_start > now() - interval '7 days'))
  )
  or exists (select 1 from auth.users where id = p_user and email = 'hello@trainwithbuse.com');
$$;
revoke all on function public.has_live_classes_access(uuid) from public, anon, authenticated;


-- ── 3. Activity events ──────────────────────────────────────────────────────
create table if not exists public.activity_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  source text not null check (source in ('class', 'lab', 'coaching', 'healthkit', 'strava', 'whoop')),
  type text not null,
  occurred_at timestamptz not null,
  ref text not null,                        -- id in the source system; makes inserts idempotent
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (source, ref)
);
create index if not exists activity_events_user_time_idx on public.activity_events (user_id, occurred_at desc);

-- Session duration for 1:1 coaching (policy: 50 minutes unless agreed otherwise)
alter table public.bookings add column if not exists duration_min smallint not null default 50 check (duration_min between 15 and 180);

create or replace function public.activity_from_class_attendance()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  begin
    insert into public.activity_events (user_id, source, type, occurred_at, ref, metadata)
    select new.user_id, 'class', 'class_attended', s.starts_at, new.id::text, jsonb_build_object('format', s.format, 'session_id', s.id)
    from public.class_sessions s where s.id = new.session_id
    on conflict (source, ref) do nothing;
  exception when others then
    raise warning 'activity_from_class_attendance failed for %: %', new.id, sqlerrm;
  end;
  return new;
end $$;

create or replace function public.activity_from_lesson_progress()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  begin
    insert into public.activity_events (user_id, source, type, occurred_at, ref, metadata)
    values (new.user_id::text::uuid, 'lab', 'lesson_completed', coalesce(new.completed_at, now()),
            new.user_id::text || ':' || new.course_id || ':' || new.lesson_id::text,
            jsonb_build_object('course_id', new.course_id, 'lesson_id', new.lesson_id, 'lab', split_part(new.course_id, '-', 1),
                               'level', coalesce(substring(new.course_id from '-lab-([0-9]+)$')::int, 1)))
    on conflict (source, ref) do nothing;
  exception when others then
    raise warning 'activity_from_lesson_progress failed for %: %', new.id, sqlerrm;
  end;
  return new;
end $$;

-- A coaching session counts once its scheduled end has passed and it is confirmed.
-- Called by the Worker cron (hourly). Bookings cancelled before their end never count.
create or replace function public.record_completed_coaching_sessions()
returns integer language plpgsql security definer set search_path = public as $$
declare
  n integer;
begin
  with done as (
    insert into public.activity_events (user_id, source, type, occurred_at, ref, metadata)
    select b.user_id::text::uuid, 'coaching', 'session_completed',
           ((b.confirmed_date::text || ' ' || b.confirmed_time::text)::timestamp at time zone 'Europe/Berlin'),
           b.id::text, jsonb_build_object('session_type', b.session_type, 'duration_min', b.duration_min)
    from public.bookings b
    where b.status = 'confirmed' and b.user_id is not null
      and b.confirmed_date is not null and b.confirmed_time is not null
      and ((b.confirmed_date::text || ' ' || b.confirmed_time::text)::timestamp at time zone 'Europe/Berlin')
          + make_interval(mins => b.duration_min) < now()
    on conflict (source, ref) do nothing
    returning 1)
  select count(*) into n from done;
  return n;
end $$;
revoke all on function public.record_completed_coaching_sessions() from public, anon, authenticated;
grant execute on function public.record_completed_coaching_sessions() to service_role;

alter table public.activity_events enable row level security;
drop policy if exists "Members see their own activity" on public.activity_events;
create policy "Members see their own activity" on public.activity_events
  for select to authenticated using (user_id = auth.uid() or public.is_admin());


-- ── 4a. Lab levels: which Lab content is live (drives which Lab badges exist) ──
-- Each Lab has 3 levels (Foundation / Intermediate / Advanced) × 12 lessons.
-- To launch a level:  update public.lab_levels set live = true where lab = 'movement' and level = 2;
create table if not exists public.lab_levels (
  lab text not null check (lab in ('movement', 'sculpt', 'strength', 'metabolic')),
  level smallint not null check (level between 1 and 3),
  lessons smallint not null default 12,
  live boolean not null default false,
  primary key (lab, level)
);
insert into public.lab_levels (lab, level, live)
select l, v, v = 1 from unnest(array['movement', 'sculpt', 'strength', 'metabolic']) l, generate_series(1, 3) v
on conflict (lab, level) do nothing;
alter table public.lab_levels enable row level security;
drop policy if exists "Everyone signed in sees Lab levels" on public.lab_levels;
create policy "Everyone signed in sees Lab levels" on public.lab_levels for select to authenticated using (true);

-- ── 4. Badges (all automatic) ───────────────────────────────────────────────
create table if not exists public.badge_definitions (
  id text primary key,                      -- also the art file: badges/<id>.png
  category text not null check (category in ('classes', 'lab', 'coaching', 'consistency', 'birthday')),
  metric text not null check (metric in ('classes_attended', 'lab_level_lessons', 'lab_lessons', 'labs_completed', 'coaching_sessions', 'coaching_days_since_first', 'weekly_goal_met', 'birthday')),
  threshold integer not null default 1,
  metric_param text,                        -- e.g. the Lab ('movement') for lab_lessons
  repeatable boolean not null default false,
  hidden_until_earned boolean not null default false,
  email_on_earns integer[] not null default '{1}',   -- repeatable: {1,3,6,12}; {} = no badge email
  sort integer not null default 0,
  name jsonb not null,                      -- {"en": …, "de": …, "tr": …}
  description jsonb not null,
  active boolean not null default true
);
alter table public.badge_definitions add column if not exists lab text;
alter table public.badge_definitions add column if not exists lab_level smallint;
-- older copies of this table had a narrower metric list
alter table public.badge_definitions drop constraint if exists badge_definitions_metric_check;
alter table public.badge_definitions add constraint badge_definitions_metric_check check (metric in (
  'classes_attended', 'lab_level_lessons', 'lab_lessons', 'labs_completed', 'coaching_sessions', 'coaching_days_since_first', 'weekly_goal_met', 'birthday'));

insert into public.badge_definitions (id, category, metric, threshold, metric_param, repeatable, hidden_until_earned, email_on_earns, sort, name, description, active) values
  ('first-class',  'classes', 'classes_attended', 1,   null, false, false, '{1}', 10,
   '{"en":"First Class","de":"Erste Class","tr":"İlk Ders"}', '{"en":"Joined your first live class.","de":"Deine erste Live-Class.","tr":"İlk canlı dersine katıldın."}', true),
  ('classes-10',   'classes', 'classes_attended', 10,  null, false, false, '{1}', 11,
   '{"en":"10 Classes","de":"10 Classes","tr":"10 Ders"}', '{"en":"Ten live classes joined.","de":"Zehn Live-Classes.","tr":"On canlı ders! Gelmeye devam ediyorsun, bütün sır da bu."}', true),
  ('classes-25',   'classes', 'classes_attended', 25,  null, false, false, '{1}', 12,
   '{"en":"25 Classes","de":"25 Classes","tr":"25 Ders"}', '{"en":"Twenty-five live classes joined.","de":"25 Live-Classes.","tr":"Yirmi beş canlı ders."}', true),
  ('classes-50',   'classes', 'classes_attended', 50,  null, false, false, '{1}', 13,
   '{"en":"50 Classes","de":"50 Classes","tr":"50 Ders"}', '{"en":"Fifty live classes joined.","de":"50 Live-Classes.","tr":"Elli canlı ders."}', true),
  ('classes-100',  'classes', 'classes_attended', 100, null, false, false, '{1}', 14,
   '{"en":"100 Classes","de":"100 Classes","tr":"100 Ders"}', '{"en":"One hundred live classes joined.","de":"100 Live-Classes.","tr":"Yüz canlı ders."}', true),
  ('classes-200',  'classes', 'classes_attended', 200, null, false, false, '{1}', 15,
   '{"en":"200 Classes","de":"200 Classes","tr":"200 Ders"}', '{"en":"Two hundred live classes joined.","de":"200 Live-Classes.","tr":"İki yüz canlı ders."}', true),
  ('classes-500',  'classes', 'classes_attended', 500, null, false, false, '{1}', 16,
   '{"en":"500 Classes","de":"500 Classes","tr":"500 Ders"}', '{"en":"Five hundred live classes joined.","de":"500 Live-Classes.","tr":"Beş yüz canlı ders."}', true),
  ('lab-all-complete', 'lab', 'labs_completed', 4, null, false, false, '{1}', 39,
   '{"en":"All Labs","de":"Alle Labs","tr":"Tüm Lab’ler"}', '{"en":"All four Labs complete.","de":"Alle vier Labs abgeschlossen.","tr":"Dört Lab’in hepsini tamamladın."}', true),
  ('weekly-goal',  'consistency', 'weekly_goal_met', 1, null, true, false, '{1,3,6,12}', 30,
   '{"en":"Weekly Goal","de":"Wochenziel","tr":"Haftalık Hedef"}', '{"en":"Weekly goal met.","de":"Wochenziel erreicht.","tr":"Haftalık hedefine ulaştın."}', true),
  -- Coaching: sessions count when completed; "first week / month / 3 months" = a completed
  -- session at least 7 / 28 / 84 days after the first one (rewards coming back, not volume)
  ('coaching-first-session', 'coaching', 'coaching_sessions', 1,  null, false, false, '{1}', 40,
   '{"en":"First Session","de":"Erste Session","tr":"İlk Seans"}', '{"en":"Your first 1:1 coaching session.","de":"Deine erste 1:1-Session.","tr":"İlk birebir seansın. Güzel bir şeyin başlangıcı."}', true),
  ('coaching-first-week',    'coaching', 'coaching_days_since_first', 7,  null, false, false, '{1}', 41,
   '{"en":"First Week","de":"Erste Woche","tr":"İlk Hafta"}', '{"en":"Back for coaching a week after your first session.","de":"Eine Woche nach deiner ersten Session wieder dabei.","tr":"İlk seansından bir hafta sonra yine buradasın."}', true),
  ('coaching-first-month',   'coaching', 'coaching_days_since_first', 28, null, false, false, '{1}', 42,
   '{"en":"First Month","de":"Erster Monat","tr":"İlk Ay"}', '{"en":"Still coaching a month after your first session.","de":"Einen Monat nach deiner ersten Session noch dabei.","tr":"İlk seansından bir ay sonra hâlâ buradasın."}', true),
  ('coaching-5-sessions',    'coaching', 'coaching_sessions', 5,  null, false, false, '{1}', 43,
   '{"en":"5 Sessions","de":"5 Sessions","tr":"5 Seans"}', '{"en":"Five 1:1 coaching sessions.","de":"Fünf 1:1-Sessions.","tr":"Beş birebir seans."}', true),
  ('coaching-3-months',      'coaching', 'coaching_days_since_first', 84, null, false, false, '{1}', 44,
   '{"en":"3 Months","de":"3 Monate","tr":"3 Ay"}', '{"en":"Three months of coaching.","de":"Drei Monate Coaching.","tr":"Üç aylık koçluk."}', true),
  ('coaching-10-sessions',   'coaching', 'coaching_sessions', 10, null, false, false, '{1}', 45,
   '{"en":"10 Sessions","de":"10 Sessions","tr":"10 Seans"}', '{"en":"Ten 1:1 coaching sessions.","de":"Zehn 1:1-Sessions.","tr":"On birebir seans."}', true),
  -- Birthday: awarded by the birthday job; its email is the birthday email itself
  ('birthday', 'birthday', 'birthday', 1, null, false, true, '{}', 50,
   '{"en":"Birthday","de":"Geburtstag","tr":"Doğum Günü"}', '{"en":"Celebrated your birthday with us.","de":"Deinen Geburtstag mit uns gefeiert.","tr":"Doğum gününü bizimle kutladın."}', true)
on conflict (id) do update set
  category = excluded.category, metric = excluded.metric, threshold = excluded.threshold,
  metric_param = excluded.metric_param, repeatable = excluded.repeatable,
  hidden_until_earned = excluded.hidden_until_earned, email_on_earns = excluded.email_on_earns,
  sort = excluded.sort, name = excluded.name, description = excluded.description;

-- Lab badges: one per level (12 lessons) and one per Lab (all 3 levels, 36 lessons)
with labs(lab, name_en, name_de, name_tr, n) as (values
  ('movement', 'Movement Lab', 'Movement Lab', 'Movement Lab', 0), ('sculpt', 'Sculpt Lab', 'Sculpt Lab', 'Sculpt Lab', 1),
  ('strength', 'Strength Lab', 'Strength Lab', 'Strength Lab', 2), ('metabolic', 'Metabolic Lab', 'Metabolic Lab', 'Metabolic Lab', 3)
), levels(level, en, de, tr) as (values
  (1, 'Foundation', 'Foundation', 'Foundation'), (2, 'Intermediate', 'Intermediate', 'Intermediate'), (3, 'Advanced', 'Advanced', 'Advanced')
)
insert into public.badge_definitions (id, category, metric, threshold, metric_param, lab, lab_level, repeatable, hidden_until_earned, email_on_earns, sort, name, description, active)
select 'lab-' || lab || '-level-' || level, 'lab', 'lab_level_lessons', 12, lab, lab, level::smallint, false, false, '{1}'::integer[], 20 + n * 4 + level,
       jsonb_build_object('en', name_en || ' · ' || levels.en, 'de', name_de || ' · ' || levels.de, 'tr', name_tr || ' · ' || levels.tr),
       jsonb_build_object('en', 'All 12 lessons of ' || name_en || ' ' || levels.en || '.', 'de', 'Alle 12 Lektionen von ' || name_de || ' ' || levels.de || '.',
                          'tr', name_tr || ' ' || levels.tr || ' seviyesinin 12 dersinin hepsi.'), true
from labs, levels
union all
select 'lab-' || lab || '-complete', 'lab', 'lab_lessons', 36, lab, lab, null::smallint, false, false, '{1}'::integer[], 24 + n * 4,
       jsonb_build_object('en', name_en || ' complete', 'de', name_de || ' abgeschlossen', 'tr', name_tr || ' tamamlandı'),
       jsonb_build_object('en', 'All three levels of the ' || name_en || '.', 'de', 'Alle drei Level des ' || name_de || '.', 'tr', name_tr || '’in üç seviyesinin hepsi.'), true
from labs
on conflict (id) do update set
  category = excluded.category, metric = excluded.metric, threshold = excluded.threshold, metric_param = excluded.metric_param,
  lab = excluded.lab, lab_level = excluded.lab_level, sort = excluded.sort, name = excluded.name, description = excluded.description;

-- A badge exists for members only once its content is live (Lab levels per lab_levels)
create or replace function public.badge_visible(p_metric text, p_lab text, p_level smallint)
returns boolean language sql stable security definer set search_path = public as $$
  select case p_metric
    when 'lab_level_lessons' then exists (select 1 from public.lab_levels where lab = p_lab and level = p_level and live)
    when 'lab_lessons' then not exists (select 1 from public.lab_levels where lab = p_lab and not live)
    when 'labs_completed' then not exists (select 1 from public.lab_levels where not live)
    else true end;
$$;

create table if not exists public.badge_awards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  badge_id text not null references public.badge_definitions (id),
  period_key text not null default 'once',  -- 'once', an ISO week for weekly-goal, a year for birthday
  earn_number integer not null,             -- 1st, 2nd, … time this badge was earned
  earned_at timestamptz not null default now(),
  seen_at timestamptz,                      -- null = the unlock animation hasn't played yet
  metadata jsonb not null default '{}'::jsonb,
  unique (user_id, badge_id, period_key)
);
create index if not exists badge_awards_user_idx on public.badge_awards (user_id, earned_at desc);

alter table public.badge_definitions enable row level security;
alter table public.badge_awards enable row level security;
drop policy if exists "Everyone signed in sees badge definitions" on public.badge_definitions;
create policy "Everyone signed in sees badge definitions" on public.badge_definitions
  for select to authenticated using (true);
drop policy if exists "Members see their own badges" on public.badge_awards;
create policy "Members see their own badges" on public.badge_awards
  for select to authenticated using (user_id = auth.uid() or public.is_admin());

-- Adds one award (no-op if this period was already awarded)
create or replace function public.award_badge(p_user uuid, p_badge text, p_period text, p_metadata jsonb default '{}'::jsonb)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  v_next integer;
  v_rows integer;
begin
  perform pg_advisory_xact_lock(hashtext(p_user::text || p_badge));
  if exists (select 1 from public.badge_awards where user_id = p_user and badge_id = p_badge and period_key = p_period) then
    return false;
  end if;
  select coalesce(max(earn_number), 0) + 1 into v_next from public.badge_awards where user_id = p_user and badge_id = p_badge;
  insert into public.badge_awards (user_id, badge_id, period_key, earn_number, metadata)
  values (p_user, p_badge, p_period, v_next, p_metadata)
  on conflict (user_id, badge_id, period_key) do nothing;
  get diagnostics v_rows = row_count;
  return v_rows > 0;
end $$;
revoke all on function public.award_badge(uuid, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.award_badge(uuid, text, text, jsonb) to service_role;

-- Sessions per week (classes + coaching; Lab lessons count at most once per day)
create or replace function public.weekly_sessions(p_user uuid, p_week_start date)
returns integer language sql stable security definer set search_path = public as $$
  select (count(*) filter (where source in ('class', 'coaching'))
        + count(distinct (occurred_at at time zone 'Europe/Berlin')::date) filter (where source = 'lab'))::integer
  from public.activity_events
  where user_id = p_user
    and occurred_at >= (p_week_start::timestamp at time zone 'Europe/Berlin')
    and occurred_at <  ((p_week_start + 7)::timestamp at time zone 'Europe/Berlin');
$$;

-- The badge engine: reads activity_events only, awards whatever is due.
-- p_week = the week to check the weekly goal for (the week the activity happened in).
drop function if exists public.evaluate_badges(uuid);
create or replace function public.evaluate_badges(p_user uuid, p_week date default null)
returns integer language plpgsql security definer set search_path = public as $$
declare
  d record;
  v_awarded integer := 0;
  v_classes integer;
  v_coaching integer;
  v_first_coaching timestamptz;
  v_goal integer;
  v_week date := coalesce(p_week, public.berlin_week_start(now()));
begin
  select count(*) into v_classes from public.activity_events where user_id = p_user and source = 'class';
  select count(*), min(occurred_at) into v_coaching, v_first_coaching
    from public.activity_events where user_id = p_user and source = 'coaching';
  select coalesce(weekly_goal, 2) into v_goal from public.user_profiles where user_id = p_user;
  v_goal := coalesce(v_goal, 2);

  for d in select * from public.badge_definitions where active and public.badge_visible(metric, lab, lab_level) order by sort loop
    if (d.metric = 'classes_attended' and v_classes >= d.threshold)
       or (d.metric = 'coaching_sessions' and v_coaching >= d.threshold)
       or (d.metric = 'coaching_days_since_first' and exists (
             select 1 from public.activity_events
             where user_id = p_user and source = 'coaching'
               and occurred_at >= v_first_coaching + make_interval(days => d.threshold)))
       or (d.metric = 'lab_level_lessons' and (
             select count(distinct metadata ->> 'lesson_id') from public.activity_events
             where user_id = p_user and source = 'lab' and metadata ->> 'lab' = d.metric_param
               and coalesce((metadata ->> 'level')::int, 1) = d.lab_level) >= d.threshold)
       or (d.metric = 'lab_lessons' and (
             select count(distinct coalesce(metadata ->> 'level', '1') || ':' || (metadata ->> 'lesson_id')) from public.activity_events
             where user_id = p_user and source = 'lab' and metadata ->> 'lab' = d.metric_param) >= d.threshold)
       or (d.metric = 'labs_completed' and (
             select count(*) from public.badge_awards a join public.badge_definitions x on x.id = a.badge_id
             where a.user_id = p_user and x.metric = 'lab_lessons') >= d.threshold)
    then
      if public.award_badge(p_user, d.id, 'once') then v_awarded := v_awarded + 1; end if;
    elsif d.metric = 'weekly_goal_met' and public.weekly_sessions(p_user, v_week) >= v_goal then
      if public.award_badge(p_user, d.id, public.berlin_week_key(v_week), jsonb_build_object('goal', v_goal)) then
        v_awarded := v_awarded + 1;
      end if;
    end if;
  end loop;
  return v_awarded;
end $$;
revoke all on function public.evaluate_badges(uuid, date) from public, anon, authenticated;
grant execute on function public.evaluate_badges(uuid, date) to service_role;

create or replace function public.badges_after_activity()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  begin
    perform public.evaluate_badges(new.user_id, public.berlin_week_start(new.occurred_at));
  exception when others then
    raise warning 'badges_after_activity failed for %: %', new.id, sqlerrm;
  end;
  return new;
end $$;

-- Badge email at the earn numbers listed in the definition, if the member wants them
create or replace function public.badge_award_email()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  d public.badge_definitions;
  p public.user_profiles;
begin
  begin
    select * into d from public.badge_definitions where id = new.badge_id;
    select * into p from public.user_profiles where user_id = new.user_id;
    if new.earn_number = any (d.email_on_earns) and coalesce(p.badge_emails, true) then
      insert into public.outbox (kind, user_id, payload, dedupe_key)
      values ('email_badge_earned', new.user_id,
              jsonb_build_object('award_id', new.id, 'badge_id', new.badge_id, 'earn_number', new.earn_number),
              'badge:' || new.id)
      on conflict (dedupe_key) do nothing;
    end if;
  exception when others then
    raise warning 'badge_award_email failed for %: %', new.id, sqlerrm;
  end;
  return new;
end $$;


-- ── 5. Outbox (emails + Stripe jobs for the member-api Worker) ──────────────
create table if not exists public.outbox (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in (
    'email_badge_earned', 'email_cancellation', 'email_renewal_offer', 'email_birthday',
    'email_public_cancellation', 'email_admin_notice', 'stripe_customer_email')),
  user_id uuid references auth.users (id) on delete cascade,
  payload jsonb not null default '{}'::jsonb,
  dedupe_key text not null unique,
  created_at timestamptz not null default now(),
  attempts integer not null default 0,
  last_error text,
  claimed_at timestamptz,                   -- set while a Worker run is sending it
  done_at timestamptz
);
create index if not exists outbox_pending_idx on public.outbox (created_at) where done_at is null;
alter table public.outbox enable row level security;   -- no policies: service key only


-- ── 6. Cancellations, feedback, birthday gifts ──────────────────────────────
create table if not exists public.cancellation_requests (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,           -- shown on the declaration, e.g. K-2027-03-24-7F3A
  created_at timestamptz not null default now(),
  source text not null check (source in ('dashboard', 'portal', 'public_form')),
  kind text not null default 'ordentlich' check (kind in ('ordentlich', 'ausserordentlich')),
  reason_choice text check (reason_choice in ('no_time', 'price', 'not_expected', 'other')),
  reason_text text check (char_length(reason_text) <= 4000),
  name text,
  email text not null,
  contract text not null,
  user_id uuid references auth.users (id) on delete set null,
  membership_id uuid references public.class_memberships (id) on delete set null,
  effective_on date,                        -- last day of access
  status text not null default 'received' check (status in ('received', 'applied', 'manual_review', 'no_match')),
  applied_at timestamptz,
  ip_hash text                              -- hashed, for abuse handling only
);
create table if not exists public.cancellation_feedback (
  id uuid primary key default gen_random_uuid(),
  membership_id uuid not null references public.class_memberships (id) on delete cascade,
  reason_choice text not null check (reason_choice in ('no_time', 'price', 'not_expected', 'other')),
  source text not null check (source in ('sheet', 'email')),
  created_at timestamptz not null default now(),
  unique (membership_id, source)
);
create table if not exists public.birthday_gifts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  year integer not null,
  kind text not null check (kind in ('next_invoice_discount', 'promotion_code')),
  offer text not null check (offer in ('classes_month', 'coaching_session', 'classes_or_coaching')),
  stripe_promotion_code_id text,
  code text,
  stripe_subscription_id text,
  expires_at timestamptz,
  code_coaching text,                       -- second code when the gift offers classes OR coaching
  stripe_promotion_code_id_coaching text,
  emailed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, year)
);
alter table public.cancellation_requests enable row level security;
alter table public.cancellation_feedback enable row level security;
alter table public.birthday_gifts enable row level security;
drop policy if exists "Admin reads cancellation requests" on public.cancellation_requests;
create policy "Admin reads cancellation requests" on public.cancellation_requests for select to authenticated using (public.is_admin());
drop policy if exists "Admin reads cancellation feedback" on public.cancellation_feedback;
create policy "Admin reads cancellation feedback" on public.cancellation_feedback for select to authenticated using (public.is_admin());
drop policy if exists "Members see their own birthday gifts" on public.birthday_gifts;
create policy "Members see their own birthday gifts" on public.birthday_gifts for select to authenticated using (user_id = auth.uid() or public.is_admin());

-- One-click "why are you leaving?" from the cancellation email (no login; token in the link)
create or replace function public.record_cancellation_feedback(p_token uuid, p_reason text)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  v_membership uuid;
begin
  if p_reason not in ('no_time', 'price', 'not_expected', 'other') then return false; end if;
  select id into v_membership from public.class_memberships where feedback_token = p_token;
  if v_membership is null then return false; end if;
  insert into public.cancellation_feedback (membership_id, reason_choice, source)
  values (v_membership, p_reason, 'email')
  on conflict (membership_id, source) do update set reason_choice = excluded.reason_choice, created_at = now();
  return true;
end $$;
grant execute on function public.record_cancellation_feedback(uuid, text) to anon, authenticated;

-- One-click opt-out from an email footer (no login; token in the link)
create or replace function public.email_opt_out(p_token uuid, p_kind text)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if p_kind = 'badge' then
    update public.user_profiles set badge_emails = false, updated_at = now() where email_prefs_token = p_token;
  elsif p_kind = 'birthday' then
    update public.user_profiles set birthday_emails = false, updated_at = now() where email_prefs_token = p_token;
  else
    return false;
  end if;
  return found;
end $$;
grant execute on function public.email_opt_out(uuid, text) to anon, authenticated;


-- ── 7. Member settings + the dashboard API ──────────────────────────────────
drop function if exists public.set_member_settings(integer, boolean, boolean, text);
create or replace function public.set_member_settings(p_weekly_goal integer default null, p_badge_emails boolean default null,
                                                     p_birthday_emails boolean default null, p_lang text default null,
                                                     p_date_of_birth date default null, p_dismiss_dob_prompt boolean default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  if p_date_of_birth is not null and (p_date_of_birth > (now() at time zone 'Europe/Berlin')::date - interval '13 years'
                                      or p_date_of_birth < date '1900-01-01') then
    raise exception 'invalid_date_of_birth';
  end if;
  update public.user_profiles set
    date_of_birth = coalesce(date_of_birth, p_date_of_birth),
    dob_prompt_dismissed_at = case when p_dismiss_dob_prompt then coalesce(dob_prompt_dismissed_at, now()) else dob_prompt_dismissed_at end,
    weekly_goal = coalesce(least(greatest(p_weekly_goal, 1), 4), weekly_goal),
    badge_emails = coalesce(p_badge_emails, badge_emails),
    birthday_emails = coalesce(p_birthday_emails, birthday_emails),
    lang = case when p_lang in ('en', 'de', 'tr') then p_lang else lang end,
    updated_at = now()
  where user_id = auth.uid();
end $$;
revoke all on function public.set_member_settings(integer, boolean, boolean, text, date, boolean) from public, anon;
grant execute on function public.set_member_settings(integer, boolean, boolean, text, date, boolean) to authenticated;

-- Called once per dashboard visit (the birthday email only goes to members who
-- haven't opened the dashboard on their birthday)
create or replace function public.touch_dashboard()
returns void language sql security definer set search_path = public as $$
  update public.user_profiles set last_dashboard_at = now() where user_id = auth.uid();
$$;
revoke all on function public.touch_dashboard() from public, anon;
grant execute on function public.touch_dashboard() to authenticated;

-- Marks unlock animations as played
create or replace function public.mark_badges_seen(p_award_ids uuid[])
returns void language sql security definer set search_path = public as $$
  update public.badge_awards set seen_at = now()
  where user_id = auth.uid() and id = any (p_award_ids) and seen_at is null;
$$;
revoke all on function public.mark_badges_seen(uuid[]) from public, anon;
grant execute on function public.mark_badges_seen(uuid[]) to authenticated;

-- GET-like: everything the dashboard shows, computed here (web and iOS only render it)
create or replace function public.api_me_dashboard()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_profile public.user_profiles;
  v_week date := public.berlin_week_start(now());
  v_goal integer;
  v_result jsonb;
begin
  if v_user is null then raise exception 'not_signed_in'; end if;
  select * into v_profile from public.user_profiles where user_id = v_user;
  v_goal := coalesce(v_profile.weekly_goal, 2);

  with weeks as (
    select (v_week - 7 * g)::date as week_start, g = 0 as current
    from generate_series(11, 0, -1) g
  ), week_stats as (
    select w.week_start, w.current, public.weekly_sessions(v_user, w.week_start) as sessions,
           exists (select 1 from public.badge_awards a where a.user_id = v_user and a.badge_id = 'weekly-goal'
                   and a.period_key = public.berlin_week_key(w.week_start)) as goal_met
    from weeks w
  ), streak as (
    -- completed weeks in a row (newest first) with the goal met; the current week never breaks it
    select count(*)::integer as weeks from (
      select goal_met, row_number() over (order by week_start desc) as rn,
             sum(case when goal_met then 0 else 1 end) over (order by week_start desc) as misses
      from week_stats where not current
    ) s where misses = 0
  ), earned as (
    select d.id, d.category, d.name, d.sort, count(a.*)::integer as times, max(a.earned_at) as last_earned_at
    from public.badge_definitions d join public.badge_awards a on a.badge_id = d.id and a.user_id = v_user
    group by d.id, d.category, d.name, d.sort
  ), counts as (
    select
      (select count(*) from public.activity_events where user_id = v_user and source = 'class')::integer as classes,
      (select count(*) from public.activity_events where user_id = v_user and source = 'coaching')::integer as coaching
  ), next_badge as (
    select d.id, d.name, d.threshold, c.classes as current
    from public.badge_definitions d, counts c
    where d.active and d.metric = 'classes_attended' and d.threshold > c.classes
    order by d.threshold limit 1
  ), membership as (
    select m.* from public.class_memberships m
    where m.user_id = v_user
    order by (m.status in ('active', 'trialing', 'paid', 'past_due')) desc, m.current_period_end desc nulls last
    limit 1
  )
  select jsonb_build_object(
    'generated_at', now(),
    'today', (now() at time zone 'Europe/Berlin')::date,
    'member', jsonb_build_object(
      'first_name', v_profile.first_name, 'lang', coalesce(v_profile.lang, 'en'),
      'is_birthday_today', v_profile.date_of_birth is not null
        and to_char(v_profile.date_of_birth, 'MM-DD') = to_char((now() at time zone 'Europe/Berlin')::date, 'MM-DD'),
      'has_live_classes', public.has_live_classes_access(v_user),
      'needs_birthday', v_profile.date_of_birth is null and v_profile.dob_prompt_dismissed_at is null,
      'settings', jsonb_build_object('weekly_goal', v_goal, 'badge_emails', coalesce(v_profile.badge_emails, true),
                                     'birthday_emails', coalesce(v_profile.birthday_emails, true))),
    'weekly_goal', jsonb_build_object(
      'goal', v_goal,
      'done_this_week', (select sessions from week_stats where current),
      'days_done', (select coalesce(jsonb_agg(distinct (extract(isodow from (occurred_at at time zone 'Europe/Berlin'))::int - 1)), '[]'::jsonb)
                    from public.activity_events where user_id = v_user and occurred_at >= (v_week::timestamp at time zone 'Europe/Berlin')
                      and occurred_at < ((v_week + 7)::timestamp at time zone 'Europe/Berlin') and occurred_at <= now()),
      'today_index', extract(isodow from (now() at time zone 'Europe/Berlin'))::int - 1),
    'activity_12w', (select jsonb_agg(jsonb_build_object('week', public.berlin_week_key(week_start), 'sessions', sessions,
                                                         'goal_met', goal_met, 'current', current) order by week_start) from week_stats),
    'stats', jsonb_build_object(
      'classes_attended', (select classes from counts),
      'coaching_sessions', (select coaching from counts),
      'goal_weeks_met', (select count(*) from public.badge_awards where user_id = v_user and badge_id = 'weekly-goal'),
      'goal_streak_weeks', (select weeks from streak)),
    'badges', jsonb_build_object(
      'earned', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'category', category, 'name', name, 'count', times,
                                                              'last_earned_at', last_earned_at) order by sort), '[]'::jsonb) from earned),
      'visible_total', (select count(*) from public.badge_definitions d where d.active and public.badge_visible(d.metric, d.lab, d.lab_level)
                         and (not d.hidden_until_earned or exists (select 1 from earned e where e.id = d.id))
                         and (d.category <> 'lab' or exists (select 1 from public.activity_events where user_id = v_user and source = 'lab'))),
      'next', (select jsonb_build_object('id', id, 'name', name, 'current', current, 'target', threshold,
                                         'remaining', threshold - current) from next_badge),
      'unseen', (select coalesce(jsonb_agg(jsonb_build_object('award_id', a.id, 'badge_id', a.badge_id, 'earn_number', a.earn_number,
                                                              'name', d.name, 'description', d.description) order by a.earned_at), '[]'::jsonb)
                 from public.badge_awards a join public.badge_definitions d on d.id = a.badge_id
                 where a.user_id = v_user and a.seen_at is null)),
    'next_classes', case when public.has_live_classes_access(v_user) then (
      select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'format', s.format, 'starts_at', s.starts_at,
                                                   'ends_at', s.starts_at + make_interval(mins => s.duration_min),
                                                   'join_opens_at', s.starts_at - interval '10 minutes',
                                                   'join_closes_at', s.starts_at + interval '15 minutes',
                                                   'cancelled', s.cancelled) order by s.starts_at), '[]'::jsonb)
      from (select * from public.class_sessions where starts_at > now() - interval '15 minutes' order by starts_at limit 8) s)
      else '[]'::jsonb end,
    'membership', (select jsonb_build_object(
        'id', m.id, 'product', 'Live Classes', 'plan', m.plan, 'interval', m.billing_interval, 'status', m.status,
        'started_on', (m.created_at at time zone 'Europe/Berlin')::date,
        'cancel_at_period_end', m.cancel_at_period_end,
        'next_renewal', case when not m.cancel_at_period_end and m.billing_interval = 'month'
                             then (m.current_period_end at time zone 'Europe/Berlin')::date end,
        'ends_on', public.membership_last_day(m.current_period_end),
        'can_cancel', m.billing_interval = 'month' and m.status in ('active', 'trialing', 'past_due') and not m.cancel_at_period_end,
        'can_undo', m.cancel_at_period_end and m.billing_interval = 'month' and m.current_period_end > now())
      from membership m),
    'birthday_gift', (select jsonb_build_object('kind', g.kind, 'offer', g.offer, 'code', g.code, 'code_coaching', g.code_coaching,
                                                'expires_at', g.expires_at)
                      from public.birthday_gifts g where g.user_id = v_user
                        and g.year = extract(year from (now() at time zone 'Europe/Berlin'))::int)
  ) into v_result;
  return v_result;
end $$;
revoke all on function public.api_me_dashboard() from public, anon;
grant execute on function public.api_me_dashboard() to authenticated;


-- Badge catalogue for the "All badges" view: only badges whose content is live
create or replace function public.api_badges()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'category', category, 'name', name, 'description', description,
                                               'hidden_until_earned', hidden_until_earned, 'lab', lab, 'lab_level', lab_level) order by sort), '[]'::jsonb)
  from public.badge_definitions
  where active and public.badge_visible(metric, lab, lab_level);
$$;
revoke all on function public.api_badges() from public, anon;
grant execute on function public.api_badges() to authenticated;

-- ── 8. Jobs (called by the member-api Worker cron with the service key) ─────
-- Birthdays today (Berlin) for members who want birthday emails; the Worker
-- creates the gift in Stripe, awards the badge and sends the email.
create or replace function public.due_birthdays(p_day date default (now() at time zone 'Europe/Berlin')::date)
returns table (user_id uuid, email text, first_name text, lang text, birthday_emails boolean)
language sql stable security definer set search_path = public as $$
  select p.user_id, u.email, p.first_name, coalesce(p.lang, 'en'), p.birthday_emails
  from public.user_profiles p join auth.users u on u.id = p.user_id
  where p.date_of_birth is not null
    and (to_char(p.date_of_birth, 'MM-DD') = to_char(p_day, 'MM-DD')
         or (to_char(p.date_of_birth, 'MM-DD') = '02-29' and to_char(p_day, 'MM-DD') = '02-28'
             and not (extract(year from p_day)::int % 4 = 0 and (extract(year from p_day)::int % 100 <> 0 or extract(year from p_day)::int % 400 = 0))))
    and not exists (select 1 from public.birthday_gifts g where g.user_id = p.user_id and g.year = extract(year from p_day)::int);
$$;
revoke all on function public.due_birthdays(date) from public, anon, authenticated;
grant execute on function public.due_birthdays(date) to service_role;

-- Today's birthday gifts whose email hasn't gone out, for members who haven't
-- opened the dashboard today (Berlin) and want birthday emails
create or replace function public.due_birthday_emails(p_day date default (now() at time zone 'Europe/Berlin')::date)
returns table (gift_id uuid, user_id uuid)
language sql stable security definer set search_path = public as $$
  select g.id, g.user_id
  from public.birthday_gifts g join public.user_profiles p on p.user_id = g.user_id
  where g.year = extract(year from p_day)::int and g.emailed_at is null
    and (g.created_at at time zone 'Europe/Berlin')::date = p_day
    and p.birthday_emails
    and (p.last_dashboard_at is null or (p.last_dashboard_at at time zone 'Europe/Berlin')::date < p_day);
$$;
revoke all on function public.due_birthday_emails(date) from public, anon, authenticated;
grant execute on function public.due_birthday_emails(date) to service_role;

-- Stripe webhook: a membership was set to end at period end (from our sheet, the
-- portal or the public form) → remember when/where and queue the cancellation email
create or replace function public.membership_cancellation_scheduled(p_stripe_ref text, p_source text)
returns void language plpgsql security definer set search_path = public as $$
declare
  m public.class_memberships;
begin
  update public.class_memberships set
    cancel_requested_at = coalesce(cancel_requested_at, now()),
    cancel_source = coalesce(cancel_source, p_source)
  where stripe_ref = p_stripe_ref
  returning * into m;
  if m.id is null or m.user_id is null then return; end if;
  insert into public.outbox (kind, user_id, payload, dedupe_key)
  values ('email_cancellation', m.user_id, jsonb_build_object('membership_id', m.id),
          'cancellation:' || m.id || ':' || coalesce(m.current_period_end::text, ''))
  on conflict (dedupe_key) do nothing;
end $$;
revoke all on function public.membership_cancellation_scheduled(text, text) from public, anon, authenticated;
grant execute on function public.membership_cancellation_scheduled(text, text) to service_role;

-- "Accept this time" link in the alternative-time email (no login; token in the link)
alter table public.bookings add column if not exists alternative_token uuid not null default gen_random_uuid();
create unique index if not exists bookings_alternative_token_key on public.bookings (alternative_token);

create or replace function public.accept_alternative_booking(p_token uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  b record;
begin
  select * into b from public.bookings where alternative_token = p_token;
  if b.id is null then return jsonb_build_object('ok', false, 'reason', 'not_found'); end if;
  if b.status = 'confirmed' then
    return jsonb_build_object('ok', true, 'already', true, 'date', b.confirmed_date, 'time', b.confirmed_time);
  end if;
  if b.status <> 'alternative_proposed' or b.alternative_date is null or b.alternative_time is null then
    return jsonb_build_object('ok', false, 'reason', 'not_open');
  end if;
  update public.bookings set status = 'confirmed', confirmed_date = alternative_date, confirmed_time = alternative_time
  where id = b.id;
  insert into public.outbox (kind, user_id, payload, dedupe_key)
  values ('email_admin_notice', null,
          jsonb_build_object('subject', 'Alternative time accepted', 'client', b.user_email,
                             'date', b.alternative_date, 'time', b.alternative_time),
          'alt-accepted:' || b.id::text)
  on conflict (dedupe_key) do nothing;
  return jsonb_build_object('ok', true, 'date', b.alternative_date, 'time', b.alternative_time);
end $$;
grant execute on function public.accept_alternative_booking(uuid) to anon, authenticated;

-- Annual memberships whose last day is 30 days away and no offer was sent yet
create or replace function public.due_renewal_offers(p_day date default (now() at time zone 'Europe/Berlin')::date)
returns table (membership_id uuid, user_id uuid, email text, ends_on date)
language sql stable security definer set search_path = public as $$
  select m.id, m.user_id, m.email, public.membership_last_day(m.current_period_end)
  from public.class_memberships m
  where m.billing_interval = 'year' and m.status = 'paid'
    and m.renewal_offer_sent_at is null
    and public.membership_last_day(m.current_period_end) = p_day + 30;
$$;
revoke all on function public.due_renewal_offers(date) from public, anon, authenticated;
grant execute on function public.due_renewal_offers(date) to service_role;


-- ── 9. Triggers ─────────────────────────────────────────────────────────────
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

drop trigger if exists on_auth_user_email_changed on auth.users;
create trigger on_auth_user_email_changed after update of email on auth.users
  for each row execute function public.handle_user_email_change();

drop trigger if exists activity_on_class_attendance on public.class_attendance;
create trigger activity_on_class_attendance after insert on public.class_attendance
  for each row execute function public.activity_from_class_attendance();

drop trigger if exists activity_on_lesson_progress on public.lesson_progress;
create trigger activity_on_lesson_progress after insert on public.lesson_progress
  for each row execute function public.activity_from_lesson_progress();

drop trigger if exists badges_on_activity on public.activity_events;
create trigger badges_on_activity after insert on public.activity_events
  for each row execute function public.badges_after_activity();

drop trigger if exists email_on_badge_award on public.badge_awards;
create trigger email_on_badge_award after insert on public.badge_awards
  for each row execute function public.badge_award_email();


-- ── 10. Backfill existing activity (badges for it are awarded without emails) ─
-- Existing attendance and lessons become events; their badges are recorded but
-- marked as already seen and emailed, so members aren't flooded on day one.
alter table public.badge_awards disable trigger email_on_badge_award;

insert into public.activity_events (user_id, source, type, occurred_at, ref, metadata)
select a.user_id, 'class', 'class_attended', s.starts_at, a.id::text, jsonb_build_object('format', s.format, 'session_id', s.id)
from public.class_attendance a join public.class_sessions s on s.id = a.session_id
on conflict (source, ref) do nothing;

insert into public.activity_events (user_id, source, type, occurred_at, ref, metadata)
select lp.user_id::text::uuid, 'lab', 'lesson_completed', coalesce(lp.completed_at, now()),
       lp.user_id::text || ':' || lp.course_id || ':' || lp.lesson_id::text,
       jsonb_build_object('course_id', lp.course_id, 'lesson_id', lp.lesson_id, 'lab', split_part(lp.course_id, '-', 1),
                             'level', coalesce(substring(lp.course_id from '-lab-([0-9]+)$')::int, 1))
from public.lesson_progress lp
on conflict (source, ref) do nothing;

select public.record_completed_coaching_sessions();
update public.badge_awards set seen_at = coalesce(seen_at, now());

alter table public.badge_awards enable trigger email_on_badge_award;

-- Profiles for accounts created before this trigger existed, then link their Stripe records
insert into public.user_profiles (user_id, email, first_name, last_name, date_of_birth, updated_at)
select u.id, u.email,
       nullif(split_part(coalesce(u.raw_user_meta_data ->> 'full_name', ''), ' ', 1), ''),
       nullif(substr(coalesce(u.raw_user_meta_data ->> 'full_name', ''), length(split_part(coalesce(u.raw_user_meta_data ->> 'full_name', ''), ' ', 1)) + 2), ''),
       case when (u.raw_user_meta_data ->> 'date_of_birth') ~ '^\d{4}-\d{2}-\d{2}$' then (u.raw_user_meta_data ->> 'date_of_birth')::date end,
       now()
from auth.users u
where not exists (select 1 from public.user_profiles p where p.user_id = u.id);

select public.link_member_records(id) from auth.users;

-- Service-only tables: no direct access with the public key or a member session
revoke all on public.outbox, public.stripe_customers, public.pending_purchases from anon, authenticated;
revoke insert, update, delete on public.activity_events, public.badge_awards, public.badge_definitions,
  public.cancellation_requests, public.cancellation_feedback, public.birthday_gifts from anon, authenticated;

-- Make the new functions visible to the API right away
notify pgrst, 'reload schema';

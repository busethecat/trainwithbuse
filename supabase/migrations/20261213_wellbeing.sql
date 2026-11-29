-- ============================================================
-- Wellbeing: daily check-in, journal, consents, goals and habits, weekly review,
-- breathing, sleep planner, cycle tracking (member only), patterns, Today's note.
-- Runs after 20261206_checkins_chart_copy.sql. Safe to run more than once.
-- Rules and formulas: docs/algorithms.md. Screens: design-preview/wellbeing.html.
-- Every number is computed here; the website (and later the apps) only render it.
-- ============================================================

create or replace function public.berlin_today()
returns date language sql stable as $$ select (now() at time zone 'Europe/Berlin')::date $$;

-- "HH:MM" from minutes after midnight (0–1439)
create or replace function public.hhmm(p_min integer)
returns text language sql immutable as $$
  select to_char(make_time(((p_min % 1440 + 1440) % 1440) / 60, ((p_min % 1440 + 1440) % 1440) % 60, 0), 'HH24:MI');
$$;

-- Minutes after midnight (Berlin) of an instant
create or replace function public.berlin_minutes(p_at timestamptz)
returns integer language sql immutable as $$
  select (extract(hour from p_at at time zone 'Europe/Berlin') * 60 + extract(minute from p_at at time zone 'Europe/Berlin'))::integer;
$$;


-- ── 0. WELLBEING_OPEN switch (server side) ──────────────────────────────────
-- The site's config.js has WELLBEING_OPEN; the member-api Worker copies it here every
-- hour (sync_wellbeing_open). While false, only the admin (hello@trainwithbuse.com) can
-- use the wellbeing functions; members get {"open": false} / "wellbeing_closed".
-- Withdrawing consent, exporting and deleting own data always work (GDPR).
create table if not exists public.app_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.app_settings enable row level security;   -- no policies: functions only
revoke all on public.app_settings from anon, authenticated;
insert into public.app_settings (key, value) values ('wellbeing_open', 'false') on conflict (key) do nothing;

create or replace function public.wellbeing_open()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select (value)::text = 'true' from public.app_settings where key = 'wellbeing_open'), false);
$$;
create or replace function public.wellbeing_allowed()
returns boolean language sql stable security definer set search_path = public as $$
  select public.wellbeing_open() or public.is_admin();
$$;
create or replace function public.require_wellbeing()
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if not public.wellbeing_allowed() then raise exception 'wellbeing_closed'; end if;
end $$;
create or replace function public.sync_wellbeing_open(p_open boolean)
returns boolean language sql security definer set search_path = public as $$
  insert into public.app_settings (key, value, updated_at) values ('wellbeing_open', to_jsonb(p_open), now())
  on conflict (key) do update set value = excluded.value, updated_at = now()
  where app_settings.value is distinct from excluded.value
  returning p_open;
$$;
revoke all on function public.wellbeing_open(), public.require_wellbeing(), public.sync_wellbeing_open(boolean) from public, anon, authenticated;
grant execute on function public.wellbeing_open(), public.sync_wellbeing_open(boolean) to service_role;
revoke all on function public.wellbeing_allowed() from public, anon;
grant execute on function public.wellbeing_allowed() to authenticated;


-- ── 1. Consents (Art. 9 GDPR): append-only, the latest row per purpose counts ─
create table if not exists public.health_consents (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  purpose text not null check (purpose in ('checkin', 'cycle')),
  given boolean not null,                 -- true = given, false = withdrawn
  version smallint not null default 1,
  lang text,
  created_at timestamptz not null default now()
);
create index if not exists health_consents_user_idx on public.health_consents (user_id, purpose, created_at desc);
alter table public.health_consents enable row level security;
drop policy if exists health_consents_own on public.health_consents;
create policy health_consents_own on public.health_consents for select to authenticated using (user_id = auth.uid());
revoke insert, update, delete on public.health_consents from anon, authenticated;

create or replace function public.has_health_consent(p_user uuid, p_purpose text)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select given from public.health_consents where user_id = p_user and purpose = p_purpose
                   order by created_at desc, id desc limit 1), false);
$$;
revoke all on function public.has_health_consent(uuid, text) from public, anon, authenticated;


-- ── 2. Daily check-ins (numbers only; text goes to journal_notes) ────────────
create table if not exists public.daily_checkins (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  sleep_quality smallint not null check (sleep_quality between 1 and 5),
  energy smallint not null check (energy between 1 and 5),
  stress smallint not null check (stress between 1 and 5),
  soreness smallint not null check (soreness between 1 and 5),
  mood smallint not null check (mood between 1 and 5),
  bedtime timestamptz,
  wake_time timestamptz,
  sleep_minutes integer generated always as
    (case when bedtime is not null and wake_time is not null then (extract(epoch from (wake_time - bedtime)) / 60)::integer end) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, day),
  check (bedtime is null or wake_time is null or (wake_time > bedtime and wake_time - bedtime <= interval '16 hours'))
);
alter table public.daily_checkins enable row level security;
drop policy if exists daily_checkins_own on public.daily_checkins;
create policy daily_checkins_own on public.daily_checkins for select to authenticated using (user_id = auth.uid());
revoke insert, update, delete on public.daily_checkins from anon, authenticated;


-- ── 3. Journal notes (private unless shared, one toggle per note) ────────────
create table if not exists public.journal_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  body text not null check (char_length(body) between 1 and 4000),
  shared_with_buse boolean not null default false,
  source text not null default 'free' check (source in ('free', 'imported')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists journal_notes_user_day_idx on public.journal_notes (user_id, day desc);
alter table public.journal_notes enable row level security;
drop policy if exists journal_notes_own on public.journal_notes;
create policy journal_notes_own on public.journal_notes for select to authenticated using (user_id = auth.uid());
revoke insert, update, delete on public.journal_notes from anon, authenticated;


-- ── 4. Goals, habits, wake times, review emails ──────────────────────────────
alter table public.user_profiles add column if not exists focus text[] not null default '{}';
alter table public.user_profiles add column if not exists habits jsonb not null default '[]'::jsonb;   -- [{key, text?}]
alter table public.user_profiles add column if not exists goal_why text;
alter table public.user_profiles add column if not exists goal_hard text[] not null default '{}';
alter table public.user_profiles add column if not exists goal_set_at timestamptz;
alter table public.user_profiles add column if not exists review_emails boolean not null default true;
alter table public.user_profiles add column if not exists review_seen_week text;
alter table public.user_profiles add column if not exists wake_times jsonb not null default '{}'::jsonb; -- {"mon":"06:30",…}
-- "Show once" flags live on the server (every device sees the same state)
alter table public.user_profiles add column if not exists goal_setup_seen_at timestamptz;
alter table public.user_profiles add column if not exists notes_import_done_at timestamptz;
alter table public.user_profiles add column if not exists cycle_import_done_at timestamptz;

create table if not exists public.habit_ticks (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  habit text not null check (habit in ('mobility10', 'custom')),
  created_at timestamptz not null default now(),
  primary key (user_id, day, habit)
);
alter table public.habit_ticks enable row level security;
drop policy if exists habit_ticks_own on public.habit_ticks;
create policy habit_ticks_own on public.habit_ticks for select to authenticated using (user_id = auth.uid());
revoke insert, update, delete on public.habit_ticks from anon, authenticated;


-- ── 5. Breathing counts as activity, never towards the session goal ─────────
alter table public.activity_events drop constraint if exists activity_events_source_check;
alter table public.activity_events add constraint activity_events_source_check
  check (source in ('class', 'lab', 'coaching', 'healthkit', 'strava', 'whoop', 'breathing'));


-- ── 6. Cycle tracking (member only: no admin policy, never in admin/digest) ─
create table if not exists public.cycle_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  hormonal_contraception boolean not null,
  updated_at timestamptz not null default now()
);
create table if not exists public.cycle_periods (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  start_day date not null,
  end_day date,
  source text not null default 'logged' check (source in ('logged', 'imported')),
  created_at timestamptz not null default now(),
  unique (user_id, start_day),
  check (end_day is null or (end_day >= start_day and end_day - start_day <= 14))
);
create table if not exists public.cycle_symptoms (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  symptoms text[] not null default '{}' check (symptoms <@ array['cramps', 'headache', 'bloating', 'low_mood', 'tender_breasts', 'other']::text[]),
  other_text text check (other_text is null or char_length(other_text) <= 200),
  primary key (user_id, day)
);
alter table public.cycle_settings enable row level security;
alter table public.cycle_periods enable row level security;
alter table public.cycle_symptoms enable row level security;
drop policy if exists cycle_settings_own on public.cycle_settings;
create policy cycle_settings_own on public.cycle_settings for select to authenticated using (user_id = auth.uid());
drop policy if exists cycle_periods_own on public.cycle_periods;
create policy cycle_periods_own on public.cycle_periods for select to authenticated using (user_id = auth.uid());
drop policy if exists cycle_symptoms_own on public.cycle_symptoms;
create policy cycle_symptoms_own on public.cycle_symptoms for select to authenticated using (user_id = auth.uid());
revoke insert, update, delete on public.cycle_settings, public.cycle_periods, public.cycle_symptoms from anon, authenticated;


-- ── 7. Outbox: weekly review email ───────────────────────────────────────────
alter table public.outbox drop constraint if exists outbox_kind_check;
alter table public.outbox add constraint outbox_kind_check check (kind in (
  'email_badge_earned', 'email_cancellation', 'email_renewal_offer', 'email_birthday',
  'email_public_cancellation', 'email_admin_notice', 'stripe_customer_email', 'email_checkin_digest',
  'email_weekly_review'));


-- ════════════════════════════════════════════════════════════════════════════
-- Calculations (internal: called by the api_* functions with auth.uid())
-- ════════════════════════════════════════════════════════════════════════════

-- 2.1 Sleep need: default 8 h; from 14 logged nights the mean of nights followed by
-- energy ≥ 4 that day (≥ 5 such nights, last 60 days), clamped to 7–9 h, 5-min steps
create or replace function public.sleep_need(p_user uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  with n as (
    select sleep_minutes, energy from public.daily_checkins
    where user_id = p_user and sleep_minutes is not null and day > public.berlin_today() - 60
  ), good as (select avg(sleep_minutes) as m, count(*) as c from n where energy >= 4)
  select case when (select count(*) from n) >= 14 and good.c >= 5
    then jsonb_build_object('need_min', (round(least(540, greatest(420, good.m)) / 5) * 5)::integer, 'source', 'personal', 'nights', (select count(*) from n))
    else jsonb_build_object('need_min', 480, 'source', 'default', 'nights', (select count(*) from n)) end
  from good;
$$;

-- Sessions that count towards the goal on a Berlin day (class, coaching, Lab)
create or replace function public.had_session_on(p_user uuid, p_day date)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.activity_events where user_id = p_user and source in ('class', 'coaching', 'lab')
                 and (occurred_at at time zone 'Europe/Berlin')::date = p_day);
$$;

-- 2.2–2.6 Tonight's plan
create or replace function public.sleep_plan(p_user uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_today date := public.berlin_today();
  v_need jsonb := public.sleep_need(p_user);
  v_need_min integer := (v_need ->> 'need_min')::integer;
  v_debt integer;
  v_adj integer;
  v_wake integer;
  v_tomorrow date := v_today + 1;
  v_dow text := lower(to_char(v_today + 1, 'Dy'));
  v_full integer; v_good integer; v_min integer;
  v_beds integer[];
  v_median integer; v_spread integer; v_off integer;
  v_doctor boolean;
  v_profile_wake text;
begin
  -- debt: last 7 nights (the night ending on day today−i has weight 1 − 0.1·i)
  select coalesce(round(sum((1 - 0.1 * (v_today - day)) * greatest(0, v_need_min - sleep_minutes)) / 5) * 5, 0)::integer into v_debt
  from public.daily_checkins where user_id = p_user and sleep_minutes is not null and day between v_today - 6 and v_today;
  v_adj := case when public.had_session_on(p_user, v_today) then 15 else 0 end;

  -- tomorrow's wake time: Profile → median of that weekday's last 14 entries → 07:00
  select wake_times ->> v_dow into v_profile_wake from public.user_profiles where user_id = p_user;
  if v_profile_wake ~ '^\d{2}:\d{2}$' then
    v_wake := split_part(v_profile_wake, ':', 1)::integer * 60 + split_part(v_profile_wake, ':', 2)::integer;
  else
    select percentile_disc(0.5) within group (order by public.berlin_minutes(wake_time)) into v_wake
    from (select wake_time from public.daily_checkins where user_id = p_user and wake_time is not null
          and extract(isodow from day) = extract(isodow from v_tomorrow) order by day desc limit 14) w;
    v_wake := coalesce(v_wake, 7 * 60);
  end if;

  v_full := v_need_min + least(v_debt, 60) + v_adj;
  v_good := v_need_min + v_adj;
  v_min := greatest(420, v_need_min - 30);

  -- regularity: last 7 logged bedtimes (before noon = the previous evening)
  select array_agg(m order by m) into v_beds from (
    select case when public.berlin_minutes(bedtime) < 720 then public.berlin_minutes(bedtime) + 1440 else public.berlin_minutes(bedtime) end as m
    from public.daily_checkins where user_id = p_user and bedtime is not null order by day desc limit 7) b;
  if coalesce(array_length(v_beds, 1), 0) >= 3 then
    v_median := v_beds[(array_length(v_beds, 1) + 1) / 2];
    v_spread := v_beds[array_length(v_beds, 1)] - v_beds[1];
    select count(*) into v_off from unnest(v_beds) x where abs(x - v_median) > 30;
  end if;

  -- doctor line: each of the last 3 completed weeks has ≥ 4 nights and more than half with quality ≤ 2
  select count(*) = 3 into v_doctor from (
    select public.berlin_week_start(day::timestamp at time zone 'Europe/Berlin') as wk
    from public.daily_checkins
    where user_id = p_user and day >= public.berlin_week_start(now()) - 21 and day < public.berlin_week_start(now())
    group by 1 having count(*) >= 4 and count(*) filter (where sleep_quality <= 2) * 2 > count(*)) w;

  return jsonb_build_object(
    'need_min', v_need_min, 'need_source', v_need ->> 'source', 'need_nights', (v_need ->> 'nights')::integer,
    'debt_min', v_debt, 'debt_used_min', least(v_debt, 60), 'adjustment_min', v_adj,
    'wake', public.hhmm(v_wake), 'wake_day', v_dow,
    'targets', jsonb_build_object(
      'full', jsonb_build_object('sleep_min', v_full, 'bedtime', public.hhmm((round((v_wake - v_full - 15) / 5.0) * 5)::integer)),
      'good', jsonb_build_object('sleep_min', v_good, 'bedtime', public.hhmm((round((v_wake - v_good - 15) / 5.0) * 5)::integer)),
      'minimum', jsonb_build_object('sleep_min', v_min, 'bedtime', public.hhmm((round((v_wake - v_min - 15) / 5.0) * 5)::integer))),
    'bedtimes', (select coalesce(jsonb_agg(public.hhmm(x)), '[]'::jsonb) from unnest(v_beds) x),
    'bedtime_median', case when v_median is not null then public.hhmm(v_median) end,
    'bedtime_spread_min', v_spread,
    'regularity_nudge', coalesce(v_off, 0) >= 2,
    'doctor_hint', coalesce(v_doctor, false));
end $$;

-- 3. Cycle state (member only)
create or replace function public.cycle_state(p_user uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_today date := public.berlin_today();
  v_hormonal boolean;
  v_starts date[];
  v_lengths integer[];
  v_last date;
  v_last_end date;
  v_mean numeric; v_sd numeric; v_len integer;
  v_day integer;
  v_irregular boolean := false;
  v_next_from date; v_next_to date;
  v_ov date; v_phase text;
  v_period_days integer;
begin
  select hormonal_contraception into v_hormonal from public.cycle_settings where user_id = p_user;
  select array_agg(start_day order by start_day) into v_starts
  from (select start_day from public.cycle_periods where user_id = p_user order by start_day desc limit 7) s;
  if v_starts is null then
    return jsonb_build_object('set_up', v_hormonal is not null, 'hormonal_contraception', v_hormonal, 'has_periods', false);
  end if;
  v_last := v_starts[array_length(v_starts, 1)];
  select end_day into v_last_end from public.cycle_periods where user_id = p_user and start_day = v_last;
  v_day := v_today - v_last + 1;

  -- cycle lengths from consecutive starts (15–90 days count; others are probably a missed log)
  select array_agg(l) into v_lengths from (
    select v_starts[i + 1] - v_starts[i] as l from generate_series(1, array_length(v_starts, 1) - 1) i) x
  where l between 15 and 90;
  if coalesce(array_length(v_lengths, 1), 0) >= 2 then
    select avg(x), case when count(*) >= 3 then stddev_samp(x) else 2 end into v_mean, v_sd from unnest(v_lengths) x;
  else
    v_mean := 28; v_sd := null;
  end if;
  v_len := round(v_mean);
  v_irregular := coalesce(v_sd > 7, false);

  if not coalesce(v_hormonal, false) then
    if v_irregular then
      select v_last + min(x), v_last + max(x) into v_next_from, v_next_to from unnest(v_lengths) x;
    elsif v_sd is null then
      v_next_from := v_last + v_len - 3; v_next_to := v_last + v_len + 3;
    else
      v_next_from := v_last + v_len - greatest(2, round(v_sd)::integer);
      v_next_to := v_last + v_len + greatest(2, round(v_sd)::integer);
    end if;
    if not v_irregular then
      v_period_days := coalesce(v_last_end - v_last + 1, 5);
      v_ov := v_last + v_len - 14;
      v_phase := case when v_day <= v_period_days then 'menstrual'
                      when v_today between v_ov - 2 and v_ov + 2 then 'ovulation'
                      when v_today < v_ov - 2 then 'follicular'
                      when v_day <= v_len + 7 then 'luteal' end;   -- more than a week late: no estimate
    end if;
  end if;

  return jsonb_build_object(
    'set_up', true, 'hormonal_contraception', coalesce(v_hormonal, false), 'has_periods', true,
    'day', v_day, 'last_start', v_last, 'last_end', v_last_end, 'period_ongoing', v_last_end is null and v_day <= 14,
    'cycles_counted', coalesce(array_length(v_lengths, 1), 0), 'mean_length', round(v_mean, 1), 'sd', round(v_sd, 1),
    'default_length', v_sd is null, 'irregular', v_irregular,
    'length', v_len, 'period_days', v_period_days,
    'next_from', v_next_from, 'next_to', v_next_to,
    'ovulation_estimate', v_ov, 'phase_estimate', v_phase);
end $$;

-- 4. Patterns: descriptive comparisons in the member's own data (docs/algorithms.md §4)
create or replace function public.patterns_for(p_user uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_total integer;
  v_need integer := (public.sleep_need(p_user) ->> 'need_min')::integer;
  v_cycle_ok boolean;
  v_result jsonb;
begin
  select count(*) into v_total from public.daily_checkins where user_id = p_user;
  if v_total < 14 then return jsonb_build_object('unlocked', false, 'checkins', v_total, 'needed', 14, 'items', '[]'::jsonb); end if;
  v_cycle_ok := public.has_health_consent(p_user, 'cycle')
                and (select count(*) from public.cycle_periods where user_id = p_user) >= 3;

  with d as (
    select c.*, public.had_session_on(p_user, c.day) as session,
           exists (select 1 from public.activity_events e where e.user_id = p_user and e.source = 'breathing'
                   and (e.occurred_at at time zone 'Europe/Berlin')::date = c.day) as breathed,
           n.energy as next_energy, n.soreness as next_soreness, n.stress as next_stress, n.sleep_quality as next_sleep
    from public.daily_checkins c
    left join public.daily_checkins n on n.user_id = c.user_id and n.day = c.day + 1
    where c.user_id = p_user and c.day > public.berlin_today() - 90
  ), cyc as (   -- completed cycles only: cycle day and an estimated luteal flag
    select d2.day, d2.day - p.start_day + 1 as cd, d2.day >= p.next_start - 11 as luteal
    from (select start_day, lead(start_day) over (order by start_day) as next_start
          from public.cycle_periods where user_id = p_user) p
    join public.daily_checkins d2 on d2.user_id = p_user and d2.day >= p.start_day and d2.day < p.next_start
    where p.next_start is not null and p.next_start - p.start_day between 15 and 90
      and not coalesce((select hormonal_contraception from public.cycle_settings where user_id = p_user), false)
  ), cand as (
    -- key, metric, group A values, group B values
    select 'sleep_need' as key, m.metric, a.v as va, b.v as vb from (values ('energy'), ('mood'), ('stress')) m(metric)
      cross join lateral (select array_agg(case m.metric when 'energy' then energy when 'mood' then mood else stress end) v from d where sleep_minutes >= v_need) a
      cross join lateral (select array_agg(case m.metric when 'energy' then energy when 'mood' then mood else stress end) v from d where sleep_minutes < v_need) b
    union all
    select 'sleep_quality', m.metric, a.v, b.v from (values ('energy'), ('mood')) m(metric)
      cross join lateral (select array_agg(case m.metric when 'energy' then energy else mood end) v from d where sleep_quality >= 4) a
      cross join lateral (select array_agg(case m.metric when 'energy' then energy else mood end) v from d where sleep_quality <= 2) b
    union all
    select 'training_same', m.metric, a.v, b.v from (values ('mood'), ('stress')) m(metric)
      cross join lateral (select array_agg(case m.metric when 'mood' then mood else stress end) v from d where session) a
      cross join lateral (select array_agg(case m.metric when 'mood' then mood else stress end) v from d where not session) b
    union all
    select 'training_next', m.metric, a.v, b.v from (values ('soreness'), ('energy')) m(metric)
      cross join lateral (select array_agg(case m.metric when 'soreness' then next_soreness else next_energy end) v from d where session and next_energy is not null) a
      cross join lateral (select array_agg(case m.metric when 'soreness' then next_soreness else next_energy end) v from d where not session and next_energy is not null) b
    union all
    select 'breathing', 'stress', (select array_agg(next_stress) from d where breathed and next_stress is not null),
                                  (select array_agg(next_stress) from d where not breathed and next_stress is not null)
    union all
    select 'stress_sleep', 'sleep_quality', (select array_agg(next_sleep) from d where stress >= 4 and next_sleep is not null),
                                            (select array_agg(next_sleep) from d where stress <= 2 and next_sleep is not null)
    union all
    select g.key, m.metric, a.v, b.v
    from (values ('cycle_1_2'), ('cycle_3_5'), ('cycle_luteal')) g(key)
      cross join (values ('energy'), ('mood'), ('soreness'), ('sleep_quality')) m(metric)
      cross join lateral (select array_agg(case m.metric when 'energy' then x.energy when 'mood' then x.mood when 'soreness' then x.soreness else x.sleep_quality end) v
                          from d x join cyc on cyc.day = x.day
                          where v_cycle_ok and case g.key when 'cycle_1_2' then cyc.cd <= 2 when 'cycle_3_5' then cyc.cd between 3 and 5 else cyc.luteal end) a
      cross join lateral (select array_agg(case m.metric when 'energy' then energy when 'mood' then mood when 'soreness' then soreness else sleep_quality end) v
                          from d where v_cycle_ok) b
  ), scored as (
    select key, metric,
           (select avg(x) from unnest(va) x) as mean_a, coalesce(array_length(va, 1), 0) as n_a,
           (select avg(x) from unnest(vb) x) as mean_b, coalesce(array_length(vb, 1), 0) as n_b
    from cand
  )
  select coalesce(jsonb_agg(jsonb_build_object('key', key, 'metric', metric, 'diff', round(mean_a - mean_b, 1),
                                               'mean_a', round(mean_a, 1), 'mean_b', round(mean_b, 1), 'n_a', n_a, 'n_b', n_b,
                                               'private', key like 'cycle_%') order by abs(mean_a - mean_b) desc), '[]'::jsonb)
  into v_result
  from (select * from scored where n_a >= 5 and n_b >= 5 and abs(mean_a - mean_b) >= 0.5
        order by abs(mean_a - mean_b) desc limit 4) s;

  return jsonb_build_object('unlocked', true, 'checkins', v_total, 'need_min', v_need, 'items', v_result);
end $$;

-- 6.1 Context line after a check-in (Buse's rules, then the biggest deviation, else warm)
create or replace function public.checkin_context(p_user uuid, p_day date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  c public.daily_checkins;
  v_usual jsonb;
  v_n integer;
  v_best text; v_best_d numeric := 0; v_d numeric; k text;
begin
  select * into c from public.daily_checkins where user_id = p_user and day = p_day;
  if not found then return null; end if;
  select count(*), jsonb_build_object('sleep_quality', avg(sleep_quality), 'energy', avg(energy), 'stress', avg(stress),
                                      'soreness', avg(soreness), 'mood', avg(mood))
    into v_n, v_usual
  from (select * from public.daily_checkins where user_id = p_user and day < p_day order by day desc limit 14) h;
  if v_n >= 5 then
    foreach k in array array['sleep_quality', 'energy', 'stress', 'soreness', 'mood'] loop
      v_d := (to_jsonb(c) ->> k)::numeric - (v_usual ->> k)::numeric;
      if abs(v_d) >= 1 and abs(v_d) > abs(v_best_d) then v_best := k; v_best_d := v_d; end if;
    end loop;
  end if;
  return jsonb_build_object(
    'breathe', c.stress >= 4,
    'rule', case when c.energy <= 2 then 'low_energy'
                 when c.stress >= 4 then 'stress'
                 when c.sleep_quality >= 4 and c.energy >= 4 then 'good_day'
                 when v_best is not null then 'deviation'
                 else 'warm' end,
    'metric', v_best, 'value', case when v_best is not null then (to_jsonb(c) ->> v_best)::integer end,
    'usual', case when v_best is not null then round((v_usual ->> v_best)::numeric, 1) end,
    'show_why', c.energy <= 2);
end $$;

-- Habit progress for an ISO week
create or replace function public.habits_progress(p_user uuid, p_week_start date)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'key', h ->> 'key', 'text', h ->> 'text',
    'done', case h ->> 'key'
      when 'breathe3' then (select count(*) from public.activity_events where user_id = p_user and source = 'breathing'
                            and occurred_at >= (p_week_start::timestamp at time zone 'Europe/Berlin') and occurred_at < ((p_week_start + 7)::timestamp at time zone 'Europe/Berlin'))
      when 'checkin_daily' then (select count(*) from public.daily_checkins where user_id = p_user and day between p_week_start and p_week_start + 6)
      when 'sleep7' then (select count(*) from public.daily_checkins where user_id = p_user and day between p_week_start and p_week_start + 6 and sleep_minutes >= 420)
      else (select count(*) from public.habit_ticks where user_id = p_user and habit = h ->> 'key' and day between p_week_start and p_week_start + 6) end,
    'target', case h ->> 'key' when 'breathe3' then 3 else 7 end,
    'tickable', h ->> 'key' in ('mobility10', 'custom'),
    'ticked_today', exists (select 1 from public.habit_ticks where user_id = p_user and habit = h ->> 'key' and day = public.berlin_today()))), '[]'::jsonb)
  from public.user_profiles p, jsonb_array_elements(p.habits) h
  where p.user_id = p_user;
$$;

-- Weekly review for the ISO week starting p_week_start
create or replace function public.weekly_review(p_user uuid, p_week_start date)
returns jsonb language sql stable security definer set search_path = public as $$
  with cur as (select * from public.daily_checkins where user_id = p_user and day between p_week_start and p_week_start + 6),
       prev as (select * from public.daily_checkins where user_id = p_user and day between p_week_start - 7 and p_week_start - 1),
       goal as (select coalesce(weekly_goal, 2) as g, goal_why from public.user_profiles where user_id = p_user)
  select jsonb_build_object(
    'week', public.berlin_week_key(p_week_start), 'week_start', p_week_start, 'week_end', p_week_start + 6,
    'sessions', public.weekly_sessions(p_user, p_week_start), 'goal', (select g from goal),
    'goal_met', public.weekly_sessions(p_user, p_week_start) >= (select g from goal),
    'checkins', (select count(*) from cur),
    'avg', case when (select count(*) from cur) > 0 then jsonb_build_object('sleep_quality', (select round(avg(sleep_quality), 1) from cur),
            'energy', (select round(avg(energy), 1) from cur), 'stress', (select round(avg(stress), 1) from cur)) end,
    'prev', case when (select count(*) from prev) > 0 then jsonb_build_object('sleep_quality', (select round(avg(sleep_quality), 1) from prev),
            'energy', (select round(avg(energy), 1) from prev), 'stress', (select round(avg(stress), 1) from prev)) end,
    'best_day', (select day from cur order by (energy + mood) desc, day limit 1),
    'journal_entries', (select count(distinct day) from (select day from cur union all
                         select day from public.journal_notes where user_id = p_user and day between p_week_start and p_week_start + 6) x),
    'habits', public.habits_progress(p_user, p_week_start),
    'badges', (select coalesce(jsonb_agg(jsonb_build_object('id', a.badge_id, 'name', d.name) order by a.earned_at), '[]'::jsonb)
               from public.badge_awards a join public.badge_definitions d on d.id = a.badge_id
               where a.user_id = p_user and a.earned_at >= (p_week_start::timestamp at time zone 'Europe/Berlin')
                 and a.earned_at < ((p_week_start + 7)::timestamp at time zone 'Europe/Berlin')),
    'why', (select goal_why from goal));
$$;

-- 5. Today's note: sleep plan → pattern → context → fallback (index into the client's list)
create or replace function public.today_note(p_user uuid, p_plan jsonb, p_patterns jsonb, p_context jsonb)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_doy integer := extract(doy from public.berlin_today())::integer;
  v_hour integer := extract(hour from now() at time zone 'Europe/Berlin')::integer;
  v_last_sleep integer;
  v_items jsonb := coalesce(p_patterns -> 'items', '[]'::jsonb);
begin
  if p_plan is not null and ((p_plan ->> 'debt_min')::integer >= 45 or (p_plan ->> 'regularity_nudge')::boolean) then
    select sleep_minutes into v_last_sleep from public.daily_checkins where user_id = p_user and day = public.berlin_today();
    if v_hour >= 17 or (v_last_sleep is not null and v_last_sleep < 0.85 * (p_plan ->> 'need_min')::integer) then
      return jsonb_build_object('source', 'plan');
    end if;
  end if;
  if jsonb_array_length(v_items) > 0 then
    return jsonb_build_object('source', 'pattern', 'pattern', v_items -> (v_doy % jsonb_array_length(v_items)));
  end if;
  if p_context is not null then return jsonb_build_object('source', 'context'); end if;
  return jsonb_build_object('source', 'fallback', 'index', v_doy % 60);
end $$;

revoke all on function public.sleep_need(uuid), public.had_session_on(uuid, date), public.sleep_plan(uuid), public.cycle_state(uuid),
  public.patterns_for(uuid), public.checkin_context(uuid, date), public.habits_progress(uuid, date), public.weekly_review(uuid, date),
  public.today_note(uuid, jsonb, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.weekly_review(uuid, date) to service_role;


-- ════════════════════════════════════════════════════════════════════════════
-- Member API (authenticated; always auth.uid())
-- ════════════════════════════════════════════════════════════════════════════

-- Everything the wellbeing parts of Today show
create or replace function public.api_me_wellbeing()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_today date := public.berlin_today();
  v_week date := public.berlin_week_start(now());
  p public.user_profiles;
  v_ci boolean; v_cy boolean;
  v_row public.daily_checkins;
  v_last public.daily_checkins;
  v_plan jsonb; v_patterns jsonb; v_context jsonb;
  v_run integer := 0; d date;
  v_review jsonb;
begin
  if v_user is null then raise exception 'not_signed_in'; end if;
  if not public.wellbeing_allowed() then return jsonb_build_object('open', false); end if;
  select * into p from public.user_profiles where user_id = v_user;
  v_ci := public.has_health_consent(v_user, 'checkin');
  v_cy := public.has_health_consent(v_user, 'cycle');
  if v_ci then
    select * into v_row from public.daily_checkins where user_id = v_user and day = v_today;
    select * into v_last from public.daily_checkins where user_id = v_user and bedtime is not null order by day desc limit 1;
    v_plan := public.sleep_plan(v_user);
    v_patterns := public.patterns_for(v_user);
    if v_row.id is not null then v_context := public.checkin_context(v_user, v_today); end if;
    d := case when v_row.id is not null then v_today else v_today - 1 end;
    while exists (select 1 from public.daily_checkins where user_id = v_user and day = d) loop v_run := v_run + 1; d := d - 1; end loop;
  end if;
  if extract(isodow from v_today) = 1 and p.review_seen_week is distinct from public.berlin_week_key(v_week - 7) then
    v_review := public.weekly_review(v_user, v_week - 7);
    if (v_review ->> 'sessions')::integer = 0 and (v_review ->> 'checkins')::integer = 0 then v_review := null; end if;
  end if;

  return jsonb_build_object(
    'open', true,
    'today', v_today,
    'once', jsonb_build_object('goal_setup_seen', p.goal_setup_seen_at is not null, 'notes_import_done', p.notes_import_done_at is not null,
                               'cycle_import_done', p.cycle_import_done_at is not null),
    'consent', jsonb_build_object('checkin', v_ci, 'cycle', v_cy,
      'checkin_since', case when v_ci then (select max(created_at) from public.health_consents where user_id = v_user and purpose = 'checkin' and given) end,
      'cycle_since', case when v_cy then (select max(created_at) from public.health_consents where user_id = v_user and purpose = 'cycle' and given) end),
    'checkin', case when v_ci then jsonb_build_object(
        'today', case when v_row.id is not null then jsonb_build_object('sleep_quality', v_row.sleep_quality, 'energy', v_row.energy,
                   'stress', v_row.stress, 'soreness', v_row.soreness, 'mood', v_row.mood, 'sleep_minutes', v_row.sleep_minutes,
                   'bedtime', public.hhmm(public.berlin_minutes(v_row.bedtime)), 'wake', public.hhmm(public.berlin_minutes(v_row.wake_time))) end,
        'prefill', jsonb_build_object('bedtime', coalesce(public.hhmm(public.berlin_minutes(v_last.bedtime)), '23:00'),
                                      'wake', coalesce(public.hhmm(public.berlin_minutes(v_last.wake_time)), '07:00')),
        'editable_until', ((v_today + 1)::timestamp at time zone 'Europe/Berlin'),
        'context', v_context,
        'logged_14', (select count(*) from public.daily_checkins where user_id = v_user and day > v_today - 14),
        'logged_days', (select coalesce(jsonb_agg(exists (select 1 from public.daily_checkins c where c.user_id = v_user and c.day = g::date) order by g), '[]'::jsonb)
                        from generate_series(v_today - 13, v_today, interval '1 day') g),
        'run', v_run) end,
    'goal', jsonb_build_object('sessions', coalesce(p.weekly_goal, 2), 'focus', p.focus, 'habits', p.habits, 'why', p.goal_why,
                               'hard', p.goal_hard, 'needs_setup', p.goal_set_at is null),
    'habits_week', public.habits_progress(v_user, v_week),
    'week_strip', (select jsonb_agg(jsonb_build_object('day', g::date, 'energy', c.energy, 'mood', c.mood,
                                                       'session', public.had_session_on(v_user, g::date)) order by g)
                   from generate_series(v_today - 6, v_today, interval '1 day') g
                   left join public.daily_checkins c on c.user_id = v_user and c.day = g::date and v_ci),
    'sleep', v_plan,
    'wake_times', p.wake_times,
    'patterns', v_patterns,
    'cycle', case when v_cy then public.cycle_state(v_user) end,
    'today_note', public.today_note(v_user, v_plan, v_patterns, v_context) || case when v_context is not null then jsonb_build_object('context', v_context) else '{}'::jsonb end,
    'weekly_review', v_review,
    'breathing_minutes_week', (select coalesce(sum((metadata ->> 'seconds')::integer), 0) / 60 from public.activity_events
                               where user_id = v_user and source = 'breathing' and occurred_at >= (v_week::timestamp at time zone 'Europe/Berlin')),
    'review_emails', coalesce(p.review_emails, true));
end $$;

-- Consent: give or withdraw (withdrawing can delete the data in the same step)
create or replace function public.set_health_consent(p_purpose text, p_given boolean, p_lang text default null, p_delete boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  if p_purpose not in ('checkin', 'cycle') then raise exception 'invalid_purpose'; end if;
  if p_given then perform public.require_wellbeing(); end if;
  insert into public.health_consents (user_id, purpose, given, lang)
  values (auth.uid(), p_purpose, p_given, case when p_lang in ('en', 'de', 'tr') then p_lang end);
  if not p_given and p_delete then perform public.delete_my_health_data(p_purpose); end if;
  return jsonb_build_object('purpose', p_purpose, 'given', p_given);
end $$;

-- Save today's check-in (editable until midnight Berlin); returns the context
create or replace function public.save_daily_checkin(p_sleep_quality integer, p_energy integer, p_stress integer, p_soreness integer,
                                                     p_mood integer, p_bedtime text default null, p_wake text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_today date := public.berlin_today();
  v_wake timestamptz; v_bed timestamptz;
  v_bm integer; v_wm integer;
begin
  if v_user is null then raise exception 'not_signed_in'; end if;
  perform public.require_wellbeing();
  if not public.has_health_consent(v_user, 'checkin') then raise exception 'no_consent'; end if;
  if p_wake ~ '^\d{2}:\d{2}$' and p_bedtime ~ '^\d{2}:\d{2}$' then
    v_wm := split_part(p_wake, ':', 1)::integer * 60 + split_part(p_wake, ':', 2)::integer;
    v_bm := split_part(p_bedtime, ':', 1)::integer * 60 + split_part(p_bedtime, ':', 2)::integer;
    if v_wm >= 1440 or v_bm >= 1440 then raise exception 'invalid_time'; end if;
    v_wake := (v_today::timestamp + make_interval(mins => v_wm)) at time zone 'Europe/Berlin';
    -- bedtime later in the day than the wake time = the evening before
    v_bed := ((case when v_bm >= v_wm then v_today - 1 else v_today end)::timestamp + make_interval(mins => v_bm)) at time zone 'Europe/Berlin';
  end if;
  insert into public.daily_checkins (user_id, day, sleep_quality, energy, stress, soreness, mood, bedtime, wake_time)
  values (v_user, v_today, p_sleep_quality, p_energy, p_stress, p_soreness, p_mood, v_bed, v_wake)
  on conflict (user_id, day) do update set sleep_quality = excluded.sleep_quality, energy = excluded.energy, stress = excluded.stress,
    soreness = excluded.soreness, mood = excluded.mood, bedtime = excluded.bedtime, wake_time = excluded.wake_time, updated_at = now();
  return public.checkin_context(v_user, v_today);
end $$;

-- Journal
create or replace function public.save_journal_note(p_body text, p_shared boolean default false, p_id uuid default null, p_day date default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  perform public.require_wellbeing();
  if not public.has_health_consent(auth.uid(), 'checkin') then raise exception 'no_consent'; end if;
  if char_length(trim(coalesce(p_body, ''))) = 0 then raise exception 'empty'; end if;
  if p_id is null then
    insert into public.journal_notes (user_id, day, body, shared_with_buse)
    values (auth.uid(), least(coalesce(p_day, public.berlin_today()), public.berlin_today()), trim(p_body), coalesce(p_shared, false))
    returning id into v_id;
  else
    update public.journal_notes set body = trim(p_body), shared_with_buse = coalesce(p_shared, shared_with_buse), updated_at = now()
    where id = p_id and user_id = auth.uid() returning id into v_id;
    if v_id is null then raise exception 'not_found'; end if;
  end if;
  return v_id;
end $$;

create or replace function public.set_note_shared(p_id uuid, p_shared boolean)
returns boolean language sql security definer set search_path = public as $$
  update public.journal_notes set shared_with_buse = p_shared, updated_at = now() where id = p_id and user_id = auth.uid() and public.wellbeing_allowed() returning true;
$$;

create or replace function public.delete_journal_note(p_id uuid)
returns boolean language sql security definer set search_path = public as $$
  delete from public.journal_notes where id = p_id and user_id = auth.uid() and public.wellbeing_allowed() returning true;
$$;

-- One-time import of the old browser notes ([{text, date}]); private; repeats are skipped
create or replace function public.import_journal_notes(p_notes jsonb)
returns integer language plpgsql security definer set search_path = public as $$
declare v_n integer;
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  perform public.require_wellbeing();
  if not public.has_health_consent(auth.uid(), 'checkin') then raise exception 'no_consent'; end if;
  with src as (
    select distinct left(trim(x ->> 'text'), 4000) as body,
           least(coalesce((x ->> 'date')::timestamptz, now()), now()) as at
    from jsonb_array_elements(coalesce(p_notes, '[]'::jsonb)) x
    where char_length(trim(coalesce(x ->> 'text', ''))) > 0
    limit 500
  ), ins as (
    insert into public.journal_notes (user_id, day, body, source, created_at)
    select auth.uid(), (s.at at time zone 'Europe/Berlin')::date, s.body, 'imported', s.at from src s
    where not exists (select 1 from public.journal_notes j where j.user_id = auth.uid() and j.body = s.body and j.created_at = s.at)
    returning 1
  ) select count(*) into v_n from ins;
  update public.user_profiles set notes_import_done_at = coalesce(notes_import_done_at, now()) where user_id = auth.uid();
  return v_n;
end $$;

create or replace function public.api_journal(p_days integer default 60)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_from date := public.berlin_today() - least(greatest(coalesce(p_days, 60), 7), 400);
  v_email text;
begin
  if v_user is null then raise exception 'not_signed_in'; end if;
  perform public.require_wellbeing();
  select email into v_email from auth.users where id = v_user;
  return jsonb_build_object(
    'consent', public.has_health_consent(v_user, 'checkin'),
    'days', (select coalesce(jsonb_agg(jsonb_build_object(
               'day', dd.day,
               'values', (select jsonb_build_object('sleep_quality', c.sleep_quality, 'energy', c.energy, 'stress', c.stress,
                                                     'soreness', c.soreness, 'mood', c.mood, 'sleep_minutes', c.sleep_minutes)
                          from public.daily_checkins c where c.user_id = v_user and c.day = dd.day),
               'notes', (select coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'body', n.body, 'shared', n.shared_with_buse, 'source', n.source)
                                                   order by n.created_at), '[]'::jsonb)
                         from public.journal_notes n where n.user_id = v_user and n.day = dd.day)) order by dd.day desc), '[]'::jsonb)
             from (select day from public.daily_checkins where user_id = v_user and day >= v_from
                   union select day from public.journal_notes where user_id = v_user and day >= v_from) dd),
    'trend', (select coalesce(jsonb_agg(jsonb_build_object('day', g::date, 'sleep_quality', c.sleep_quality, 'energy', c.energy, 'stress', c.stress) order by g), '[]'::jsonb)
              from generate_series(public.berlin_today() - 29, public.berlin_today(), interval '1 day') g
              left join public.daily_checkins c on c.user_id = v_user and c.day = g::date),
    'weekly', (select coalesce(jsonb_agg(jsonb_build_object('week', public.berlin_week_key(public.berlin_week_start(w.created_at)),
                                                            'energy', w.energy, 'soreness', w.soreness, 'mood', w.motivation) order by w.created_at desc), '[]'::jsonb)
               from public.checkins w where lower(w.email) = lower(v_email)));
end $$;

-- Goals and habits
create or replace function public.set_member_goal(p_sessions integer, p_focus text[] default '{}', p_habits jsonb default '[]'::jsonb,
                                                  p_why text default null, p_hard text[] default '{}')
returns void language plpgsql security definer set search_path = public as $$
declare v_habits jsonb;
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  perform public.require_wellbeing();
  if p_sessions not between 1 and 4 then raise exception 'invalid_sessions'; end if;
  if coalesce(array_length(p_focus, 1), 0) > 3
     or not coalesce(p_focus, '{}') <@ array['strength', 'mobility', 'stress_recovery', 'consistency', 'energy', 'body_composition']::text[] then
    raise exception 'invalid_focus';
  end if;
  if not coalesce(p_hard, '{}') <@ array['time', 'energy', 'motivation', 'pain', 'other']::text[] then raise exception 'invalid_hard'; end if;
  select coalesce(jsonb_agg(case when h ->> 'key' = 'custom' then jsonb_build_object('key', 'custom', 'text', left(trim(coalesce(h ->> 'text', '')), 60))
                                 else jsonb_build_object('key', h ->> 'key') end), '[]'::jsonb)
    into v_habits
  from jsonb_array_elements(coalesce(p_habits, '[]'::jsonb)) h
  where h ->> 'key' in ('breathe3', 'checkin_daily', 'sleep7', 'mobility10', 'custom');
  if jsonb_array_length(v_habits) > 2 then raise exception 'too_many_habits'; end if;
  update public.user_profiles set weekly_goal = p_sessions, focus = coalesce(p_focus, '{}'), habits = v_habits,
    goal_why = nullif(left(trim(coalesce(p_why, '')), 120), ''), goal_hard = coalesce(p_hard, '{}'),
    goal_set_at = now(), updated_at = now()
  where user_id = auth.uid();
end $$;

create or replace function public.tick_habit(p_habit text, p_done boolean default true)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  perform public.require_wellbeing();
  if p_habit not in ('mobility10', 'custom') then raise exception 'invalid_habit'; end if;
  if p_done then
    insert into public.habit_ticks (user_id, day, habit) values (auth.uid(), public.berlin_today(), p_habit) on conflict do nothing;
  else
    delete from public.habit_ticks where user_id = auth.uid() and day = public.berlin_today() and habit = p_habit;
  end if;
  return p_done;
end $$;

create or replace function public.set_wake_times(p_times jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  perform public.require_wellbeing();
  if exists (select 1 from jsonb_each_text(coalesce(p_times, '{}'::jsonb)) e
             where e.key not in ('mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun') or e.value !~ '^([01]\d|2[0-3]):[0-5]\d$') then
    raise exception 'invalid_wake_times';
  end if;
  update public.user_profiles set wake_times = coalesce(p_times, '{}'::jsonb), updated_at = now() where user_id = auth.uid();
end $$;

create or replace function public.set_review_emails(p_on boolean)
returns void language sql security definer set search_path = public as $$
  update public.user_profiles set review_emails = p_on, updated_at = now() where user_id = auth.uid() and public.wellbeing_allowed();
$$;

create or replace function public.review_done(p_action text)
returns void language sql security definer set search_path = public as $$
  update public.user_profiles set review_seen_week = public.berlin_week_key(public.berlin_week_start(now()) - 7), updated_at = now()
  where user_id = auth.uid() and p_action in ('keep', 'change') and public.wellbeing_allowed();
$$;

-- "Show once" flags: goal_setup (the setup was offered), notes_import / cycle_import (offer answered)
create or replace function public.mark_once(p_key text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  update public.user_profiles set
    goal_setup_seen_at = case when p_key = 'goal_setup' then coalesce(goal_setup_seen_at, now()) else goal_setup_seen_at end,
    notes_import_done_at = case when p_key = 'notes_import' then coalesce(notes_import_done_at, now()) else notes_import_done_at end,
    cycle_import_done_at = case when p_key = 'cycle_import' then coalesce(cycle_import_done_at, now()) else cycle_import_done_at end
  where user_id = auth.uid();
end $$;

create or replace function public.api_weekly_review(p_week_start date default null)
returns jsonb language sql stable security definer set search_path = public as $$
  select case when public.wellbeing_allowed() then
    public.weekly_review(auth.uid(), coalesce(public.berlin_week_start(p_week_start::timestamp at time zone 'Europe/Berlin'), public.berlin_week_start(now()) - 7)) end;
$$;

-- Breathing (≥ 80 % of the chosen time is checked on the page; the server only bounds it)
create or replace function public.log_breathing(p_technique text, p_seconds integer)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  perform public.require_wellbeing();
  if p_technique not in ('sigh', 'resonance', 'long') or p_seconds not between 30 and 900 then raise exception 'invalid_session'; end if;
  insert into public.activity_events (user_id, source, type, occurred_at, ref, metadata)
  values (auth.uid(), 'breathing', p_technique, now(), gen_random_uuid()::text, jsonb_build_object('technique', p_technique, 'seconds', p_seconds));
end $$;

-- Cycle (needs the cycle consent)
create or replace function public.set_cycle_settings(p_hormonal boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  perform public.require_wellbeing();
  if not public.has_health_consent(auth.uid(), 'cycle') then raise exception 'no_consent'; end if;
  insert into public.cycle_settings (user_id, hormonal_contraception) values (auth.uid(), p_hormonal)
  on conflict (user_id) do update set hormonal_contraception = excluded.hormonal_contraception, updated_at = now();
end $$;

create or replace function public.log_period(p_action text, p_day date default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_day date := least(coalesce(p_day, public.berlin_today()), public.berlin_today());
  v_open public.cycle_periods;
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  perform public.require_wellbeing();
  if not public.has_health_consent(auth.uid(), 'cycle') then raise exception 'no_consent'; end if;
  if p_action = 'start' then
    insert into public.cycle_periods (user_id, start_day) values (auth.uid(), v_day) on conflict (user_id, start_day) do nothing;
  elsif p_action = 'end' then
    select * into v_open from public.cycle_periods where user_id = auth.uid() and start_day <= v_day order by start_day desc limit 1;
    if v_open.id is null then raise exception 'no_open_period'; end if;
    update public.cycle_periods set end_day = v_day where id = v_open.id;
  else
    raise exception 'invalid_action';
  end if;
  return public.cycle_state(auth.uid());
end $$;

create or replace function public.delete_period(p_id uuid)
returns boolean language sql security definer set search_path = public as $$
  delete from public.cycle_periods where id = p_id and user_id = auth.uid() and public.wellbeing_allowed() returning true;
$$;

create or replace function public.log_symptoms(p_symptoms text[], p_other text default null, p_day date default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_day date := least(coalesce(p_day, public.berlin_today()), public.berlin_today());
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  perform public.require_wellbeing();
  if not public.has_health_consent(auth.uid(), 'cycle') then raise exception 'no_consent'; end if;
  if coalesce(array_length(p_symptoms, 1), 0) = 0 and nullif(trim(coalesce(p_other, '')), '') is null then
    delete from public.cycle_symptoms where user_id = auth.uid() and day = v_day;
    return;
  end if;
  insert into public.cycle_symptoms (user_id, day, symptoms, other_text) values (auth.uid(), v_day, coalesce(p_symptoms, '{}'), nullif(left(trim(coalesce(p_other, '')), 200), ''))
  on conflict (user_id, day) do update set symptoms = excluded.symptoms, other_text = excluded.other_text;
end $$;

-- One-time import of the old browser tracker's start date (only while nothing is logged)
create or replace function public.import_cycle_start(p_day date)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  perform public.require_wellbeing();
  if not public.has_health_consent(auth.uid(), 'cycle') then raise exception 'no_consent'; end if;
  if p_day is null or p_day > public.berlin_today() or p_day < public.berlin_today() - 365 then raise exception 'invalid_day'; end if;
  update public.user_profiles set cycle_import_done_at = coalesce(cycle_import_done_at, now()) where user_id = auth.uid();
  if exists (select 1 from public.cycle_periods where user_id = auth.uid()) then return false; end if;
  insert into public.cycle_periods (user_id, start_day, source) values (auth.uid(), p_day, 'imported');
  return true;
end $$;

create or replace function public.api_cycle()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  perform public.require_wellbeing();
  if not public.has_health_consent(auth.uid(), 'cycle') then return jsonb_build_object('consent', false); end if;
  return jsonb_build_object('consent', true, 'state', public.cycle_state(auth.uid()),
    'periods', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'start', start_day, 'end', end_day) order by start_day desc), '[]'::jsonb)
                from (select * from public.cycle_periods where user_id = auth.uid() order by start_day desc limit 12) x),
    'symptoms_today', (select jsonb_build_object('symptoms', symptoms, 'other', other_text) from public.cycle_symptoms
                       where user_id = auth.uid() and day = public.berlin_today()),
    'patterns', (select coalesce(jsonb_agg(x), '[]'::jsonb) from jsonb_array_elements(public.patterns_for(auth.uid()) -> 'items') x
                 where (x ->> 'key') like 'cycle_%'));
end $$;

-- Export and delete (own data only)
create or replace function public.export_my_health_data()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_user uuid := auth.uid(); v_email text;
begin
  if v_user is null then raise exception 'not_signed_in'; end if;
  select email into v_email from auth.users where id = v_user;
  return jsonb_build_object(
    'exported_at', now(),
    'consents', (select coalesce(jsonb_agg(to_jsonb(c) - 'user_id' order by c.created_at), '[]'::jsonb) from public.health_consents c where c.user_id = v_user),
    'daily_checkins', (select coalesce(jsonb_agg(to_jsonb(c) - 'user_id' - 'id' order by c.day), '[]'::jsonb) from public.daily_checkins c where c.user_id = v_user),
    'weekly_checkins', (select coalesce(jsonb_agg(jsonb_build_object('created_at', w.created_at, 'energy', w.energy, 'soreness', w.soreness, 'motivation', w.motivation) order by w.created_at), '[]'::jsonb)
                        from public.checkins w where lower(w.email) = lower(v_email)),
    'journal_notes', (select coalesce(jsonb_agg(to_jsonb(n) - 'user_id' order by n.created_at), '[]'::jsonb) from public.journal_notes n where n.user_id = v_user),
    'breathing', (select coalesce(jsonb_agg(jsonb_build_object('at', occurred_at, 'technique', metadata ->> 'technique', 'seconds', metadata ->> 'seconds') order by occurred_at), '[]'::jsonb)
                  from public.activity_events where user_id = v_user and source = 'breathing'),
    'habit_ticks', (select coalesce(jsonb_agg(jsonb_build_object('day', day, 'habit', habit) order by day), '[]'::jsonb) from public.habit_ticks where user_id = v_user),
    'goal', (select jsonb_build_object('sessions', weekly_goal, 'focus', focus, 'habits', habits, 'why', goal_why, 'hard', goal_hard, 'wake_times', wake_times)
             from public.user_profiles where user_id = v_user),
    'cycle', jsonb_build_object(
      'settings', (select to_jsonb(s) - 'user_id' from public.cycle_settings s where s.user_id = v_user),
      'periods', (select coalesce(jsonb_agg(to_jsonb(p) - 'user_id' order by p.start_day), '[]'::jsonb) from public.cycle_periods p where p.user_id = v_user),
      'symptoms', (select coalesce(jsonb_agg(to_jsonb(s) - 'user_id' order by s.day), '[]'::jsonb) from public.cycle_symptoms s where s.user_id = v_user)));
end $$;

-- scope: 'checkin' (check-ins incl. sleep times, old weekly check-ins, journal, breathing, habit ticks) | 'cycle' | 'all'
create or replace function public.delete_my_health_data(p_scope text)
returns void language plpgsql security definer set search_path = public as $$
declare v_user uuid := auth.uid(); v_email text;
begin
  if v_user is null then raise exception 'not_signed_in'; end if;
  if p_scope not in ('checkin', 'cycle', 'all') then raise exception 'invalid_scope'; end if;
  if p_scope in ('checkin', 'all') then
    select email into v_email from auth.users where id = v_user;
    delete from public.daily_checkins where user_id = v_user;
    delete from public.journal_notes where user_id = v_user;
    delete from public.checkins where lower(email) = lower(v_email);
    delete from public.activity_events where user_id = v_user and source = 'breathing';
    delete from public.habit_ticks where user_id = v_user;
  end if;
  if p_scope in ('cycle', 'all') then
    delete from public.cycle_symptoms where user_id = v_user;
    delete from public.cycle_periods where user_id = v_user;
    delete from public.cycle_settings where user_id = v_user;
  end if;
end $$;

-- Weekly review email opt-out link (email.html?a=optout&k=review)
create or replace function public.email_opt_out(p_token uuid, p_kind text)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if p_kind = 'badge' then
    update public.user_profiles set badge_emails = false, updated_at = now() where email_prefs_token = p_token;
  elsif p_kind = 'birthday' then
    update public.user_profiles set birthday_emails = false, updated_at = now() where email_prefs_token = p_token;
  elsif p_kind = 'review' then
    update public.user_profiles set review_emails = false, updated_at = now() where email_prefs_token = p_token;
  else
    return false;
  end if;
  return found;
end $$;
grant execute on function public.email_opt_out(uuid, text) to anon, authenticated;

do $$
declare f text;
begin
  foreach f in array array[
    'api_me_wellbeing()', 'set_health_consent(text, boolean, text, boolean)',
    'save_daily_checkin(integer, integer, integer, integer, integer, text, text)',
    'save_journal_note(text, boolean, uuid, date)', 'set_note_shared(uuid, boolean)', 'delete_journal_note(uuid)',
    'import_journal_notes(jsonb)', 'api_journal(integer)', 'set_member_goal(integer, text[], jsonb, text, text[])',
    'tick_habit(text, boolean)', 'set_wake_times(jsonb)', 'set_review_emails(boolean)', 'review_done(text)',
    'api_weekly_review(date)', 'log_breathing(text, integer)', 'set_cycle_settings(boolean)', 'log_period(text, date)',
    'delete_period(uuid)', 'log_symptoms(text[], text, date)', 'import_cycle_start(date)', 'api_cycle()',
    'export_my_health_data()', 'delete_my_health_data(text)', 'mark_once(text)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;


-- ════════════════════════════════════════════════════════════════════════════
-- Admin (Buse) and jobs (member-api Worker, service key)
-- ════════════════════════════════════════════════════════════════════════════

-- Check-in overview v2 (daily data). Never cycle data; private notes only as a count.
-- A week counts with ≥ 3 check-ins; it is low when the average energy ≤ 2, stress ≥ 4,
-- soreness ≥ 4 or sleep quality ≤ 2; flagged = two counted low weeks in a row.
create or replace function public.checkin_overview(p_weeks integer default 8)
returns jsonb language sql stable security definer set search_path = public as $$
  with bounds as (
    select public.berlin_week_start(now()) as cur,
           (public.berlin_week_start(now()) - 7 * greatest(1, least(p_weeks, 52)))::date as from_week
  ), wk as (
    select c.user_id, public.berlin_week_start(c.day::timestamp at time zone 'Europe/Berlin') as ws, count(*) as n,
           round(avg(sleep_quality), 1) as sleep_quality, round(avg(energy), 1) as energy, round(avg(stress), 1) as stress,
           round(avg(soreness), 1) as soreness, round(avg(mood), 1) as mood
    from public.daily_checkins c, bounds b where c.day >= b.from_week
    group by 1, 2
  ), marked as (
    select w.*, w.n >= 3 as counted,
           array_remove(array[case when w.energy <= 2 then 'energy' end, case when w.stress >= 4 then 'stress' end,
                               case when w.soreness >= 4 then 'soreness' end, case when w.sleep_quality <= 2 then 'sleep' end], null) as reasons
    from wk w
  ), paired as (
    select m.*, m.counted and cardinality(m.reasons) > 0 as low,
           (m.counted and cardinality(m.reasons) > 0) and (
             (lag(m.counted and cardinality(m.reasons) > 0) over w and lag(m.ws) over w = m.ws - 7) or
             (lead(m.counted and cardinality(m.reasons) > 0) over w and lead(m.ws) over w = m.ws + 7)) as flagged
    from marked m window w as (partition by m.user_id order by m.ws)
  ), shown as (
    select p.*, p.ws >= (b.cur - 7) as recent from paired p, bounds b where p.ws > b.from_week
  ), members as (
    select s.user_id, bool_or(s.flagged) as flagged, bool_or(s.flagged and s.recent) as flagged_now,
           jsonb_agg(jsonb_build_object('week', public.berlin_week_key(s.ws), 'week_start', s.ws, 'n', s.n,
                                        'sleep_quality', s.sleep_quality, 'energy', s.energy, 'stress', s.stress, 'soreness', s.soreness, 'mood', s.mood,
                                        'low', s.low, 'flagged', s.flagged, 'reasons', to_jsonb(s.reasons)) order by s.ws desc) as weeks,
           (select array_agg(distinct r) from shown s2, unnest(s2.reasons) r where s2.user_id = s.user_id and s2.flagged and s2.recent) as reasons_now
    from shown s group by s.user_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'user_id', m.user_id, 'email', u.email,
           'name', nullif(trim(concat_ws(' ', p.first_name, p.last_name)), ''),
           'flagged', m.flagged, 'flagged_now', m.flagged_now, 'reasons_now', to_jsonb(coalesce(m.reasons_now, '{}')),
           'last_at', (select max(day) from public.daily_checkins where user_id = m.user_id),
           'weeks', m.weeks,
           'last7', (select coalesce(jsonb_agg(jsonb_build_object('day', g::date, 'sleep_quality', c.sleep_quality, 'energy', c.energy, 'stress', c.stress,
                                                                  'soreness', c.soreness, 'mood', c.mood) order by g), '[]'::jsonb)
                     from generate_series(public.berlin_today() - 6, public.berlin_today(), interval '1 day') g
                     left join public.daily_checkins c on c.user_id = m.user_id and c.day = g::date),
           'shared_notes', (select coalesce(jsonb_agg(jsonb_build_object('day', n.day, 'body', n.body) order by n.day desc, n.created_at desc), '[]'::jsonb)
                            from public.journal_notes n, bounds b where n.user_id = m.user_id and n.shared_with_buse and n.day >= b.from_week),
           'private_notes', (select count(*) from public.journal_notes n, bounds b where n.user_id = m.user_id and not n.shared_with_buse and n.day >= b.from_week))
         order by m.flagged_now desc, m.flagged desc, (select max(day) from public.daily_checkins where user_id = m.user_id) desc nulls last), '[]'::jsonb)
  from members m
  join auth.users u on u.id = m.user_id
  left join public.user_profiles p on p.user_id = m.user_id;
$$;
revoke all on function public.checkin_overview(integer) from public, anon, authenticated;
grant execute on function public.checkin_overview(integer) to service_role;

-- admin_checkins() (20261206) keeps calling checkin_overview(8) and stays admin-only.
-- The old weekly check-ins, for the admin "old weekly" list (no notes there)
create or replace function public.admin_legacy_checkins()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not_allowed'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('email', lower(email), 'created_at', created_at, 'energy', energy,
                                                       'soreness', soreness, 'motivation', motivation) order by created_at desc), '[]'::jsonb)
          from public.checkins where created_at > now() - interval '8 weeks');
end $$;
revoke all on function public.admin_legacy_checkins() from public, anon;
grant execute on function public.admin_legacy_checkins() to authenticated;

-- Monday review emails: members who want them and were active in the last 4 weeks
create or replace function public.due_weekly_reviews()
returns table (user_id uuid, email text, first_name text, lang text, email_prefs_token uuid, review jsonb)
language sql stable security definer set search_path = public as $$
  select p.user_id, u.email, p.first_name, coalesce(p.lang, 'en'), p.email_prefs_token,
         public.weekly_review(p.user_id, public.berlin_week_start(now()) - 7)
  from public.user_profiles p join auth.users u on u.id = p.user_id
  where coalesce(p.review_emails, true)
    and (public.wellbeing_open() or lower(u.email) = 'hello@trainwithbuse.com')
    and (exists (select 1 from public.activity_events e where e.user_id = p.user_id and e.source in ('class', 'coaching', 'lab', 'breathing')
                 and e.occurred_at > now() - interval '28 days')
         or exists (select 1 from public.daily_checkins c where c.user_id = p.user_id and c.day > public.berlin_today() - 28));
$$;
revoke all on function public.due_weekly_reviews() from public, anon, authenticated;
grant execute on function public.due_weekly_reviews() to service_role;

-- Retention (daily, member-api 03:00 Berlin). For every member whose LAST wellbeing entry
-- (check-in, journal note, cycle period start/end, cycle symptoms, breathing session or
-- habit tick) is more than 24 months old, delete all of their:
--   daily_checkins (incl. sleep times) · journal_notes · cycle_symptoms · cycle_periods ·
--   cycle_settings · habit_ticks · activity_events with source 'breathing'
-- Independently of that:
--   checkins (old weekly check-ins): rows older than 24 months
--   outbox: sent check-in digests and weekly review emails older than 30 days
-- Kept: health_consents (proof of consent; deleted with the account), class / coaching /
-- Lab activity and badges (not health data), goal settings on the profile.
-- Account deletion removes everything above through ON DELETE CASCADE, and the old
-- weekly check-ins (matched by email) through the trigger below.
create or replace function public.purge_old_health_data()
returns integer language plpgsql security definer set search_path = public as $$
declare v_users uuid[]; v_cut date := public.berlin_today() - interval '24 months';
begin
  select array_agg(user_id) into v_users from (
    select user_id, max(d) as last from (
      select user_id, day as d from public.daily_checkins
      union all select user_id, day from public.journal_notes
      union all select user_id, start_day from public.cycle_periods
      union all select user_id, coalesce(end_day, start_day) from public.cycle_periods
      union all select user_id, day from public.cycle_symptoms
      union all select user_id, day from public.habit_ticks
      union all select user_id, (occurred_at at time zone 'Europe/Berlin')::date from public.activity_events where source = 'breathing') x
    group by user_id) l
  where l.last < v_cut;
  if v_users is not null then
    delete from public.daily_checkins where user_id = any (v_users);
    delete from public.journal_notes where user_id = any (v_users);
    delete from public.cycle_symptoms where user_id = any (v_users);
    delete from public.cycle_periods where user_id = any (v_users);
    delete from public.cycle_settings where user_id = any (v_users);
    delete from public.habit_ticks where user_id = any (v_users);
    delete from public.activity_events where user_id = any (v_users) and source = 'breathing';
  end if;
  delete from public.checkins where created_at < now() - interval '24 months';
  delete from public.outbox where kind in ('email_checkin_digest', 'email_weekly_review') and done_at < now() - interval '30 days';
  return coalesce(array_length(v_users, 1), 0);
end $$;
revoke all on function public.purge_old_health_data() from public, anon, authenticated;
grant execute on function public.purge_old_health_data() to service_role;

-- Account deletion: the old weekly check-ins are matched by email (no foreign key)
create or replace function public.delete_legacy_checkins_on_account_delete()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  begin
    delete from public.checkins where lower(email) = lower(old.email);
  exception when others then
    raise warning 'legacy check-in cleanup failed for %: %', old.id, sqlerrm;
  end;
  return old;
end $$;
drop trigger if exists delete_legacy_checkins on auth.users;
create trigger delete_legacy_checkins before delete on auth.users
  for each row execute function public.delete_legacy_checkins_on_account_delete();

notify pgrst, 'reload schema';

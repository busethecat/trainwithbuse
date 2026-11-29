-- ============================================================
-- Fixes from live testing (runs after 20261130_member_dashboard_v2.sql)
--   1. Weekly check-ins: protected table, an admin view for Buse (last 8 weeks,
--      flags) and the data for the Monday digest email (new outbox kind)
--   2. Activity chart: starts at the member's first membership / activity week,
--      never before the classes start (4 January 2027)
--   3. Copy: "First Week" coaching badge description
-- Safe to run more than once.
-- ============================================================

-- ── 1. Weekly check-ins ─────────────────────────────────────────────────────
-- The table already exists on the live project (the dashboard writes to it);
-- created here only on a fresh database, with the columns the site uses.
create table if not exists public.checkins (
  id bigint generated always as identity primary key,
  email text not null,
  energy smallint check (energy between 1 and 5),
  soreness smallint check (soreness between 1 and 5),
  motivation smallint check (motivation between 1 and 5),
  created_at timestamptz not null default now()
);
create index if not exists checkins_email_created_idx on public.checkins (lower(email), created_at desc);

-- Check-ins may be health data (GDPR Art. 9): a member reads and writes only
-- their own rows; Buse reads them through admin_checkins() below.
alter table public.checkins enable row level security;
drop policy if exists checkins_own_select on public.checkins;
create policy checkins_own_select on public.checkins for select to authenticated
  using (lower(email) = lower(coalesce(auth.jwt() ->> 'email', '')));
drop policy if exists checkins_own_insert on public.checkins;
create policy checkins_own_insert on public.checkins for insert to authenticated
  with check (lower(email) = lower(coalesce(auth.jwt() ->> 'email', '')));
revoke all on public.checkins from anon;

-- One row per member and Berlin week (the latest check-in of that week).
-- low     = energy ≤ 2 or soreness ≥ 4
-- flagged = low in this week and in the week right before or after it
-- recent  = the week is this week or last week (what the Monday digest is about)
create or replace function public.checkin_overview(p_weeks integer default 8)
returns jsonb language sql stable security definer set search_path = public as $$
  with bounds as (
    select public.berlin_week_start(now()) as cur,
           -- one extra week, so the oldest shown week can still pair with the one before it
           (public.berlin_week_start(now()) - 7 * greatest(1, least(p_weeks, 52)))::date as from_week
  ), latest as (
    select distinct on (lower(c.email), public.berlin_week_start(c.created_at))
           lower(c.email) as em, public.berlin_week_start(c.created_at) as ws,
           c.energy, c.soreness, c.motivation, c.created_at
    from public.checkins c, bounds b
    where c.created_at >= (b.from_week::timestamp at time zone 'Europe/Berlin')
    order by lower(c.email), public.berlin_week_start(c.created_at), c.created_at desc
  ), marked as (
    select l.*, (coalesce(l.energy, 5) <= 2 or coalesce(l.soreness, 1) >= 4) as low from latest l
  ), paired as (
    select m.*,
           m.low and (
             (lag(m.low) over w and lag(m.ws) over w = m.ws - 7) or
             (lead(m.low) over w and lead(m.ws) over w = m.ws + 7)) as flagged
    from marked m
    window w as (partition by m.em order by m.ws)
  ), shown as (
    select p.*, p.ws >= (b.cur - 7) as recent
    from paired p, bounds b
    where p.ws > b.from_week
  ), members as (
    select s.em,
           bool_or(s.flagged) as flagged,
           bool_or(s.flagged and s.recent) as flagged_now,
           max(s.created_at) as last_at,
           jsonb_agg(jsonb_build_object(
             'week', public.berlin_week_key(s.ws), 'week_start', s.ws,
             'energy', s.energy, 'soreness', s.soreness, 'motivation', s.motivation,
             'checked_in_at', s.created_at, 'low', s.low, 'flagged', s.flagged) order by s.ws desc) as weeks
    from shown s group by s.em
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'email', m.em,
           'name', nullif(trim(concat_ws(' ', p.first_name, p.last_name)), ''),
           'flagged', m.flagged, 'flagged_now', m.flagged_now,
           'last_at', m.last_at, 'weeks', m.weeks)
         order by m.flagged_now desc, m.flagged desc, m.last_at desc), '[]'::jsonb)
  from members m
  left join lateral (
    select first_name, last_name from public.user_profiles up where lower(up.email) = m.em limit 1
  ) p on true;
$$;
revoke all on function public.checkin_overview(integer) from public, anon, authenticated;
grant execute on function public.checkin_overview(integer) to service_role;

-- Monday digest email to Buse goes through the outbox like every other email
alter table public.outbox drop constraint if exists outbox_kind_check;
alter table public.outbox add constraint outbox_kind_check check (kind in (
  'email_badge_earned', 'email_cancellation', 'email_renewal_offer', 'email_birthday',
  'email_public_cancellation', 'email_admin_notice', 'stripe_customer_email', 'email_checkin_digest'));

-- Admin page (hello@trainwithbuse.com only)
create or replace function public.admin_checkins()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not_allowed'; end if;
  return public.checkin_overview(8);
end $$;
revoke all on function public.admin_checkins() from public, anon;
grant execute on function public.admin_checkins() to authenticated;


-- ── 2. Activity chart start ─────────────────────────────────────────────────
-- First week shown = the week of the member's first membership day or first
-- recorded activity, never before the week the classes start (4 Jan 2027).
-- Until then the list is empty and the dashboard says when it begins.
create or replace function public.activity_chart_start(p_user uuid)
returns date language sql stable security definer set search_path = public as $$
  select greatest(
    date '2027-01-04',
    public.berlin_week_start(coalesce(least(
      (select min(coalesce(m.current_period_start, m.created_at)) from public.class_memberships m where m.user_id = p_user),
      (select min(e.occurred_at) from public.activity_events e where e.user_id = p_user)
    ), now())));
$$;
revoke all on function public.activity_chart_start(uuid) from public, anon, authenticated;

create or replace function public.api_me_dashboard()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_profile public.user_profiles;
  v_week date := public.berlin_week_start(now());
  v_start date;
  v_goal integer;
  v_result jsonb;
begin
  if v_user is null then raise exception 'not_signed_in'; end if;
  select * into v_profile from public.user_profiles where user_id = v_user;
  v_goal := coalesce(v_profile.weekly_goal, 2);
  -- at most the last 12 weeks, and nothing before the member's start
  v_start := greatest(public.activity_chart_start(v_user), v_week - 77);

  with weeks as (
    select g::date as week_start, g::date = v_week as current
    from generate_series(v_start::timestamp, v_week::timestamp, interval '7 days') g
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
      'done_this_week', public.weekly_sessions(v_user, v_week),
      'days_done', (select coalesce(jsonb_agg(distinct (extract(isodow from (occurred_at at time zone 'Europe/Berlin'))::int - 1)), '[]'::jsonb)
                    from public.activity_events where user_id = v_user and occurred_at >= (v_week::timestamp at time zone 'Europe/Berlin')
                      and occurred_at < ((v_week + 7)::timestamp at time zone 'Europe/Berlin') and occurred_at <= now()),
      'today_index', extract(isodow from (now() at time zone 'Europe/Berlin'))::int - 1),
    'activity_start', public.activity_chart_start(v_user),
    'activity_12w', (select coalesce(jsonb_agg(jsonb_build_object('week', public.berlin_week_key(week_start), 'week_start', week_start,
                                                                  'sessions', sessions, 'goal_met', goal_met, 'current', current)
                                               order by week_start), '[]'::jsonb) from week_stats),
    'stats', jsonb_build_object(
      'classes_attended', (select classes from counts),
      'coaching_sessions', (select coaching from counts),
      'goal_weeks_met', (select count(*) from public.badge_awards where user_id = v_user and badge_id = 'weekly-goal'),
      'goal_streak_weeks', coalesce((select weeks from streak), 0)),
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


-- ── 3. Copy ─────────────────────────────────────────────────────────────────
update public.badge_definitions
set description = '{"en":"Back for another session a week after your first.","de":"Eine Woche nach deiner ersten Session für eine weitere zurückgekommen.","tr":"İlk seansından bir hafta sonra bir seans için daha geri geldin."}'::jsonb
where id = 'coaching-first-week';

notify pgrst, 'reload schema';

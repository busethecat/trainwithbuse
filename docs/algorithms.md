# Wellbeing algorithms

Status: **design, not built yet.** Every rule below runs on the server (Supabase SQL functions), so the website, a future iOS/watchOS app and the emails all show the same result. The preview in `design-preview/wellbeing.html` runs the same steps on mock data.

All dates and times are Berlin time. A "day" is a Berlin calendar day. Check-in values use one fixed 1–5 scale. Sleep quality, energy and mood: higher is better. Stress and soreness: higher is heavier.

None of this is medical advice. Copy describes the member's own data and uses neutral wording ("tends to", "on days when"); it never states a cause, a diagnosis or a treatment.

---

## 1. Daily check-in

- One row per member per day (`daily_checkins`, unique `user_id, day`). It can be edited until 23:59 the same day; the server refuses edits after midnight.
- Fields: `sleep_quality`, `energy`, `stress`, `soreness`, `mood` (1–5), and `bedtime` and `wake_time`. `sleep_minutes = wake_time − bedtime`.
- The bedtime and wake fields are filled in from the member's previous entry.
- Requires the check-in consent (`health_consents`, purpose `checkin`, not withdrawn).

## 2. Sleep planner

### 2.1 Sleep need
- Default: **8 h**.
- From **14 logged nights** onwards: the personal need is the mean `sleep_minutes` of the nights that were **followed by next-day energy ≥ 4**.
  - Use the last 60 days.
  - At least 5 such nights are needed; with fewer, keep 8 h.
  - The result is clamped to **7–9 h** and rounded to 5 min.
- The response states the source: `default` or `personal` (with the number of nights).

### 2.2 Sleep debt
Over the last 7 nights, newest first (i = 1 is last night):

```
debt = Σ wᵢ · max(0, need − sleptᵢ)      w = 1.0, 0.9, 0.8, 0.7, 0.6, 0.5, 0.4
```

Nights without an entry count as 0 shortfall: we don't guess. The result is rounded to 5 min.

### 2.3 Training adjustment (rule of thumb)
**+15 min** on a day with at least one session that counts towards the weekly goal (live class, coaching session or Lab lesson; not breathing). It is shown in the UI as a "rule of thumb", not as science.

### 2.4 Tonight's targets
`wake` = tomorrow's usual wake time for that weekday (Profile; if it isn't set, the median wake time of the last 14 entries for that weekday, else 07:00). `latency` = 15 min to fall asleep.

```
full    = need + min(debt, 60 min) + adjustment       → bedtime = wake − full − latency
good    = 85 % of need                                → bedtime = wake − good − latency
get by  = 70 % of need                                → bedtime = wake − get_by − latency
```

All bedtimes are rounded to 5 min.

Worked example (as in the preview):
- Inputs: need 7 h 15, debt 1 h 21, a session today, wake 06:30.
- Full recovery: 7 h 15 + 1 h 00 + 15 min = 8 h 30, so the bedtime is **21:45**.
- Good: 6 h 10 of sleep, bedtime **00:05**.
- Get by: 5 h 05 of sleep, bedtime **01:10**.

*Open question, see the preview's decision list:* applying the 85 / 70 % to the full-recovery total instead of the bare need would give earlier targets.

### 2.5 Bedtime regularity
- Take the bedtimes of the last 7 logged nights. Times before noon count as the previous evening (00:30 → 24:30).
- Calculate the median and the spread (`max − min`).
- Each night more than **30 min** from the median is marked.
- The nudge is shown when at least 2 nights are marked: "Aim for ±30 min around {median}."

### 2.6 Copy rules
- Specific and calm, never preachy. Template: "To wake at {wake} and cover {part of} your {debt} sleep debt, aim to be in bed by {bed}." Use "part of" when debt > 60 min. Without debt: "To wake at {wake} rested, aim to be in bed by {bed}."
- **Doctor line:** in each of the last 3 calendar weeks, at least 4 logged nights and more than half of them with sleep quality ≤ 2. Show one gentle line: "Your sleep has been mostly rough for three weeks. If it stays like this, it can help to talk to a doctor." It is shown at most once a week and never in an email.

## 3. Cycle tracking (opt-in, member only)

### 3.1 Access
- Requires a separate consent (`health_consents`, purpose `cycle`).
- Tables: `cycle_settings`, `cycle_periods`, `cycle_symptoms`.
- Row-level security: only the member can read or write them. There is no admin policy.
- The service role touches these rows only for the member's own export and delete.
- Cycle data never appears in `admin_checkins()`, the Monday digest, shared notes or any email.

### 3.2 Hormonal contraception
If `hormonal_contraception = true`:
- no phase estimates and no next-period prediction;
- only logging (bleeding days, symptoms), "day N since your last bleed", and symptom and check-in patterns (3.5).

### 3.3 Cycle length and next period
- A cycle is the number of days from one logged period start to the next.
  - Use the last ≤ 6 cycles.
  - Ignore cycles shorter than 15 or longer than 90 days: probably a missed log.
- `mean` = average length. Until 2 cycles exist, use 28 days, labelled "default".
- `sd` = standard deviation of the lengths (needs ≥ 3 cycles; otherwise 2 days).
- Next start = last start + round(mean).
- Shown as a range: ± max(2, round(sd)) days. With fewer than 2 cycles, use ± 3 days.
- **Irregular** when `sd > 7` days. Then there is no phase estimate. The range runs from last start + shortest cycle to last start + longest cycle.

### 3.4 Phases (always labelled "estimated")
- **Menstrual:** the logged bleeding days. If no end is logged, assume the start + 4 days.
- **Estimated ovulation:** next estimated start − 14 days. Shown as a window of ± 2 days.
- **Follicular:** after the menstrual days, until the ovulation window.
- **Luteal:** after the ovulation window, until the next start.

These positions are estimates; real ovulation timing varies between and within people. There are **no generic training rules per phase**. The old dashboard tracker had them ("Peak power… take on your hardest workouts"); they are removed.

Evidence note: McNulty et al. (2020), *Sports Medicine*, a systematic review and meta-analysis of the menstrual cycle phase and exercise performance in naturally menstruating women. It found at most trivial, inconsistent group-level effects. The authors recommend an individual approach rather than general phase-based guidance. That is why we only show each member's own patterns (3.5).

### 3.5 Personal cycle patterns
- Needs **≥ 2 complete cycles**. Uses the same engine and thresholds as section 4.
- Groups: cycle days 1–2, cycle days 3–5, estimated luteal phase. Each group is compared with the member's own average over all days.
- Metrics: energy, mood, soreness, sleep quality.
- Example: "On cycle days 1–2, your energy tends to be 0.8 below your average." It always shows how many days and cycles it is based on.
- Disclaimer on every cycle screen: **"Not a contraception or fertility tool."**

## 4. Patterns engine

- **Unlock:** at least 14 check-ins in total.
- **Window:** the last 90 days. Recalculated once a day; also on read if older than 24 h.
- **Comparisons (group A vs group B → metric):**

  | Comparison | Groups | Metric(s) |
  |---|---|---|
  | Sleep, next day | nights ≥ personal need vs shorter | next day's energy, mood, stress |
  | Sleep quality | quality 4–5 vs 1–2 | the same day's energy, mood |
  | Training day | days with a counted session vs without | same-day mood, stress; next-day soreness, energy |
  | Breathing | days with a completed breathing session vs without | stress at the next check-in |
  | Stress | stress 4–5 vs 1–2 | sleep quality that night |
  | Cycle day (opt-in) | see 3.5 | see 3.5 |

- **Show a pattern only if** each group has ≥ 5 days and |mean A − mean B| ≥ 0.5.
- At most 4 patterns, largest difference first.
- **Wording:** "On days when …, your {metric} tends to be {x} {higher/lower}." It always carries "Based on {nA} vs {nB} days". Never "because", "causes", "improves", "helps" or any medical term.
- No statistical significance is claimed. These are descriptive comparisons of the member's own data.

## 5. Today's note (one line a day)

The server picks the first rule that applies. The line stays the same for the day unless it no longer applies.

1. **Sleep plan:** debt ≥ 45 min, or the regularity nudge applies. Shown from 17:00, or in the morning after a night shorter than 85 % of need.
2. **Pattern:** a pattern the member hasn't been shown in the last 7 days.
3. **Context:** after today's check-in (see 6.1).
4. **Fallback:** a short warm line in Buse's voice from a fixed list (EN/DE/TR), rotating by day of year.

It replaces the old generic "Daily motto" list.

## 6. After the check-in

### 6.1 Context line
- Compare today's five values with the member's own 14-day average, excluding today.
- Take the one with the largest absolute difference, if it is ≥ 1. Example: "Sleep 2 today — lower than your usual 3.6."
  - If it is low sleep, add: "Tonight's plan is on Today."
- If no value differs by ≥ 1: "Close to your usual on all five today."
- Needs at least 5 earlier check-ins; otherwise nothing is shown.

### 6.2 Logged days (gentle streak)
- Show 14 small squares for the last 14 days and "{n} of the last 14 days logged".
- Add "· {k} days in a row" only when k ≥ 3.
- Never show a "streak lost" message, and never send a reminder email for it.

## 7. Admin flags and the Monday digest (daily data)

- For each member and ISO week, take the averages of energy, stress and soreness. Only weeks with **≥ 3 check-ins** count.
- A week is **low** when: average energy ≤ 2, or stress ≥ 4, or soreness ≥ 4.
- A member is **flagged** when two consecutive counted weeks are low.
- The digest (Mondays 08:00) lists members whose flagged pair includes last week. It shows averages and the reason only, never note text and never cycle data.

## 8. Readiness (prepared, not built)

- The view `readiness_inputs(user_id, day, sleep_minutes, sleep_quality, energy, stress, soreness, need, debt)` plus each member's 28-day mean and standard deviation per value.
- A later score will compare today against the member's own normal (z-scores) rather than fixed cut-offs.
- Cycle day will **not** be an input unless the member opts in separately to that use.
- There is nothing on screen and no intensity suggestion until this is designed and reviewed.

## 9. Breathing

Timings are in the preview's spec card:
- cyclic sighing: 2.5 s in, 1 s second inhale, 6 s out;
- resonance: 5.5 s in, 5.5 s out;
- long exhale: 4 s in, 6 s out.

A session is logged (`activity_events`, source `breathing`) only when ≥ 80 % of the chosen time is done. It never counts towards the weekly session goal.

Reference for cyclic sighing: Balban et al. (2023), *Cell Reports Medicine*. It is cited as the source of the technique only; we make no outcome claims.

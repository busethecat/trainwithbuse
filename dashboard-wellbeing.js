// ============================================================
// Wellbeing (daily check-in, journal, goals, weekly review, breathe,
// sleep planner, cycle tracking, patterns, Today's note).
// Renders POST /rest/v1/rpc/api_me_wellbeing and friends — every number and
// rule is computed in the database (supabase/migrations/20261213_wellbeing.sql,
// docs/algorithms.md); this file only displays and sends taps back.
// Uses: sb, lang, currentUser, esc, nameOf (dashboard-home.js), _me, loadHome(),
// TODAY_LINES (today-lines.js), go()/openModal() (dashboard-views.js).
// ============================================================
const WB_T = {
  en: {
    goalLine: (n, f) => `Your goal: <b>${n} ${n === 1 ? 'session' : 'sessions'}</b>${f ? ` · focus: <b>${f}</b>` : ''}`, change: 'Change', setGoals: 'Set your goals',
    focus: { strength: 'Strength', mobility: 'Mobility', stress_recovery: 'Stress & recovery', consistency: 'Consistency', energy: 'Energy', body_composition: 'Body composition' },
    ciK: 'Daily check-in', ciTitle: 'How are you today?', ciEntryS: '5 quick questions · about 15 seconds', ciStart: 'Check in',
    ciSetupS: 'Track sleep, energy and stress in 15 seconds a day.', setUp: 'Set up',
    q: { sleep_quality: 'How did you sleep?', energy: 'How is your energy?', stress: 'How stressed do you feel?', soreness: 'Any muscle soreness?', mood: 'How is your mood?' },
    ciQ: i => `Daily check-in · ${i} of 5`, tapGo: 'Tap one to continue',
    scale: {
      sleep_quality: ['Very poor', 'Poor', 'OK', 'Good', 'Great'], energy: ['Drained', 'Low', 'OK', 'Good', 'Full'],
      stress: ['Calm', 'Low', 'Some', 'High', 'Very high'], soreness: ['None', 'Light', 'Some', 'Sore', 'Very sore'], mood: ['Low', 'Meh', 'OK', 'Good', 'Great'],
    },
    short: { sleep_quality: 'Sleep', energy: 'Energy', stress: 'Stress', soreness: 'Sore', mood: 'Mood' },
    metric: { sleep_quality: 'sleep quality', energy: 'energy', stress: 'stress', soreness: 'soreness', mood: 'mood' },
    bedLbl: 'Bedtime', wakeLbl: 'Wake time', prefill: 'Filled in from your last entry', inBed: d => `${d} in bed`, inBedShort: 'In bed',
    endH: n => (n ? `Thank you, ${n}.` : 'Thank you.'), endWarm: 'You showed up for yourself today. That counts.', addNote: 'Add a note to your journal →', done: 'Done',
    saving: 'Saving…', saveErr: "That didn't save. Please try again. Nothing is lost.",
    whyBack: w => `Your why: “${w}”`,
    ctx: {
      low_energy: 'Low-energy day? A Mobility or Pilates class still counts. You got this.',
      stress: 'Stress feels high today. Want to take a few slow breaths first?',
      good_day: 'Good day for Strength or HIIT.',
      warm: 'You showed up for yourself today. That counts.',
      deviation: (m, v, u, up) => `${m} ${v} today — ${up ? 'higher' : 'lower'} than your usual ${u}.`, planHint: " Tonight's plan is on Today.",
    },
    breathe: 'Breathe', logged: 'Today logged', tapEdit: 'Edit until midnight',
    loggedDays: (n, run) => `${n} of the last 14 days logged${run >= 3 ? ` · ${run} days in a row` : ''}`,
    noteSrc: { plan: 'From your sleep plan', pattern: 'A pattern in your data', context: "Today's check-in", fallback: 'From Buse' },
    stripK: 'Your last 7 days', stripLegend: 'Energy · Mood', stripSession: 'Session', habitsK: 'Habits this week', doneToday: 'Done today?', doneTodayOn: 'Done today ✓',
    habits: { breathe3: 'Breathe 3× a week', checkin_daily: 'Check in every day', sleep7: '7+ hours of sleep', mobility10: '10 min mobility a day', custom: 'Your own' },
    habitShort: { breathe3: 'Breathe', checkin_daily: 'Check-ins', sleep7: '7+ h sleep', mobility10: '10 min mobility', custom: 'Your habit' },
    tonightK: 'Tonight', inBedBy: t => `In bed by ${t}`,
    plan: (wake, debt, bed, part) => (debt ? `To wake at ${wake} and cover ${part ? 'part of ' : ''}your ${debt} sleep debt, aim to be in bed by ${bed}.` : `To wake at ${wake} rested, aim to be in bed by ${bed}.`),
    tFull: 'Full recovery', tGood: 'Good', tMin: 'Minimum',
    tFullS: (d, adj) => `${d} of sleep · your need + part of your sleep debt${adj ? ' + 15 min after training (rule of thumb)' : ''}`,
    tGoodS: (d, adj) => `${d} of sleep · your need${adj ? ' + 15 min after training' : ''}`, tMinS: d => `${d} of sleep · never below 7 h`,
    needLbl: 'Sleep need', needOwn: n => `your own, from ${n} nights`, needDefault: 'default until 14 nights are logged', debtLbl: 'Sleep debt (7 nights)',
    wakeFrom: (t, d) => `Wake ${t} · ${d}`, regS: (d, med) => `Bedtimes spread over ${d} this week. Aim for ±30 min around ${med}.`,
    doctor: 'Your sleep has been mostly rough for three weeks. If it stays like this, it can help to talk to a doctor.',
    days: { mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday' },
    dur: m => `${Math.floor(m / 60)} h${m % 60 ? ' ' + String(m % 60).padStart(2, '0') : ''}`,
    breatheT: 'A few calm minutes', breatheS: '1–5 min · no sound', bH: 'Choose a rhythm',
    bTech: { sigh: ['Cyclic sighing', 'Two breaths in through the nose, one long breath out through the mouth.'],
             resonance: ['Resonance breathing', 'In and out at an even, slow pace: 5.5 seconds each.'], long: ['Long exhale', 'In for 4 seconds, out for 6.'] },
    min: 'min', bStart: 'Start', bIn: 'Breathe in', bIn2: 'In again', bOut: 'Breathe out', bNose: 'through the nose', bMouth: 'through the mouth',
    bLeft: (m, s) => `${m}:${String(s).padStart(2, '0')} left`, bSafe: 'Stop if you feel dizzy. Breathe normally between sessions.',
    bSrc: 'Cyclic sighing: Balban et al., Cell Reports Medicine (2023).', bDone: 'Well done.', bDoneS: m => `${m} min logged · does not count towards your session goal`, close: 'Close',
    rvK: 'Your week in review', rvGoal: (d, g) => `${d} of ${g} sessions`, rvMet: 'Goal met', rvBelow: 'Every session counts',
    rvSleep: 'Sleep', rvEnergy: 'Energy', rvStress: 'Stress', vsLast: 'vs. the week before', rvBest: d => `Best day: ${d}`,
    rvEntries: n => `${n} journal ${n === 1 ? 'entry' : 'entries'}`, rvBadges: 'Badges', rvHabits: 'Habits', keep: 'Keep my goal', changeGoal: 'Change goal', lastReview: "Last week's review",
    consentK: 'Daily check-in', consentH: 'Before you start',
    consentP: 'Your answers about sleep, energy, stress, soreness and mood, and any notes you write, can say something about your health. That is why we ask for your explicit consent first.',
    consentList: ['We use them only to show you your own patterns and so Buse can adapt your training.', 'Buse sees your numbers. Your notes stay private unless you share a note.', 'Export or delete everything at any time in Profile, and withdraw this consent there.'],
    consentBox: 'I agree that Train With Buse stores and uses my check-in data (including health data) for these purposes (Art. 9(2)(a) GDPR).',
    policy: 'Privacy policy', start: 'Start check-in', notNow: 'Not now',
    cConsentK: 'Cycle tracking', cConsentH: 'Optional and only for you', cConsentP: 'Log your period and symptoms to see your own patterns over time.',
    cConsentList: ['Only you can see this data. Buse cannot see it, and it never appears in check-in summaries or emails.', 'Phases and dates are estimates from your own logs.', 'Not a contraception or fertility tool.', 'Turn it off and delete everything at any time in Profile.'],
    cConsentBox: 'I agree that Train With Buse stores and uses my cycle data (health data) to show me my own cycle and patterns (Art. 9(2)(a) GDPR).',
    hcQ: 'Do you use hormonal contraception?', hcNote: 'If yes, you can log and see patterns, but there are no phase estimates.', yes: 'Yes', no: 'No', cStart: 'Turn on cycle tracking',
    impCycle: d => `The old cycle tracker saved a start date (${d}) in this browser. Import it as your first logged period?`, impBtn: 'Import', skipImp: 'No thanks',
    setupK: 'Your goals', stepOf: i => `Step ${i} of 4`, s1H: 'How many sessions a week?', s1P: 'Any session counts: a live class, a Lab lesson or a coaching session.',
    s2H: 'What is your main focus?', s2Pick: n => `Pick up to 3 · ${n} of 3`, s3H: 'Any small habits to go with it?', s3P: 'Optional, up to 2. Small and steady wins.', customPh: 'e.g. a walk after lunch',
    s4H: 'Why does this matter to you?', s4P: "Optional. One line, just for you. I'll remind you of it on harder days.", s4Ph: 'e.g. to keep up with my kids at the weekend',
    hardH: 'What makes it hard?', hardP: 'Optional. Helps Buse suggest what fits you.', hard: { time: 'Time', energy: 'Energy', motivation: 'Motivation', pain: 'Pain', other: 'Other' },
    next: 'Next', back: 'Back', skip: 'Skip', later: 'Later', finish: 'Save my goals', doneGoals: 'Your goals are set. You got this.',
    patK: 'Patterns', patLocked: 'Patterns unlock after 14 check-ins.', patProg: n => `${n} of 14`, patAll: 'All patterns ›',
    patFoot: 'Patterns describe your own data. They show what tends to go together, not what causes what.', basedOn: (a, b) => `Based on ${a} vs ${b} days`, basedOnAvg: (a, b) => `${a} days vs your average over ${b}`,
    pat: {
      sleep_need: (m, x, up, need) => `On days after you slept at least your usual ${need}, your ${m} tends to be ${x} ${up ? 'higher' : 'lower'}.`,
      sleep_quality: (m, x, up) => `After a good night (sleep 4–5), your ${m} tends to be ${x} ${up ? 'higher' : 'lower'} than after a poor one.`,
      training_same: (m, x, up) => `On training days, your ${m} tends to be ${x} ${up ? 'higher' : 'lower'}.`,
      training_next: (m, x, up) => `On the day after training, your ${m} tends to be ${x} ${up ? 'higher' : 'lower'}.`,
      breathing: (m, x, up) => `After a day with a breathing session, your stress tends to be ${x} ${up ? 'higher' : 'lower'}.`,
      stress_sleep: (m, x, up) => `After high-stress days, your sleep quality that night tends to be ${x} ${up ? 'higher' : 'lower'}.`,
      cycle_1_2: (m, x, up) => `On cycle days 1–2, your ${m} tends to be ${x} ${up ? 'above' : 'below'} your average.`,
      cycle_3_5: (m, x, up) => `On cycle days 3–5, your ${m} tends to be ${x} ${up ? 'above' : 'below'} your average.`,
      cycle_luteal: (m, x, up) => `In your estimated luteal phase, your ${m} tends to be ${x} ${up ? 'above' : 'below'} your average.`,
    },
    onlyYou: 'Only you can see this. Not visible to Buse.',
    jK: 'Journal', trendK: 'Last 30 days · 3-day average', addNoteBtn: '+ Add a note', notePh: 'Anything your body is telling you today?', shareLbl: 'Share with Buse', saveNote: 'Save note',
    private: 'Private', shared: 'Shared with Buse', weekly: 'weekly', deleteNote: 'Delete', deleteNoteQ: 'Delete this note?', noEntries: 'Your journal fills up with every check-in and note. Your first one is a tap away.',
    importP: n => `${n} ${n === 1 ? 'note' : 'notes'} from the old notes page are saved in this browser.`, importBtn: 'Import as private', imported: n => `${n} imported. They're private.`,
    journalConsent: 'Your journal holds your check-ins and notes. Turn on the daily check-in to start it.',
    cycK: 'Cycle', phases: { menstrual: 'period', follicular: 'follicular', ovulation: 'ovulation window', luteal: 'luteal' },
    legend: { menstrual: 'Period', follicular: 'Follicular (est.)', ovulation: 'Ovulation window (est.)', luteal: 'Luteal (est.)' },
    chipPhase: (d, ph) => `Day ${d} · estimated ${ph}`, chipDay: d => `Day ${d}`, chipHormonal: d => `Day ${d} since your last bleed`, irregular: 'Irregular',
    nextK: 'Next period (estimate)', nextIrr: 'Your cycles vary a lot, so this is a wide range', nextNew: 'Based on a 28-day default until 2 cycles are logged',
    hormonalP: "With hormonal contraception we don't predict phases or dates. Log bleeding and symptoms to see your own patterns.",
    avgLen: (n, c) => `Average cycle ${n} days · last ${c} cycles`, noPeriods: 'Log the first day of your period to start.',
    started: 'Period started', ended: 'Period ended', symptomsBtn: 'Symptoms', notTool: 'Not a contraception or fertility tool.',
    cycPatK: 'Your cycle patterns', cycPatWait: 'Your own patterns appear after 2 cycles.', cycPatNone: 'No clear cycle patterns in your check-ins yet. That is a result too.',
    symptoms: { cramps: 'Cramps', headache: 'Headache', bloating: 'Bloating', low_mood: 'Low mood', tender_breasts: 'Tender breasts', other: 'Other' },
    logH: 'Log today', periodK: 'Period', otherPh: 'Other (optional)', save: 'Save', savedOk: 'Saved',
    pDataK: 'Check-in data', pConsentOn: d => `Consent given on ${d}`, pConsentOff: 'Daily check-in is off.', turnOn: 'Turn on',
    pWithdraw: 'Withdraw consent', pExportJ: 'Export (JSON)', pExportC: 'Export (CSV)', pDelete: 'Delete all check-in data', pDeleteS: 'Daily and weekly check-ins, sleep times, journal notes, breathing log',
    withdrawH: 'Withdraw consent?', withdrawP: 'New check-ins stop. You can turn it on again any time.', withdrawDel: 'Also delete my data', withdrawBtn: 'Withdraw',
    deleteQ: 'Delete all check-in data? This cannot be undone.', deleteBtn: 'Delete', cancel: 'Cancel', deletedOk: 'Deleted.',
    pCycleK: 'Cycle tracking', pCycleOff: 'Optional, private, only for you.', pCycleOn: d => `On since ${d} · only you can see it`, hcSetting: 'Hormonal contraception',
    pCycleDelete: 'Delete all cycle data', pCycleDeleteQ: 'Delete all cycle data? This cannot be undone.',
    pWakeK: 'Usual wake time', pWakeS: "Used for tonight's bedtime targets.", pGoalsK: 'My goals', reviewEmails: 'Weekly review email', reviewEmailsS: 'Mondays: your week at a glance, no health values',
  },
  de: {
    goalLine: (n, f) => `Dein Ziel: <b>${n} ${n === 1 ? 'Einheit' : 'Einheiten'}</b>${f ? ` · Fokus: <b>${f}</b>` : ''}`, change: 'Ändern', setGoals: 'Ziele festlegen',
    focus: { strength: 'Kraft', mobility: 'Mobilität', stress_recovery: 'Stress & Erholung', consistency: 'Beständigkeit', energy: 'Energie', body_composition: 'Körperzusammensetzung' },
    ciK: 'Täglicher Check-in', ciTitle: 'Wie geht es dir heute?', ciEntryS: '5 kurze Fragen · etwa 15 Sekunden', ciStart: 'Einchecken',
    ciSetupS: 'Schlaf, Energie und Stress in 15 Sekunden am Tag festhalten.', setUp: 'Einrichten',
    q: { sleep_quality: 'Wie hast du geschlafen?', energy: 'Wie ist deine Energie?', stress: 'Wie gestresst fühlst du dich?', soreness: 'Hast du Muskelkater?', mood: 'Wie ist deine Stimmung?' },
    ciQ: i => `Täglicher Check-in · ${i} von 5`, tapGo: 'Tippe auf eine Antwort, um weiterzugehen',
    scale: {
      sleep_quality: ['Sehr schlecht', 'Schlecht', 'Okay', 'Gut', 'Sehr gut'], energy: ['Leer', 'Niedrig', 'Okay', 'Gut', 'Voll'],
      stress: ['Ruhig', 'Gering', 'Etwas', 'Hoch', 'Sehr hoch'], soreness: ['Keiner', 'Leicht', 'Etwas', 'Deutlich', 'Stark'], mood: ['Gedrückt', 'Mäßig', 'Okay', 'Gut', 'Super'],
    },
    short: { sleep_quality: 'Schlaf', energy: 'Energie', stress: 'Stress', soreness: 'Kater', mood: 'Stimmung' },
    metric: { sleep_quality: 'deine Schlafqualität', energy: 'deine Energie', stress: 'dein Stress', soreness: 'dein Muskelkater', mood: 'deine Stimmung' },
    bedLbl: 'Ins Bett', wakeLbl: 'Aufgewacht', prefill: 'Aus deinem letzten Eintrag übernommen', inBed: d => `${d} im Bett`, inBedShort: 'Im Bett',
    endH: n => (n ? `Danke, ${n}.` : 'Danke.'), endWarm: 'Du warst heute für dich da. Das zählt.', addNote: 'Notiz ins Journal schreiben →', done: 'Fertig',
    saving: 'Wird gespeichert…', saveErr: 'Das wurde nicht gespeichert. Bitte versuch es noch einmal. Es geht nichts verloren.',
    whyBack: w => `Dein Warum: „${w}“`,
    ctx: {
      low_energy: 'Wenig Energie heute? Eine Mobility- oder Pilates-Class zählt genauso. Du schaffst das.',
      stress: 'Dein Stress ist heute hoch. Magst du erst ein paar ruhige Atemzüge nehmen?',
      good_day: 'Guter Tag für Strength oder HIIT.',
      warm: 'Du warst heute für dich da. Das zählt.',
      deviation: (m, v, u, up) => `${m} heute ${v} — ${up ? 'höher' : 'niedriger'} als dein üblicher Wert von ${u}.`, planHint: ' Den Plan für heute Nacht findest du unter Heute.',
    },
    breathe: 'Atmen', logged: 'Heute eingetragen', tapEdit: 'Bis Mitternacht änderbar',
    loggedDays: (n, run) => `${n} der letzten 14 Tage eingetragen${run >= 3 ? ` · ${run} Tage in Folge` : ''}`,
    noteSrc: { plan: 'Aus deinem Schlafplan', pattern: 'Ein Muster in deinen Daten', context: 'Dein Check-in heute', fallback: 'Von Buse' },
    stripK: 'Deine letzten 7 Tage', stripLegend: 'Energie · Stimmung', stripSession: 'Einheit', habitsK: 'Gewohnheiten diese Woche', doneToday: 'Heute erledigt?', doneTodayOn: 'Heute erledigt ✓',
    habits: { breathe3: '3× pro Woche atmen', checkin_daily: 'Jeden Tag einchecken', sleep7: '7+ Stunden Schlaf', mobility10: '10 Min. Mobility am Tag', custom: 'Eigene Gewohnheit' },
    habitShort: { breathe3: 'Atmen', checkin_daily: 'Check-ins', sleep7: '7+ Std. Schlaf', mobility10: '10 Min. Mobility', custom: 'Deine Gewohnheit' },
    tonightK: 'Heute Nacht', inBedBy: t => `Im Bett bis ${t}`,
    plan: (wake, debt, bed, part) => (debt ? `Um ${wake} aufzustehen und ${part ? 'einen Teil deines Schlafdefizits' : 'dein Schlafdefizit'} von ${debt} auszugleichen, geh am besten bis ${bed} ins Bett.` : `Um ${wake} ausgeruht aufzustehen, geh am besten bis ${bed} ins Bett.`),
    tFull: 'Volle Erholung', tGood: 'Gut', tMin: 'Minimum',
    tFullS: (d, adj) => `${d} Schlaf · dein Bedarf + ein Teil des Defizits${adj ? ' + 15 Min. nach dem Training (Faustregel)' : ''}`,
    tGoodS: (d, adj) => `${d} Schlaf · dein Bedarf${adj ? ' + 15 Min. nach dem Training' : ''}`, tMinS: d => `${d} Schlaf · nie unter 7 Std.`,
    needLbl: 'Schlafbedarf', needOwn: n => `dein eigener Wert, aus ${n} Nächten`, needDefault: 'Standardwert, bis 14 Nächte eingetragen sind', debtLbl: 'Schlafdefizit (7 Nächte)',
    wakeFrom: (t, d) => `Aufstehen ${t} · ${d}`, regS: (d, med) => `Deine Zubettgehzeiten lagen diese Woche ${d} auseinander. Ziel: ±30 Min. um ${med}.`,
    doctor: 'Dein Schlaf war drei Wochen lang meist unruhig. Wenn das so bleibt, kann ein Gespräch mit einer Ärztin oder einem Arzt helfen.',
    days: { mon: 'Montag', tue: 'Dienstag', wed: 'Mittwoch', thu: 'Donnerstag', fri: 'Freitag', sat: 'Samstag', sun: 'Sonntag' },
    dur: m => `${Math.floor(m / 60)} Std.${m % 60 ? ' ' + String(m % 60).padStart(2, '0') + ' Min.' : ''}`,
    breatheT: 'Ein paar ruhige Minuten', breatheS: '1–5 Min. · ohne Ton', bH: 'Wähle einen Rhythmus',
    bTech: { sigh: ['Zyklisches Seufzen', 'Zweimal durch die Nase ein, einmal lang durch den Mund aus.'],
             resonance: ['Resonanzatmung', 'Gleichmäßig und langsam ein und aus: je 5,5 Sekunden.'], long: ['Lange Ausatmung', '4 Sekunden ein, 6 Sekunden aus.'] },
    min: 'Min.', bStart: 'Starten', bIn: 'Einatmen', bIn2: 'Nochmal ein', bOut: 'Ausatmen', bNose: 'durch die Nase', bMouth: 'durch den Mund',
    bLeft: (m, s) => `noch ${m}:${String(s).padStart(2, '0')}`, bSafe: 'Hör auf, wenn dir schwindelig wird. Zwischen den Übungen normal atmen.',
    bSrc: 'Zyklisches Seufzen: Balban et al., Cell Reports Medicine (2023).', bDone: 'Gut gemacht.', bDoneS: m => `${m} Min. eingetragen · zählt nicht zu deinem Einheiten-Ziel`, close: 'Schließen',
    rvK: 'Dein Wochenrückblick', rvGoal: (d, g) => `${d} von ${g} Einheiten`, rvMet: 'Ziel erreicht', rvBelow: 'Jede Einheit zählt',
    rvSleep: 'Schlaf', rvEnergy: 'Energie', rvStress: 'Stress', vsLast: 'im Vergleich zur Vorwoche', rvBest: d => `Bester Tag: ${d}`,
    rvEntries: n => `${n} ${n === 1 ? 'Journaleintrag' : 'Journaleinträge'}`, rvBadges: 'Abzeichen', rvHabits: 'Gewohnheiten', keep: 'Ziel behalten', changeGoal: 'Ziel ändern', lastReview: 'Rückblick der letzten Woche',
    consentK: 'Täglicher Check-in', consentH: 'Bevor du startest',
    consentP: 'Deine Angaben zu Schlaf, Energie, Stress, Muskelkater und Stimmung und deine Notizen können etwas über deine Gesundheit aussagen. Deshalb fragen wir vorher ausdrücklich nach deiner Einwilligung.',
    consentList: ['Wir nutzen sie nur, um dir deine eigenen Muster zu zeigen und damit Buse dein Training anpassen kann.', 'Buse sieht deine Werte. Deine Notizen bleiben privat, außer du teilst eine Notiz.', 'Im Profil kannst du jederzeit alles exportieren oder löschen und diese Einwilligung widerrufen.'],
    consentBox: 'Ich willige ein, dass Train With Buse meine Check-in-Daten (einschließlich Gesundheitsdaten) zu diesen Zwecken speichert und nutzt (Art. 9 Abs. 2 lit. a DSGVO).',
    policy: 'Datenschutzerklärung', start: 'Check-in starten', notNow: 'Später',
    cConsentK: 'Zyklus-Tracking', cConsentH: 'Freiwillig und nur für dich', cConsentP: 'Trag deine Periode und Symptome ein, um mit der Zeit deine eigenen Muster zu sehen.',
    cConsentList: ['Nur du siehst diese Daten. Buse sieht sie nicht, und sie erscheinen nie in Check-in-Übersichten oder E-Mails.', 'Phasen und Termine sind Schätzungen aus deinen eigenen Einträgen.', 'Kein Verhütungs- oder Fruchtbarkeitsinstrument.', 'Du kannst es jederzeit im Profil ausschalten und alles löschen.'],
    cConsentBox: 'Ich willige ein, dass Train With Buse meine Zyklusdaten (Gesundheitsdaten) speichert und nutzt, um mir meinen eigenen Zyklus und meine Muster zu zeigen (Art. 9 Abs. 2 lit. a DSGVO).',
    hcQ: 'Verwendest du hormonelle Verhütung?', hcNote: 'Wenn ja, kannst du eintragen und Muster sehen, aber es gibt keine Phasen-Schätzungen.', yes: 'Ja', no: 'Nein', cStart: 'Zyklus-Tracking einschalten',
    impCycle: d => `Der alte Zyklus-Tracker hat in diesem Browser ein Startdatum (${d}) gespeichert. Als erste Periode übernehmen?`, impBtn: 'Übernehmen', skipImp: 'Nein, danke',
    setupK: 'Deine Ziele', stepOf: i => `Schritt ${i} von 4`, s1H: 'Wie viele Einheiten pro Woche?', s1P: 'Jede Einheit zählt: eine Live-Class, eine Lab-Lektion oder eine Coaching-Session.',
    s2H: 'Was ist dein Hauptfokus?', s2Pick: n => `Wähle bis zu 3 · ${n} von 3`, s3H: 'Kleine Gewohnheiten dazu?', s3P: 'Optional, bis zu 2. Klein und regelmäßig gewinnt.', customPh: 'z. B. ein Spaziergang nach dem Mittagessen',
    s4H: 'Warum ist dir das wichtig?', s4P: 'Optional. Eine Zeile, nur für dich. An schwereren Tagen erinnere ich dich daran.', s4Ph: 'z. B. um am Wochenende mit meinen Kindern mitzuhalten',
    hardH: 'Was macht es schwer?', hardP: 'Optional. Hilft Buse, Passendes vorzuschlagen.', hard: { time: 'Zeit', energy: 'Energie', motivation: 'Motivation', pain: 'Schmerzen', other: 'Anderes' },
    next: 'Weiter', back: 'Zurück', skip: 'Überspringen', later: 'Später', finish: 'Ziele speichern', doneGoals: 'Deine Ziele stehen. Du schaffst das.',
    patK: 'Muster', patLocked: 'Muster werden nach 14 Check-ins freigeschaltet.', patProg: n => `${n} von 14`, patAll: 'Alle Muster ›',
    patFoot: 'Muster beschreiben deine eigenen Daten. Sie zeigen, was oft zusammen auftritt, nicht was was verursacht.', basedOn: (a, b) => `Auf Basis von ${a} gegen ${b} Tage`, basedOnAvg: (a, b) => `${a} Tage gegen deinen Durchschnitt aus ${b}`,
    pat: {
      sleep_need: (m, x, up, need) => `An Tagen, nachdem du mindestens deine üblichen ${need} geschlafen hast, ist ${m} tendenziell ${x} ${up ? 'höher' : 'niedriger'}.`,
      sleep_quality: (m, x, up) => `Nach einer guten Nacht (Schlaf 4–5) ist ${m} tendenziell ${x} ${up ? 'höher' : 'niedriger'} als nach einer schlechten.`,
      training_same: (m, x, up) => `An Trainingstagen ist ${m} tendenziell ${x} ${up ? 'höher' : 'niedriger'}.`,
      training_next: (m, x, up) => `Am Tag nach dem Training ist ${m} tendenziell ${x} ${up ? 'höher' : 'niedriger'}.`,
      breathing: (m, x, up) => `Nach einem Tag mit Atemübung ist dein Stress tendenziell ${x} ${up ? 'höher' : 'niedriger'}.`,
      stress_sleep: (m, x, up) => `Nach stressigen Tagen ist deine Schlafqualität in der Nacht tendenziell ${x} ${up ? 'höher' : 'niedriger'}.`,
      cycle_1_2: (m, x, up) => `An Zyklustag 1–2 liegt ${m} tendenziell ${x} ${up ? 'über' : 'unter'} deinem Durchschnitt.`,
      cycle_3_5: (m, x, up) => `An Zyklustag 3–5 liegt ${m} tendenziell ${x} ${up ? 'über' : 'unter'} deinem Durchschnitt.`,
      cycle_luteal: (m, x, up) => `In deiner geschätzten Lutealphase liegt ${m} tendenziell ${x} ${up ? 'über' : 'unter'} deinem Durchschnitt.`,
    },
    onlyYou: 'Nur du siehst das. Buse sieht es nicht.',
    jK: 'Journal', trendK: 'Letzte 30 Tage · 3-Tage-Schnitt', addNoteBtn: '+ Notiz hinzufügen', notePh: 'Was sagt dir dein Körper heute?', shareLbl: 'Mit Buse teilen', saveNote: 'Notiz speichern',
    private: 'Privat', shared: 'Mit Buse geteilt', weekly: 'wöchentlich', deleteNote: 'Löschen', deleteNoteQ: 'Diese Notiz löschen?', noEntries: 'Dein Journal füllt sich mit jedem Check-in und jeder Notiz. Der erste Eintrag ist nur einen Tipp entfernt.',
    importP: n => `${n} ${n === 1 ? 'Notiz' : 'Notizen'} von der alten Notizseite sind in diesem Browser gespeichert.`, importBtn: 'Privat übernehmen', imported: n => `${n} übernommen. Sie sind privat.`,
    journalConsent: 'Dein Journal enthält deine Check-ins und Notizen. Schalte den täglichen Check-in ein, um es zu starten.',
    cycK: 'Zyklus', phases: { menstrual: 'Periode', follicular: 'Follikelphase', ovulation: 'Eisprung-Fenster', luteal: 'Lutealphase' },
    legend: { menstrual: 'Periode', follicular: 'Follikelphase (geschätzt)', ovulation: 'Eisprung-Fenster (geschätzt)', luteal: 'Lutealphase (geschätzt)' },
    chipPhase: (d, ph) => `Tag ${d} · geschätzt ${ph}`, chipDay: d => `Tag ${d}`, chipHormonal: d => `Tag ${d} seit deiner letzten Blutung`, irregular: 'Unregelmäßig',
    nextK: 'Nächste Periode (Schätzung)', nextIrr: 'Deine Zyklen schwanken stark, daher nur ein breiter Zeitraum', nextNew: 'Auf Basis von 28 Tagen, bis 2 Zyklen eingetragen sind',
    hormonalP: 'Bei hormoneller Verhütung schätzen wir keine Phasen oder Termine. Trag Blutungen und Symptome ein, um deine eigenen Muster zu sehen.',
    avgLen: (n, c) => `Durchschnittlicher Zyklus ${n} Tage · letzte ${c} Zyklen`, noPeriods: 'Trag den ersten Tag deiner Periode ein, um zu starten.',
    started: 'Periode begonnen', ended: 'Periode beendet', symptomsBtn: 'Symptome', notTool: 'Kein Verhütungs- oder Fruchtbarkeitsinstrument.',
    cycPatK: 'Deine Zyklusmuster', cycPatWait: 'Deine eigenen Muster erscheinen nach 2 Zyklen.', cycPatNone: 'Noch keine deutlichen Zyklusmuster in deinen Check-ins. Auch das ist ein Ergebnis.',
    symptoms: { cramps: 'Krämpfe', headache: 'Kopfschmerzen', bloating: 'Blähungen', low_mood: 'Gedrückte Stimmung', tender_breasts: 'Empfindliche Brüste', other: 'Anderes' },
    logH: 'Heute eintragen', periodK: 'Periode', otherPh: 'Anderes (optional)', save: 'Speichern', savedOk: 'Gespeichert',
    pDataK: 'Check-in-Daten', pConsentOn: d => `Einwilligung erteilt am ${d}`, pConsentOff: 'Der tägliche Check-in ist aus.', turnOn: 'Einschalten',
    pWithdraw: 'Einwilligung widerrufen', pExportJ: 'Exportieren (JSON)', pExportC: 'Exportieren (CSV)', pDelete: 'Alle Check-in-Daten löschen', pDeleteS: 'Tägliche und wöchentliche Check-ins, Schlafzeiten, Journal-Notizen, Atemübungen',
    withdrawH: 'Einwilligung widerrufen?', withdrawP: 'Neue Check-ins sind dann nicht mehr möglich. Du kannst es jederzeit wieder einschalten.', withdrawDel: 'Auch meine Daten löschen', withdrawBtn: 'Widerrufen',
    deleteQ: 'Alle Check-in-Daten löschen? Das kann nicht rückgängig gemacht werden.', deleteBtn: 'Löschen', cancel: 'Abbrechen', deletedOk: 'Gelöscht.',
    pCycleK: 'Zyklus-Tracking', pCycleOff: 'Freiwillig, privat, nur für dich.', pCycleOn: d => `An seit ${d} · nur du siehst es`, hcSetting: 'Hormonelle Verhütung',
    pCycleDelete: 'Alle Zyklusdaten löschen', pCycleDeleteQ: 'Alle Zyklusdaten löschen? Das kann nicht rückgängig gemacht werden.',
    pWakeK: 'Übliche Aufstehzeit', pWakeS: 'Wird für die Zubettgeh-Ziele genutzt.', pGoalsK: 'Meine Ziele', reviewEmails: 'Wochenrückblick per E-Mail', reviewEmailsS: 'Montags: deine Woche auf einen Blick, ohne Gesundheitswerte',
  },
  tr: {
    goalLine: (n, f) => `Hedefin: <b>haftada ${n} seans</b>${f ? ` · odak: <b>${f}</b>` : ''}`, change: 'Değiştir', setGoals: 'Hedeflerini belirle',
    focus: { strength: 'Güç', mobility: 'Mobilite', stress_recovery: 'Stres & toparlanma', consistency: 'İstikrar', energy: 'Enerji', body_composition: 'Vücut kompozisyonu' },
    ciK: 'Günlük check-in', ciTitle: 'Bugün nasılsın?', ciEntryS: '5 kısa soru · yaklaşık 15 saniye', ciStart: 'Check-in yap',
    ciSetupS: 'Uykunu, enerjini ve stresini günde 15 saniyede kaydet.', setUp: 'Kur',
    q: { sleep_quality: 'Nasıl uyudun?', energy: 'Enerjin nasıl?', stress: 'Ne kadar stresli hissediyorsun?', soreness: 'Kas ağrın var mı?', mood: 'Ruh halin nasıl?' },
    ciQ: i => `Günlük check-in · ${i} / 5`, tapGo: 'Devam etmek için birine dokun',
    scale: {
      sleep_quality: ['Çok kötü', 'Kötü', 'İdare eder', 'İyi', 'Çok iyi'], energy: ['Bitkin', 'Düşük', 'İdare eder', 'İyi', 'Enerjik'],
      stress: ['Sakin', 'Az', 'Biraz', 'Yüksek', 'Çok yüksek'], soreness: ['Yok', 'Hafif', 'Biraz', 'Epey', 'Çok'], mood: ['Düşük', 'Eh işte', 'İdare eder', 'İyi', 'Harika'],
    },
    short: { sleep_quality: 'Uyku', energy: 'Enerji', stress: 'Stres', soreness: 'Ağrı', mood: 'Ruh hali' },
    metric: { sleep_quality: 'uyku kaliten', energy: 'enerjin', stress: 'stresin', soreness: 'kas ağrın', mood: 'ruh halin' },
    bedLbl: 'Yatış', wakeLbl: 'Uyanış', prefill: 'Son kaydından dolduruldu', inBed: d => `yatakta ${d}`, inBedShort: 'Yatakta',
    endH: n => (n ? `Teşekkürler, ${n}.` : 'Teşekkürler.'), endWarm: 'Bugün kendine zaman ayırdın. Bu az şey değil.', addNote: 'Günlüğüne bir not düş →', done: 'Tamam',
    saving: 'Kaydediliyor…', saveErr: 'Kaydedilemedi. Lütfen tekrar dene, hiçbir şey kaybolmadı.',
    whyBack: w => `Neden başladığını hatırla: “${w}”`,
    ctx: {
      low_energy: 'Enerjin düşük mü? Mobility ya da Pilates dersi de sayılır. Hafif başla, yaparsın.',
      stress: 'Bugün stresin yüksek görünüyor. Önce birkaç sakin nefes alalım mı?',
      good_day: 'Strength ya da HIIT için güzel bir gün.',
      warm: 'Bugün kendine zaman ayırdın. Bu az şey değil.',
      deviation: (m, v, u, up) => `Bugün ${m.toLocaleLowerCase('tr')} ${v}, her zamanki ${u} değerinden daha ${up ? 'yüksek' : 'düşük'}.`, planHint: ' Bu geceki planın Bugün sayfasında.',
    },
    breathe: 'Nefes', logged: 'Bugün kaydedildi', tapEdit: 'Gece yarısına kadar düzenlenebilir',
    loggedDays: (n, run) => `Son 14 günde ${n} gün kayıt${run >= 3 ? ` · ${run} gün üst üste` : ''}`,
    noteSrc: { plan: 'Uyku planından', pattern: 'Verilerindeki bir kalıp', context: 'Bugünkü check-in', fallback: "Buse'den" },
    stripK: 'Son 7 günün', stripLegend: 'Enerji · Ruh hali', stripSession: 'Seans', habitsK: 'Bu haftaki alışkanlıklar', doneToday: 'Bugün yaptın mı?', doneTodayOn: 'Bugün yapıldı ✓',
    habits: { breathe3: 'Haftada 3 kez nefes', checkin_daily: 'Her gün check-in', sleep7: '7+ saat uyku', mobility10: 'Günde 10 dk mobilite', custom: 'Kendi alışkanlığın' },
    habitShort: { breathe3: 'Nefes', checkin_daily: 'Check-in', sleep7: '7+ saat uyku', mobility10: '10 dk mobilite', custom: 'Alışkanlığın' },
    tonightK: 'Bu gece', inBedBy: t => `Yatma saati ${t}`,
    plan: (wake, debt, bed, part) => (debt ? `Yarın saat ${wake} uyanmak ve ${debt} uyku açığının ${part ? 'bir kısmını' : 'tamamını'} kapatmak için hedef yatma saatin: ${bed}.` : `Yarın saat ${wake} dinlenmiş uyanmak için hedef yatma saatin: ${bed}.`),
    tFull: 'Tam toparlanma', tGood: 'İyi', tMin: 'En az',
    tFullS: (d, adj) => `${d} uyku · ihtiyacın + açığının bir kısmı${adj ? ' + antrenman sonrası 15 dk (pratik kural)' : ''}`,
    tGoodS: (d, adj) => `${d} uyku · ihtiyacın${adj ? ' + antrenman sonrası 15 dk' : ''}`, tMinS: d => `${d} uyku · asla 7 saatin altında değil`,
    needLbl: 'Uyku ihtiyacı', needOwn: n => `${n} geceden hesaplanan kişisel değerin`, needDefault: '14 gece kaydedilene kadar varsayılan', debtLbl: 'Uyku açığı (7 gece)',
    wakeFrom: (t, d) => `Uyanış ${t} · ${d}`, regS: (d, med) => `Bu hafta yatış saatlerin arasında ${d} fark var. ${med} civarında ±30 dk hedefle.`,
    doctor: 'Üç haftadır uykun çoğunlukla zor geçiyor. Böyle devam ederse bir doktorla konuşmak iyi gelebilir.',
    days: { mon: 'Pazartesi', tue: 'Salı', wed: 'Çarşamba', thu: 'Perşembe', fri: 'Cuma', sat: 'Cumartesi', sun: 'Pazar' },
    dur: m => `${Math.floor(m / 60)} sa${m % 60 ? ' ' + String(m % 60).padStart(2, '0') + ' dk' : ''}`,
    breatheT: 'Birkaç sakin dakika', breatheS: '1–5 dk · sessiz', bH: 'Bir ritim seç',
    bTech: { sigh: ['İç çekme nefesi', 'Burnundan art arda iki kez nefes al, ağzından yavaşça ver.'],
             resonance: ['Rezonans nefesi', 'Eşit ve yavaş bir tempoda al ve ver: her biri 5,5 saniye.'], long: ['Uzun veriş', '4 saniye al, 6 saniye ver.'] },
    min: 'dk', bStart: 'Başla', bIn: 'Nefes al', bIn2: 'Bir daha al', bOut: 'Nefes ver', bNose: 'burundan', bMouth: 'ağızdan',
    bLeft: (m, s) => `${m}:${String(s).padStart(2, '0')} kaldı`, bSafe: 'Başın dönerse dur. Seanslar arasında normal nefes al.',
    bSrc: 'İç çekme nefesi: Balban ve ark., Cell Reports Medicine (2023).', bDone: 'Çok güzel.', bDoneS: m => `${m} dk kaydedildi · seans hedefine sayılmaz`, close: 'Kapat',
    rvK: 'Haftalık özetin', rvGoal: (d, g) => `${g} seanstan ${d}`, rvMet: 'Hedefe ulaştın', rvBelow: 'Her seans sayılır',
    rvSleep: 'Uyku', rvEnergy: 'Enerji', rvStress: 'Stres', vsLast: 'önceki haftaya göre', rvBest: d => `En iyi gün: ${d}`,
    rvEntries: n => `${n} günlük kaydı`, rvBadges: 'Rozetler', rvHabits: 'Alışkanlıklar', keep: 'Hedefimi koru', changeGoal: 'Hedefi değiştir', lastReview: 'Geçen haftanın özeti',
    consentK: 'Günlük check-in', consentH: 'Başlamadan önce',
    consentP: 'Uyku, enerji, stres, kas ağrısı ve ruh halinle ilgili cevapların ve yazdığın notlar sağlığın hakkında bilgi verebilir. Bu yüzden önce açık onayını istiyoruz.',
    consentList: ["Bunları yalnızca sana kendi kalıplarını göstermek ve Buse'nin antrenmanını sana göre ayarlayabilmesi için kullanırız.", 'Buse değerlerini görür. Notların, bir notu paylaşmadığın sürece sadece sende kalır.', "Profil'den istediğin zaman her şeyi dışa aktarabilir, silebilir ve bu onayı geri alabilirsin."],
    consentBox: "Train With Buse'nin check-in verilerimi (sağlık verileri dahil) bu amaçlarla saklamasına ve kullanmasına açıkça onay veriyorum (GDPR md. 9/2-a).",
    policy: 'Gizlilik politikası', start: "Check-in'e başla", notNow: 'Şimdi değil',
    cConsentK: 'Döngü takibi', cConsentH: 'İsteğe bağlı ve sadece senin için', cConsentP: 'Zamanla kendi kalıplarını görmek için reglini ve belirtilerini kaydet.',
    cConsentList: ['Bu verileri sadece sen görürsün. Buse göremez; check-in özetlerinde veya e-postalarda asla yer almaz.', 'Evreler ve tarihler kendi kayıtlarından yapılan tahminlerdir.', 'Doğum kontrolü veya doğurganlık aracı değildir.', "Profil'den istediğin zaman kapatabilir ve her şeyi silebilirsin."],
    cConsentBox: "Train With Buse'nin döngü verilerimi (sağlık verileri) bana kendi döngümü ve kalıplarımı göstermek amacıyla saklamasına ve kullanmasına açıkça onay veriyorum (GDPR md. 9/2-a).",
    hcQ: 'Hormonal doğum kontrolü kullanıyor musun?', hcNote: 'Evet ise kayıt tutabilir ve kalıplarını görebilirsin, ama evre tahmini yapılmaz.', yes: 'Evet', no: 'Hayır', cStart: 'Döngü takibini aç',
    impCycle: d => `Eski döngü takibi bu tarayıcıda bir başlangıç tarihi (${d}) kaydetmiş. İlk regl kaydın olarak aktarılsın mı?`, impBtn: 'Aktar', skipImp: 'Hayır, teşekkürler',
    setupK: 'Hedeflerin', stepOf: i => `Adım ${i} / 4`, s1H: 'Haftada kaç seans?', s1P: 'Her seans sayılır: canlı ders, Lab dersi ya da koçluk seansı.',
    s2H: 'Ana odağın ne?', s2Pick: n => `En fazla 3 tane seç · ${n} / 3`, s3H: 'Yanına küçük bir alışkanlık ekleyelim mi?', s3P: 'İsteğe bağlı, en fazla 2. Az ama düzenli olan kazanır.', customPh: 'ör. öğle yemeğinden sonra yürüyüş',
    s4H: 'Bu senin için neden önemli?', s4P: 'İsteğe bağlı. Tek satır, sadece senin için. Zor günlerde sana hatırlatırım.', s4Ph: 'ör. hafta sonları çocuklarıma yetişebilmek için',
    hardH: 'Seni en çok ne zorluyor?', hardP: "İsteğe bağlı. Buse'nin sana uygun öneriler yapmasına yardımcı olur.", hard: { time: 'Zaman', energy: 'Enerji', motivation: 'Motivasyon', pain: 'Ağrı', other: 'Diğer' },
    next: 'İleri', back: 'Geri', skip: 'Atla', later: 'Sonra', finish: 'Hedeflerimi kaydet', doneGoals: 'Hedeflerin hazır. Yaparsın!',
    patK: 'Kalıpların', patLocked: "Kalıpların 14 check-in'den sonra açılır.", patProg: n => `${n} / 14`, patAll: 'Tüm kalıpların ›',
    patFoot: 'Kalıpların kendi verilerini anlatır: neyin neyle birlikte görüldüğünü gösterir, neyin neye yol açtığını değil.', basedOn: (a, b) => `${a} ve ${b} günlük veriye göre`, basedOnAvg: (a, b) => `${a} gün, ${b} günlük ortalamana göre`,
    pat: {
      sleep_need: (m, x, up, need) => `En az her zamanki ${need} uyuduğun gecelerin ertesi günü ${m} genellikle ${x} daha ${up ? 'yüksek' : 'düşük'} oluyor.`,
      sleep_quality: (m, x, up) => `İyi bir geceden sonra (uyku 4–5) ${m} kötü bir geceye göre genellikle ${x} daha ${up ? 'yüksek' : 'düşük'} oluyor.`,
      training_same: (m, x, up) => `Antrenman yaptığın günlerde ${m} genellikle ${x} daha ${up ? 'yüksek' : 'düşük'} oluyor.`,
      training_next: (m, x, up) => `Antrenmandan sonraki gün ${m} genellikle ${x} daha ${up ? 'yüksek' : 'düşük'} oluyor.`,
      breathing: (m, x, up) => `Nefes egzersizi yaptığın bir günün ertesinde stresin genellikle ${x} daha ${up ? 'yüksek' : 'düşük'} oluyor.`,
      stress_sleep: (m, x, up) => `Stresli günlerin gecesinde uyku kaliten genellikle ${x} daha ${up ? 'yüksek' : 'düşük'} oluyor.`,
      cycle_1_2: (m, x, up) => `Döngünün 1–2. günlerinde ${m} genellikle ortalamandan ${x} daha ${up ? 'yüksek' : 'düşük'} oluyor.`,
      cycle_3_5: (m, x, up) => `Döngünün 3–5. günlerinde ${m} genellikle ortalamandan ${x} daha ${up ? 'yüksek' : 'düşük'} oluyor.`,
      cycle_luteal: (m, x, up) => `Tahmini luteal evrende ${m} genellikle ortalamandan ${x} daha ${up ? 'yüksek' : 'düşük'} oluyor.`,
    },
    onlyYou: 'Bunu sadece sen görürsün. Buse göremez.',
    jK: 'Günlük', trendK: 'Son 30 gün · 3 günlük ortalama', addNoteBtn: '+ Not ekle', notePh: 'Bugün vücudun sana ne söylüyor?', shareLbl: 'Buse ile paylaş', saveNote: 'Notu kaydet',
    private: 'Özel', shared: 'Buse ile paylaşıldı', weekly: 'haftalık', deleteNote: 'Sil', deleteNoteQ: 'Bu not silinsin mi?', noEntries: 'Günlüğün her check-in ve notla dolar. İlk kayıt bir dokunuş uzağında.',
    importP: n => `Eski notlar sayfasından ${n} not bu tarayıcıda kayıtlı.`, importBtn: 'Özel olarak aktar', imported: n => `${n} not aktarıldı. Sadece sende.`,
    journalConsent: 'Günlüğün check-in ve notlarını içerir. Başlamak için günlük check-in’i aç.',
    cycK: 'Döngü', phases: { menstrual: 'regl', follicular: 'foliküler evre', ovulation: 'yumurtlama aralığı', luteal: 'luteal evre' },
    legend: { menstrual: 'Regl', follicular: 'Foliküler (tahmini)', ovulation: 'Yumurtlama aralığı (tahmini)', luteal: 'Luteal (tahmini)' },
    chipPhase: (d, ph) => `${d}. gün · tahmini ${ph}`, chipDay: d => `${d}. gün`, chipHormonal: d => `Son kanamadan bu yana ${d}. gün`, irregular: 'Düzensiz',
    nextK: 'Sonraki regl (tahmini)', nextIrr: 'Döngülerin çok değişken, bu yüzden geniş bir aralık', nextNew: '2 döngü kaydedilene kadar 28 günlük varsayılana göre',
    hormonalP: 'Hormonal doğum kontrolü kullanıyorsan evre veya tarih tahmini yapmayız. Kendi kalıplarını görmek için kanama ve belirtileri kaydedebilirsin.',
    avgLen: (n, c) => `Ortalama döngü ${n} gün · son ${c} döngü`, noPeriods: 'Başlamak için reglinin ilk gününü kaydet.',
    started: 'Regl başladı', ended: 'Regl bitti', symptomsBtn: 'Belirtiler', notTool: 'Doğum kontrolü veya doğurganlık aracı değildir.',
    cycPatK: 'Döngü kalıpların', cycPatWait: 'Kendi kalıpların 2 döngüden sonra görünür.', cycPatNone: 'Check-in’lerinde henüz belirgin bir döngü kalıbı yok. Bu da bir sonuç.',
    symptoms: { cramps: 'Kramp', headache: 'Baş ağrısı', bloating: 'Şişkinlik', low_mood: 'Düşük ruh hali', tender_breasts: 'Göğüslerde hassasiyet', other: 'Diğer' },
    logH: 'Bugünü kaydet', periodK: 'Regl', otherPh: 'Diğer (isteğe bağlı)', save: 'Kaydet', savedOk: 'Kaydedildi',
    pDataK: 'Check-in verileri', pConsentOn: d => `Onay tarihi: ${d}`, pConsentOff: 'Günlük check-in kapalı.', turnOn: 'Aç',
    pWithdraw: 'Onayı geri al', pExportJ: 'Dışa aktar (JSON)', pExportC: 'Dışa aktar (CSV)', pDelete: 'Tüm check-in verilerini sil', pDeleteS: "Günlük ve haftalık check-in'ler, uyku saatleri, günlük notları, nefes kayıtları",
    withdrawH: 'Onayı geri alıyor musun?', withdrawP: 'Yeni check-in yapılamaz. İstediğin zaman tekrar açabilirsin.', withdrawDel: 'Verilerimi de sil', withdrawBtn: 'Geri al',
    deleteQ: 'Tüm check-in verileri silinsin mi? Bu geri alınamaz.', deleteBtn: 'Sil', cancel: 'Vazgeç', deletedOk: 'Silindi.',
    pCycleK: 'Döngü takibi', pCycleOff: 'İsteğe bağlı, özel, sadece senin için.', pCycleOn: d => `${d} tarihinden beri açık · sadece sen görürsün`, hcSetting: 'Hormonal doğum kontrolü',
    pCycleDelete: 'Tüm döngü verilerini sil', pCycleDeleteQ: 'Tüm döngü verileri silinsin mi? Bu geri alınamaz.',
    pWakeK: 'Her zamanki uyanış saati', pWakeS: 'Bu geceki yatış hedefleri için kullanılır.', pGoalsK: 'Hedeflerim', reviewEmails: 'Haftalık özet e-postası', reviewEmailsS: 'Pazartesileri: haftana kısa bir bakış, sağlık değerleri olmadan',
  },
};
const wt = () => WB_T[lang] || WB_T.en;
const WB_QS = ['sleep_quality', 'energy', 'stress', 'soreness', 'mood'];
const WB_REVERSED = { stress: true, soreness: true };
const WB_ORDER = { sleep_quality: [5, 4, 3, 2, 1], energy: [5, 4, 3, 2, 1], mood: [5, 4, 3, 2, 1], stress: [1, 2, 3, 4, 5], soreness: [1, 2, 3, 4, 5] };
const WB_DOW = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const wbNum = v => Number(v).toLocaleString(lang === 'de' ? 'de-DE' : lang === 'tr' ? 'tr-TR' : 'en-GB');
const wbDate = (ymd, opts = { day: 'numeric', month: 'long' }) => new Date(`${String(ymd).slice(0, 10)}T12:00:00Z`).toLocaleDateString(homeLocale(), { timeZone: 'UTC', ...opts });
const toMin = hm => { const [h, m] = String(hm || '0:0').split(':').map(Number); return h * 60 + m; };
const hhmm = m => `${String(Math.floor(((m % 1440) + 1440) % 1440 / 60)).padStart(2, '0')}:${String(((m % 60) + 60) % 60).padStart(2, '0')}`;
const lockSvg = '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';
const uidKey = k => `${k}${currentUser?.id || ''}`;
const lsGet = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* ignore */ } };

let W = null;   // api_me_wellbeing

// WELLBEING_OPEN (config.js) hides everything for members; the database enforces the
// same switch (api_me_wellbeing returns {open: false} and every write is refused).
const wbIsAdmin = () => (currentUser?.email || '').toLowerCase() === 'hello@trainwithbuse.com';
async function loadWellbeing() {
  if (typeof WELLBEING_OPEN !== 'undefined' && !WELLBEING_OPEN && !wbIsAdmin()) { W = null; return; }
  const { data, error } = await sb.rpc('api_me_wellbeing');
  if (error) { console.error('Wellbeing load failed:', error.message); W = null; return; }
  W = data && data.open !== false ? data : null;
}
async function wbRefresh() { await loadWellbeing(); if (typeof renderHome === 'function') renderHome(); }
async function wbRpc(fn, args) {
  const { data, error } = await sb.rpc(fn, args);
  if (error) throw new Error(error.message);
  return data;
}

// ── Today: pieces used by renderHome() ───────────────────────────────────
function wbGoalLine() {
  if (!W) return '';
  const T = wt(), g = W.goal, f = (g.focus || []).map(k => T.focus[k]).join(', ');
  return `<div class="wb-goal-line"><span>${T.goalLine(g.sessions, esc(f))}</span><button onclick="wbOpenGoalSetup()">${esc(g.needs_setup ? T.setGoals : T.change)}</button></div>`;
}
function wbCycleChip() {
  const c = W && W.cycle;
  if (!c || !c.has_periods) return '';
  const T = wt();
  const txt = c.hormonal_contraception ? T.chipHormonal(c.day) : c.irregular ? `${T.chipDay(c.day)} · ${T.irregular}`
    : c.phase_estimate ? T.chipPhase(c.day, T.phases[c.phase_estimate]) : T.chipDay(c.day);
  return `<button class="wb-cchip" onclick="go('progress/cycle')"><i></i>${esc(txt)} <span aria-label="${esc(T.onlyYou)}">${lockSvg}</span></button>`;
}
function wbPlanSentence() {
  const T = wt(), p = W.sleep;
  return T.plan(p.wake, p.debt_min ? T.dur(p.debt_min) : '', p.targets.full.bedtime, p.debt_min > 60);
}
function wbPatternText(x) {
  const T = wt(), up = x.diff > 0, mag = wbNum(Math.abs(x.diff));
  const fn = T.pat[x.key];
  return fn ? fn(T.metric[x.metric] || x.metric, mag, up, T.dur(W?.patterns?.need_min || 480)) : '';
}
function wbContextText(ctx) {
  if (!ctx) return '';
  const T = wt();
  if (ctx.rule === 'deviation') return T.ctx.deviation(T.short[ctx.metric], ctx.value, wbNum(ctx.usual), ctx.value > ctx.usual) + (ctx.metric === 'sleep_quality' && ctx.value < ctx.usual ? T.ctx.planHint : '');
  return T.ctx[ctx.rule] || T.ctx.warm;
}
function wbTodayNote() {
  if (!W || !W.today_note) return '';
  const T = wt(), n = W.today_note;
  let text = '';
  if (n.source === 'plan' && W.sleep) text = wbPlanSentence();
  else if (n.source === 'pattern' && n.pattern) text = wbPatternText(n.pattern);
  else if (n.source === 'context' && n.context) text = wbContextText(n.context);
  if (!text) { const lines = (typeof TODAY_LINES !== 'undefined' && (TODAY_LINES[lang] || TODAY_LINES.en)) || []; text = lines[(n.index || 0) % (lines.length || 1)] || ''; }
  if (!text) return '';
  const src = text && n.source !== 'fallback' && (n.source !== 'plan' || W.sleep) ? n.source : 'fallback';
  const icon = { plan: '☾', pattern: '≈', context: '✓', fallback: '✦' }[src];
  return `<div class="wb-note"><span class="ic" aria-hidden="true">${icon}</span><div><span class="src">${esc(T.noteSrc[src])}</span>${esc(text)}</div></div>`;
}
function wbCheckinCard() {
  if (!W) return '';
  const T = wt();
  if (!W.consent.checkin) {
    return `<div class="h-card wb-ci-entry o-dcheckin"><div style="flex:1"><div class="h-k">${esc(T.ciK)}</div><div class="wb-muted" style="margin-top:4px">${esc(T.ciSetupS)}</div></div>
      <button class="h-btn" onclick="wbOpenConsent()">${esc(T.setUp)}</button></div>`;
  }
  const ci = W.checkin;
  if (!ci.today) {
    return `<div class="h-card wb-ci-entry o-dcheckin"><div style="flex:1"><div class="h-k">${esc(T.ciK)}</div><h3>${esc(T.ciTitle)}</h3><div class="wb-muted">${esc(T.ciEntryS)}</div></div>
      <button class="h-btn" onclick="wbOpenCheckin()">${esc(T.ciStart)}</button></div>`;
  }
  const v = ci.today, ctx = ci.context;
  const breathe = ctx && ctx.breathe ? `<div class="wb-nudge"><span class="wb-dot sm"></span><span style="flex:1">${esc(T.ctx.stress)}</span><button class="h-btn gold" onclick="wbOpenBreathe()">${esc(T.breathe)}</button></div>` : '';
  const line = ctx && ctx.rule !== 'stress' ? `<div class="wb-ctx">${esc(wbContextText(ctx))}</div>` : '';
  const days = (ci.logged_days || []).map(d => `<i class="${d ? 'f' : ''}"></i>`).join('');
  return `<div class="o-dcheckin wb-ci-done"><button class="wb-chip" onclick="wbOpenCheckin()"><span class="tick">✓</span><span><b>${esc(T.logged)}</b>
      <span class="vals">${WB_QS.map(k => `<span>${esc(T.short[k])} <b>${v[k]}</b></span>`).join('')}${v.sleep_minutes ? `<span>${esc(T.dur(v.sleep_minutes))}</span>` : ''}</span></span><span class="edit">${esc(T.tapEdit)} ›</span></button>
    ${breathe}${line}<div class="wb-streak">${days}<span>${esc(T.loggedDays(ci.logged_14, ci.run))}</span></div></div>`;
}
function wbReviewCard(r, opts = {}) {
  if (!r) return '';
  const T = wt();
  const delta = k => {
    if (!r.avg || !r.prev || r.avg[k] == null || r.prev[k] == null) return '';
    const d = +(r.avg[k] - r.prev[k]).toFixed(1); if (!d) return '';
    const better = WB_REVERSED[k] || k === 'stress' ? d < 0 : d > 0;
    return `<i class="${better ? 'up' : 'down'}">${d > 0 ? '▲' : '▼'} ${wbNum(Math.abs(d))}</i>`;
  };
  const cell = (k, lbl) => `<div class="rv"><small>${esc(lbl)}</small><b>${r.avg && r.avg[k] != null ? wbNum(r.avg[k]) : '–'}</b>${delta(k)}</div>`;
  const habits = (r.habits || []).map(h => `<span>✓ ${esc(h.key === 'custom' && h.text ? h.text : T.habitShort[h.key])} ${h.done}/${h.target}</span>`).join('');
  const best = r.best_day ? T.rvBest(wbDate(r.best_day, { weekday: 'long' })) : '';
  const badges = (r.badges || []).map(b => `<img src="badges/${esc(b.id)}-small.png" alt="${esc(nameOf(b.name))}" title="${esc(nameOf(b.name))}">`).join('');
  return `<div class="wb-review o-review"><div class="h-k">${esc(T.rvK)} · ${esc(wbDate(r.week_start, { day: 'numeric', month: 'short' }))}–${esc(wbDate(r.week_end, { day: 'numeric', month: 'short' }))}</div>
    <h3>${esc(T.rvGoal(r.sessions, r.goal))} — ${esc(r.goal_met ? T.rvMet : T.rvBelow)}</h3>
    ${r.avg ? `<div class="rv-grid">${cell('sleep_quality', T.rvSleep)}${cell('energy', T.rvEnergy)}${cell('stress', T.rvStress)}</div>${r.prev ? `<div class="rv-sub">${esc(T.vsLast)}</div>` : ''}` : ''}
    ${habits ? `<div class="rv-line"><span class="rv-k">${esc(T.rvHabits)}</span>${habits}</div>` : ''}
    <div class="rv-line">${best ? `<span>★ ${esc(best)}</span>` : ''}<span>✎ ${esc(T.rvEntries(r.journal_entries || 0))}</span>${badges ? `<span class="rv-badges">${badges}</span>` : ''}</div>
    ${r.why ? `<div class="rv-why">${esc(T.whyBack(r.why))}</div>` : ''}
    ${opts.actions === false ? '' : `<div class="rv-actions"><button class="h-btn gold" onclick="wbReviewDone('keep')">${esc(T.keep)}</button><button class="h-btn ghost-dark" onclick="wbReviewDone('change')">${esc(T.changeGoal)}</button></div>`}</div>`;
}
function wbWeekStrip() {
  if (!W) return '';
  const T = wt();
  const col = v => (v ? ['#E8B4B8', '#E8C9B8', '#E6D5AA', '#D4BE86', '#C8A96E'][v - 1] : 'rgba(45,42,46,.08)');
  const bar = v => `<i style="background:${col(v)};height:${v ? 8 + v * 6 : 6}px"></i>`;
  const strip = (W.week_strip || []).map((d, i, a) => `<div class="wcol ${i === a.length - 1 ? 'today' : ''}"><div class="wbars">${bar(d.energy)}${bar(d.mood)}</div><span class="wses ${d.session ? 'on' : ''}"></span><small>${esc(wbDate(d.day, { weekday: 'short' }).slice(0, 2))}</small></div>`).join('');
  const habits = (W.habits_week || []).map(h => {
    const name = h.key === 'custom' && h.text ? h.text : T.habitShort[h.key];
    const tick = h.tickable ? `<button class="wb-tick ${h.ticked_today ? 'on' : ''}" onclick="wbTick('${h.key}', ${!h.ticked_today})">${esc(h.ticked_today ? T.doneTodayOn : T.doneToday)}</button>` : '';
    return `<div class="wb-habit"><span>${esc(name)} <b>${h.done}/${h.target}</b></span>${tick}</div>`;
  }).join('');
  return `<div class="h-card o-strip"><div class="h-k">${esc(T.stripK)}</div><div class="wstrip">${strip}</div>
    <div class="wb-legend"><span><i class="sq"></i>${esc(T.stripLegend)}</span><span><i class="ln"></i>${esc(T.stripSession)}</span></div>
    ${habits ? `<div class="wb-habits"><div class="h-k">${esc(T.habitsK)}</div>${habits}</div>` : ''}</div>`;
}
function wbTonight() {
  const p = W && W.sleep;
  if (!p) return '';
  const T = wt();
  const row = (cls, name, t, sub) => `<div class="target ${cls}"><b>${esc(t.bedtime)}</b><div><div>${esc(name)}</div><small>${esc(sub)}</small></div></div>`;
  return `<div class="h-card dark o-tonight"><div class="h-k">${esc(T.tonightK)}</div><h3 class="wb-h3">${esc(T.inBedBy(p.targets.full.bedtime))}</h3>
    <p class="wb-plan">${esc(wbPlanSentence())}</p>
    <div class="targets">${row('main', T.tFull, p.targets.full, T.tFullS(T.dur(p.targets.full.sleep_min), p.adjustment_min))}
      ${row('', T.tGood, p.targets.good, T.tGoodS(T.dur(p.targets.good.sleep_min), p.adjustment_min))}${row('', T.tMin, p.targets.minimum, T.tMinS(T.dur(p.targets.minimum.sleep_min)))}</div>
    <div class="wb-sleep-meta"><span>${esc(T.needLbl)} ${esc(T.dur(p.need_min))} · ${esc(p.need_source === 'personal' ? T.needOwn(p.need_nights) : T.needDefault)}</span><span>${esc(T.debtLbl)} ${esc(T.dur(p.debt_min))}</span></div>
    <div class="wb-sleep-meta"><span>${esc(T.wakeFrom(p.wake, T.days[p.wake_day] || ''))}</span></div>
    ${p.regularity_nudge && p.bedtime_median ? `<div class="wb-sleep-meta">${esc(T.regS(T.dur(p.bedtime_spread_min), p.bedtime_median))}</div>` : ''}
    ${p.doctor_hint ? `<div class="wb-doc">${esc(T.doctor)}</div>` : ''}</div>`;
}
function wbBreatheCard() {
  const T = wt();
  return `<div class="h-card wb-breathe-entry o-breathe"><span class="wb-dot"></span><div style="flex:1;min-width:0"><div class="h-k">${esc(T.breathe)}</div><b>${esc(T.breatheT)}</b><div class="wb-muted">${esc(T.breatheS)}</div></div>
    <button class="wb-round" onclick="wbOpenBreathe()" aria-label="${esc(T.breathe)}">→</button></div>`;
}
function wbPatternsCard() {
  const p = W && W.patterns;
  if (!p) return '';
  const T = wt();
  if (!p.unlocked) {
    return `<div class="h-card o-patterns"><div class="h-k">${esc(T.patK)}</div><p class="wb-muted" style="margin-top:6px">${esc(T.patLocked)}</p>
      <div class="wb-lockbar"><i style="width:${Math.min(100, p.checkins / 14 * 100)}%"></i></div><div class="wb-muted" style="margin-top:4px">${esc(T.patProg(p.checkins))}</div></div>`;
  }
  if (!p.items.length) return '';
  return `<div class="h-card o-patterns"><div class="h-k">${esc(T.patK)}<button onclick="go('progress/notes')">${esc(T.patAll)}</button></div>
    ${p.items.slice(0, 2).map(x => `<p class="wb-pat">${esc(wbPatternText(x))}${x.private ? ` <span class="wb-lock">${lockSvg}</span>` : ''}</p>`).join('')}</div>`;
}

// Monday review once per week; goal setup once for every member
function wbAutoPrompts() {
  if (!W || document.getElementById('wbOverlay')?.classList.contains('open')) return;
  // Shown once per member (stored on the server, so every device agrees)
  if (W.goal.needs_setup && !W.once.goal_setup_seen) {
    W.once.goal_setup_seen = true;
    sb.rpc('mark_once', { p_key: 'goal_setup' }).then(() => {}, () => {});
    wbOpenGoalSetup();
  }
}

// ── Overlay (full-screen sheet) ─────────────────────────────────────────
function wbSheet(html, cls = '') {
  let ov = document.getElementById('wbOverlay');
  if (!ov) {
    ov = document.createElement('div');
    ov.id = 'wbOverlay'; ov.className = 'wb-ov'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true');
    ov.innerHTML = '<div class="wb-sheet"></div>';
    document.body.appendChild(ov);
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && ov.classList.contains('open')) wbClose(); });
  }
  const sheet = ov.querySelector('.wb-sheet');
  sheet.className = `wb-sheet ${cls}`;
  sheet.innerHTML = html;
  ov.classList.add('open');
  document.body.style.overflow = 'hidden';
  // Focus the dialog itself (screen readers start at the top; no focus ring on a button)
  sheet.setAttribute('tabindex', '-1'); sheet.focus({ preventScroll: true });
}
function wbClose() {
  const ov = document.getElementById('wbOverlay');
  if (ov) ov.classList.remove('open');
  document.body.style.overflow = '';
  if (wbB.raf) { cancelAnimationFrame(wbB.raf); wbB.raf = null; }
}
const wbX = () => `<button class="wb-x" onclick="wbClose()" aria-label="${esc(wt().close)}">✕</button>`;

// ── Consent (check-in) ──────────────────────────────────────────────────
function wbPolicyHref() { return lang === 'en' ? 'policy.html' : `policy-${lang}.html`; }
function wbOpenConsent(after = 'checkin') {
  const T = wt();
  wbSheet(`${wbX()}<div class="wb-pad"><div class="h-k">${esc(T.consentK)}</div><h2>${esc(T.consentH)}</h2><p>${esc(T.consentP)}</p>
    <ul>${T.consentList.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
    <label class="wb-consent"><input type="checkbox" id="wbConsentBox" onchange="document.getElementById('wbConsentGo').disabled=!this.checked"><span>${esc(T.consentBox)} <a href="${wbPolicyHref()}" target="_blank" rel="noopener">${esc(T.policy)}</a></span></label>
    <div class="wb-actions"><button class="h-btn" id="wbConsentGo" disabled onclick="wbGiveConsent('${after}')">${esc(T.start)}</button><button class="h-btn ghost" onclick="wbClose()">${esc(T.notNow)}</button></div></div>`);
}
async function wbGiveConsent(after) {
  try { await wbRpc('set_health_consent', { p_purpose: 'checkin', p_given: true, p_lang: lang }); } catch (e) { console.error(e); return; }
  await loadWellbeing();
  if (typeof renderHome === 'function') renderHome();
  if (after === 'journal') { wbClose(); wbRenderJournal(); } else wbOpenCheckin();
}

// ── Check-in flow (one question per screen) ─────────────────────────────
let wbCi = { step: 0, v: {}, saving: false, ctx: null, err: '' };
function wbOpenCheckin() {
  if (!W || !W.consent.checkin) return wbOpenConsent();
  const today = W.checkin.today, pre = W.checkin.prefill;
  wbCi = { step: 0, saving: false, ctx: null, err: '',
    v: { sleep_quality: today?.sleep_quality, energy: today?.energy, stress: today?.stress, soreness: today?.soreness, mood: today?.mood,
         bed: toMin(today?.bedtime || pre.bedtime), wake: toMin(today?.wake || pre.wake) } };
  wbRenderFlow();
}
function wbRenderFlow() {
  const T = wt(), s = wbCi.step, v = wbCi.v;
  const dots = `<div class="fdots" aria-hidden="true">${[0, 1, 2, 3, 4, 5].map(i => `<i class="${i < s ? 'done' : i === s ? 'on' : ''}"></i>`).join('')}</div>`;
  const back = s > 0 && s < 5 ? `<button class="fback" onclick="wbCi.step--;wbRenderFlow()" aria-label="${esc(T.back)}">←</button>` : '<span class="fback ghost"></span>';
  const top = `<div class="ftop">${back}${dots}<button class="fback" onclick="wbClose()" aria-label="${esc(T.close)}">✕</button></div>`;
  if (s < 5) {
    const k = WB_QS[s];
    const pills = WB_ORDER[k].map(n => `<button class="fpill ${v[k] === n ? 'on' : ''}" onclick="wbPick('${k}',${n})"><span>${esc(T.scale[k][n - 1])}</span><span class="lv" aria-hidden="true">${[1, 2, 3, 4, 5].map(x => `<i class="${x <= n ? 'f' : ''} ${WB_REVERSED[k] ? 'r' : ''}"></i>`).join('')}</span></button>`).join('');
    const times = k === 'sleep_quality' ? `<div class="times">${wbTimeStep(T.bedLbl, 'bed')}${wbTimeStep(T.wakeLbl, 'wake')}</div>
      <div class="slept">${esc(T.inBed(T.dur((v.wake - v.bed + 1440) % 1440)))} · <span class="wb-muted">${esc(T.prefill)}</span></div>` : '';
    wbSheet(`<div class="flow">${top}<div class="h-k" style="margin-top:18px">${esc(T.ciQ(s + 1))}</div><h2 class="fq">${esc(T.q[k])}</h2>${times}
      <div class="fpills ${k === 'sleep_quality' ? 'compact' : ''}" role="radiogroup" aria-label="${esc(T.q[k])}">${pills}</div><div class="fhint">${esc(T.tapGo)}</div></div>`, 'full');
    return;
  }
  // end screen
  const ctx = wbCi.ctx;
  const sum = WB_QS.map(k => `<span><small>${esc(T.short[k])}</small><b>${esc(T.scale[k][v[k] - 1])}</b></span>`).join('')
    + `<span><small>${esc(T.inBedShort)}</small><b>${esc(T.dur((v.wake - v.bed + 1440) % 1440))}</b></span>`;
  // Decision: low energy + high stress → Breathe offer first, then the low-energy line
  const breathe = ctx && ctx.breathe ? `<div class="wb-nudge"><span class="wb-dot sm"></span><span style="flex:1">${esc(T.ctx.stress)}</span><button class="h-btn gold" onclick="wbOpenBreathe()">${esc(T.breathe)}</button></div>` : '';
  const line = ctx && ctx.rule !== 'stress' && ctx.rule !== 'warm' ? `<div class="wb-ctx">${esc(wbContextText(ctx))}</div>` : '';
  const why = ctx && ctx.show_why && W.goal.why ? `<div class="fwhy">${esc(T.whyBack(W.goal.why))}</div>` : '';
  const body = wbCi.saving ? `<p class="fwarm">${esc(T.saving)}</p>` : wbCi.err
    ? `<p class="fwarm" role="alert">${esc(T.saveErr)}</p><div class="wb-actions"><button class="h-btn" onclick="wbSaveCheckin()">${esc(T.save)}</button></div>`
    : `<p class="fwarm">${esc(T.endWarm)}</p><div class="fsum">${sum}</div>${breathe}${line}${why}`;
  wbSheet(`<div class="flow fend">${top}<div class="fend-dot" aria-hidden="true"></div><h2 class="fq" style="text-align:center">${esc(T.endH(_me?.member?.first_name || ''))}</h2>${body}
    <div class="fend-foot"><button class="wb-link" onclick="wbClose();wbAddNoteFromCheckin()">${esc(T.addNote)}</button><button class="h-btn" style="width:100%" onclick="wbClose()">${esc(T.done)}</button></div></div>`, 'full');
}
function wbTimeStep(lbl, key) {
  return `<div class="tstep"><small>${esc(lbl)}</small><div><button onclick="wbStepTime('${key}',-15)" aria-label="−15">−</button><b>${hhmm(wbCi.v[key])}</b><button onclick="wbStepTime('${key}',15)" aria-label="+15">+</button></div></div>`;
}
function wbStepTime(k, d) { wbCi.v[k] = (wbCi.v[k] + d + 1440) % 1440; wbRenderFlow(); }
function wbPick(k, n) {
  wbCi.v[k] = n;
  wbRenderFlow();
  setTimeout(() => { wbCi.step++; if (wbCi.step === 5) wbSaveCheckin(); else wbRenderFlow(); }, 240);
}
async function wbSaveCheckin() {
  const v = wbCi.v;
  wbCi.saving = true; wbCi.err = ''; wbRenderFlow();
  try {
    wbCi.ctx = await wbRpc('save_daily_checkin', { p_sleep_quality: v.sleep_quality, p_energy: v.energy, p_stress: v.stress, p_soreness: v.soreness,
      p_mood: v.mood, p_bedtime: hhmm(v.bed), p_wake: hhmm(v.wake) });
  } catch (e) { console.error('Check-in save failed:', e.message); wbCi.err = e.message; }
  wbCi.saving = false; wbRenderFlow();
  if (!wbCi.err) wbRefresh();
}
function wbAddNoteFromCheckin() { lsSet('twb_journal_add', '1'); go('progress/notes'); }

// ── Goal setup (4 steps) ────────────────────────────────────────────────
let wbG = null;
function wbOpenGoalSetup() {
  const g = W ? W.goal : { sessions: 2, focus: [], habits: [], why: '', hard: [] };
  wbG = { step: 1, sessions: g.sessions || 2, focus: [...(g.focus || [])], habits: (g.habits || []).map(h => h.key), custom: (g.habits || []).find(h => h.key === 'custom')?.text || '',
          why: g.why || '', hard: [...(g.hard || [])], done: false };
  wbRenderGoal();
}
function wbToggle(arr, k, max) { const i = arr.indexOf(k); if (i >= 0) arr.splice(i, 1); else if (arr.length < max) arr.push(k); }
function wbRenderGoal() {
  const T = wt(), g = wbG;
  const steps = `<div class="steps">${[1, 2, 3, 4].map(i => `<i class="${i <= g.step ? 'on' : ''}"></i>`).join('')}</div>`;
  if (g.done) {
    wbSheet(`${wbX()}<div class="wb-pad center"><div class="fend-dot"></div><h2>${esc(T.doneGoals)}</h2><p>${T.goalLine(g.sessions, esc(g.focus.map(k => T.focus[k]).join(', ')))}</p>
      ${g.why ? `<p><i>“${esc(g.why)}”</i></p>` : ''}<div class="wb-actions"><button class="h-btn" onclick="wbClose()">${esc(T.done)}</button></div></div>`);
    return;
  }
  let body = '';
  if (g.step === 1) body = `<h2>${esc(T.s1H)}</h2><p>${esc(T.s1P)}</p><div class="big-choices">${[1, 2, 3, 4].map(n => `<button class="${g.sessions === n ? 'on' : ''}" onclick="wbG.sessions=${n};wbRenderGoal()">${n}</button>`).join('')}</div>`;
  if (g.step === 2) body = `<h2>${esc(T.s2H)}</h2><p>${esc(T.s2Pick(g.focus.length))}</p><div class="wb-focus">${Object.keys(T.focus).map(k => `<button class="${g.focus.includes(k) ? 'on' : ''}" ${!g.focus.includes(k) && g.focus.length >= 3 ? 'disabled' : ''} aria-pressed="${g.focus.includes(k)}" onclick="wbToggle(wbG.focus,'${k}',3);wbRenderGoal()">${esc(T.focus[k])}</button>`).join('')}</div>`;
  if (g.step === 3) body = `<h2>${esc(T.s3H)}</h2><p>${esc(T.s3P)}</p><div class="wb-habit-list">${Object.keys(T.habits).map(k => `<button class="${g.habits.includes(k) ? 'on' : ''}" ${!g.habits.includes(k) && g.habits.length >= 2 ? 'disabled' : ''} aria-pressed="${g.habits.includes(k)}" onclick="wbToggle(wbG.habits,'${k}',2);wbRenderGoal()"><span class="tickbox">${g.habits.includes(k) ? '✓' : ''}</span>${esc(T.habits[k])}</button>`).join('')}</div>
    ${g.habits.includes('custom') ? `<input class="wb-input" maxlength="60" placeholder="${esc(T.customPh)}" value="${esc(g.custom)}" oninput="wbG.custom=this.value">` : ''}`;
  if (g.step === 4) body = `<h2>${esc(T.s4H)}</h2><p>${esc(T.s4P)}</p><input class="wb-input" maxlength="120" placeholder="${esc(T.s4Ph)}" value="${esc(g.why)}" oninput="wbG.why=this.value">
    <div class="h-k" style="margin-top:20px">${esc(T.hardH)}</div><p>${esc(T.hardP)}</p><div class="wb-chips">${Object.keys(T.hard).map(k => `<button class="${g.hard.includes(k) ? 'on' : ''}" aria-pressed="${g.hard.includes(k)}" onclick="wbToggle(wbG.hard,'${k}',5);wbRenderGoal()">${esc(T.hard[k])}</button>`).join('')}</div>`;
  const next = g.step < 4 ? `<button class="h-btn" ${g.step === 2 && !g.focus.length ? 'disabled' : ''} onclick="wbG.step++;wbRenderGoal()">${esc(T.next)}</button>` : `<button class="h-btn" onclick="wbSaveGoal()">${esc(T.finish)}</button>`;
  wbSheet(`${wbX()}<div class="wb-pad"><div class="h-k">${esc(T.setupK)} · ${esc(T.stepOf(g.step))}</div><div style="margin:10px 0 6px">${steps}</div>${body}
    <div class="wb-actions">${next}${g.step >= 3 ? `<button class="h-btn ghost" onclick="${g.step === 3 ? 'wbG.habits=[];wbG.step++;wbRenderGoal()' : 'wbG.why=\'\';wbG.hard=[];wbSaveGoal()'}">${esc(T.skip)}</button>` : ''}
    ${g.step > 1 ? `<button class="wb-link" onclick="wbG.step--;wbRenderGoal()">${esc(T.back)}</button>` : `<button class="wb-link" onclick="wbClose()">${esc(T.later)}</button>`}</div></div>`);
}
async function wbSaveGoal() {
  const g = wbG;
  const habits = g.habits.map(k => (k === 'custom' ? { key: 'custom', text: g.custom } : { key: k }));
  try {
    await wbRpc('set_member_goal', { p_sessions: g.sessions, p_focus: g.focus, p_habits: habits, p_why: g.why || null, p_hard: g.hard });
  } catch (e) { console.error('Goal save failed:', e.message); return; }
  g.done = true; wbRenderGoal();
  await loadHome();
}
async function wbTick(habit, done) { try { await wbRpc('tick_habit', { p_habit: habit, p_done: done }); } catch (e) { console.error(e); } wbRefresh(); }
async function wbReviewDone(action) {
  try { await wbRpc('review_done', { p_action: action }); } catch (e) { console.error(e); }
  if (action === 'change') wbOpenGoalSetup();
  wbRefresh();
}
async function wbOpenLastReview() {
  const T = wt();
  let r = null;
  try { r = await wbRpc('api_weekly_review', { p_week_start: null }); } catch (e) { console.error(e); return; }
  wbSheet(`${wbX()}<div class="wb-pad">${wbReviewCard(r, { actions: false })}<div class="wb-actions"><button class="h-btn ghost" onclick="wbClose();wbOpenGoalSetup()">${esc(T.changeGoal)}</button></div></div>`);
}

// ── Breathe ──────────────────────────────────────────────────────────────
const WB_TECH = {
  sigh: { mins: [1, 3, 5], phases: [['in', 2.5, .78], ['in2', 1, 1], ['out', 6, .4]] },
  resonance: { mins: [3, 5], phases: [['in', 5.5, 1], ['out', 5.5, .4]] },
  long: { mins: [2, 4], phases: [['in', 4, 1], ['out', 6, .4]] },
};
const wbB = { tech: 'sigh', min: 3, raf: null };
function wbOpenBreathe() {
  const T = wt();
  wbSheet(`<div class="breathe"><button class="wb-x light" onclick="wbClose()" aria-label="${esc(T.close)}">✕</button><div class="h-k">${esc(T.breathe)}</div><h2>${esc(T.bH)}</h2>
    <div class="b-opts">${Object.keys(WB_TECH).map(k => `<button class="b-opt ${wbB.tech === k ? 'on' : ''}" onclick="wbB.tech='${k}';wbB.min=WB_TECH['${k}'].mins[Math.min(1,WB_TECH['${k}'].mins.length-1)];wbOpenBreathe()"><b>${esc(T.bTech[k][0])}</b><small>${esc(T.bTech[k][1])}</small>
      ${wbB.tech === k ? `<span class="b-mins">${WB_TECH[k].mins.map(m => `<span role="button" tabindex="0" class="${wbB.min === m ? 'on' : ''}" onclick="event.stopPropagation();wbB.min=${m};wbOpenBreathe()">${m} ${esc(T.min)}</span>`).join('')}</span>` : ''}</button>`).join('')}</div>
    <div class="b-foot"><button class="h-btn gold" onclick="wbStartBreathe()">${esc(T.bStart)}</button><div class="b-safe">${esc(T.bSafe)}</div>${wbB.tech === 'sigh' ? `<div class="b-src">${esc(T.bSrc)}</div>` : ''}</div></div>`, 'full dark');
}
function wbStartBreathe() {
  const T = wt();
  wbSheet(`<div class="breathe"><button class="wb-x light" onclick="wbStopBreathe()" aria-label="${esc(T.close)}">✕</button><div class="h-k">${esc(T.bTech[wbB.tech][0])}</div>
    <div class="b-stage"><div class="b-ring"><div class="b-circle" id="wbCircle"></div><div class="b-word" id="wbWord" aria-live="polite"></div></div></div>
    <div class="b-time" id="wbTime"></div><div class="b-safe">${esc(T.bSafe)}</div></div>`, 'full dark');
  const phases = WB_TECH[wbB.tech].phases, cycle = phases.reduce((a, p) => a + p[1], 0), total = wbB.min * 60, t0 = performance.now();
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let lastWord = '';
  wbB.started = t0; wbB.total = total;
  const tick = now => {
    const el = (now - t0) / 1000;
    if (el >= total) return wbFinishBreathe(total);
    let c = el % cycle, i = 0, from = .4;
    while (c > phases[i][1]) { c -= phases[i][1]; from = phases[i][2]; i++; }
    const [kind, dur, to] = phases[i], p = c / dur, ease = .5 - Math.cos(Math.PI * p) / 2;
    const scale = i === 0 ? .4 + (to - .4) * ease : from + (to - from) * ease;
    const circle = document.getElementById('wbCircle');
    if (!circle) return;
    circle.style.transform = reduced ? 'scale(.8)' : `scale(${scale})`;
    circle.style.opacity = reduced ? (kind === 'out' ? .55 : 1) : 1;
    const word = kind === 'in' ? T.bIn : kind === 'in2' ? T.bIn2 : T.bOut;
    if (word !== lastWord) {
      lastWord = word;
      const sub = wbB.tech === 'sigh' ? (kind === 'out' ? T.bMouth : T.bNose) : '';
      document.getElementById('wbWord').innerHTML = `${esc(word)}${sub ? `<small>${esc(sub)}</small>` : ''}`;
    }
    const left = Math.ceil(total - el);
    document.getElementById('wbTime').textContent = T.bLeft(Math.floor(left / 60), left % 60);
    wbB.raf = requestAnimationFrame(tick);
  };
  wbB.raf = requestAnimationFrame(tick);
}
async function wbFinishBreathe(seconds) {
  const T = wt();
  if (wbB.raf) cancelAnimationFrame(wbB.raf); wbB.raf = null;
  wbSheet(`<div class="breathe" style="justify-content:center;text-align:center"><span class="wb-dot big"></span><h2>${esc(T.bDone)}</h2>
    <div class="b-time">${esc(T.bDoneS(Math.round(seconds / 60)))}</div><button class="h-btn ghost-dark" style="margin-top:22px" onclick="wbClose()">${esc(T.close)}</button></div>`, 'full dark');
  try { await wbRpc('log_breathing', { p_technique: wbB.tech, p_seconds: Math.round(seconds) }); } catch (e) { console.error('Breathing log failed:', e.message); }
  wbRefresh();
}
function wbStopBreathe() {
  const el = wbB.started ? (performance.now() - wbB.started) / 1000 : 0;
  if (wbB.raf) cancelAnimationFrame(wbB.raf); wbB.raf = null;
  if (el >= wbB.total * 0.8) return wbFinishBreathe(Math.round(el));   // ≥ 80 % counts
  wbClose();
}

// ── Journal (Progress → Journal; replaces "Notes & body") ────────────────
let wbJournal = null, wbAddOpen = false;
function wbOldNotes() { try { return JSON.parse(lsGet(uidKey('twb_notes_')) || '[]'); } catch (e) { return []; } }
async function wbRenderJournal() {
  const host = document.getElementById('hostNotes');
  if (!host) return;
  const T = wt();
  if (lsGet('twb_journal_add')) { wbAddOpen = true; try { localStorage.removeItem('twb_journal_add'); } catch (e) { /* ignore */ } }
  try { wbJournal = await wbRpc('api_journal', { p_days: 60 }); } catch (e) { console.error(e); host.innerHTML = `<p class="wb-muted">${esc(ht().loadError)}</p>`; return; }
  const j = wbJournal;
  if (!j.consent) {
    host.innerHTML = `<div class="wb-journal"><p class="wb-muted" style="margin:6px 0 14px">${esc(T.journalConsent)}</p><button class="h-btn" onclick="wbOpenConsent('journal')">${esc(T.setUp)}</button>
      ${j.weekly.length ? wbWeeklyRows(j.weekly) : ''}</div>`;
    return;
  }
  const old = wbOldNotes(), oldPending = old.length && W && !W.once.notes_import_done;
  const imp = oldPending ? `<div class="wb-import"><span>${esc(T.importP(old.length))}</span><span class="wb-imp-actions"><button class="h-btn" onclick="wbImportNotes()">${esc(T.importBtn)}</button><button class="wb-link" onclick="wbSkipNotesImport()">${esc(T.skipImp)}</button></span></div>` : '';
  const review = `<button class="wb-row-link" onclick="wbOpenLastReview()">${esc(T.lastReview)} <span>›</span></button>`;
  const p = W && W.patterns;
  const pats = p ? (p.unlocked ? (p.items.length ? `<div class="wb-sec"><div class="h-k">${esc(T.patK)}</div>${p.items.map(x => `<div class="wb-pat-row"><p>${esc(wbPatternText(x))}${x.private ? ` <span class="wb-lock">${lockSvg}</span>` : ''}</p>
        <small>${esc(x.key.startsWith('cycle_') ? T.basedOnAvg(x.n_a, x.n_b) : T.basedOn(x.n_a, x.n_b))}${x.private ? ' · ' + esc(T.onlyYou) : ''}</small></div>`).join('')}<p class="wb-muted">${esc(T.patFoot)}</p></div>` : '')
    : `<div class="wb-sec"><div class="h-k">${esc(T.patK)}</div><p class="wb-muted">${esc(T.patLocked)} ${esc(T.patProg(p.checkins))}</p><div class="wb-lockbar"><i style="width:${Math.min(100, p.checkins / 14 * 100)}%"></i></div></div>`) : '';
  const add = wbAddOpen ? `<div class="wb-add"><textarea id="wbNoteText" class="wb-input" rows="3" maxlength="4000" placeholder="${esc(T.notePh)}"></textarea>
      <label class="wb-share"><span>${esc(T.shareLbl)}</span><input type="checkbox" id="wbNoteShare" class="wb-switch"></label>
      <div class="wb-actions row"><button class="h-btn" onclick="wbSaveNote()">${esc(T.saveNote)}</button><button class="wb-link" onclick="wbAddOpen=false;wbRenderJournal()">${esc(T.cancel)}</button></div></div>`
    : `<button class="wb-link" onclick="wbAddOpen=true;wbRenderJournal()">${esc(T.addNoteBtn)}</button>`;
  const days = j.days.map(d => wbDayRow(d)).join('');
  host.innerHTML = `<div class="wb-journal">${imp}${review}<div class="wb-sec"><div class="h-k">${esc(T.trendK)}</div>${wbTrendSvg(j.trend)}
      <div class="wb-legend"><span><i style="background:#C8A96E"></i>${esc(T.short.sleep_quality)}</span><span><i style="background:#8FA382"></i>${esc(T.short.energy)}</span><span><i style="background:#C1848B"></i>${esc(T.short.stress)}</span></div></div>
    ${pats}<div class="wb-sec"><div class="h-k">${esc(T.jK)}</div>${add}${days || `<p class="wb-muted" style="margin-top:10px">${esc(T.noEntries)}</p>`}${j.weekly.length ? wbWeeklyRows(j.weekly) : ''}</div></div>`;
  if (wbAddOpen) document.getElementById('wbNoteText')?.focus();
}
function wbTrendSvg(trend) {
  const w = 520, h = 120, n = trend.length;
  const series = [['sleep_quality', '#C8A96E'], ['energy', '#8FA382'], ['stress', '#C1848B']];
  const pts = k => trend.map((e, i) => {
    if (e[k] == null) return null;
    const win = trend.slice(Math.max(0, i - 2), i + 1).filter(x => x[k] != null), v = win.reduce((a, x) => a + x[k], 0) / win.length;
    return [8 + i * (w - 16) / Math.max(1, n - 1), 8 + (h - 16) * (1 - (v - 1) / 4)];
  }).filter(Boolean);
  const path = arr => arr.map((p, i) => (i ? `C${((arr[i - 1][0] + p[0]) / 2).toFixed(1)},${arr[i - 1][1].toFixed(1)} ${((arr[i - 1][0] + p[0]) / 2).toFixed(1)},${p[1].toFixed(1)} ${p[0].toFixed(1)},${p[1].toFixed(1)}` : `M${p[0].toFixed(1)},${p[1].toFixed(1)}`)).join(' ');
  const grid = [1, 3, 5].map(v => `<line x1="8" x2="${w - 8}" y1="${8 + (h - 16) * (1 - (v - 1) / 4)}" y2="${8 + (h - 16) * (1 - (v - 1) / 4)}" stroke="rgba(45,42,46,.07)"/>`).join('');
  return `<svg class="wb-trend" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" role="img" aria-label="${esc(wt().trendK)}">${grid}${series.map(([k, c]) => { const a = pts(k); return a.length > 1 ? `<path d="${path(a)}" fill="none" stroke="${c}" stroke-width="2" stroke-linecap="round" vector-effect="non-scaling-stroke"/>` : ''; }).join('')}</svg>`;
}
function wbDayRow(d) {
  const T = wt(), v = d.values;
  const mini = k => `<div class="mini ${WB_REVERSED[k] ? 'rev' : ''}"><small>${esc(T.short[k])} ${v[k]}</small><div class="dots">${[1, 2, 3, 4, 5].map(n => `<i class="${n <= v[k] ? 'f' : ''}"></i>`).join('')}</div></div>`;
  const notes = d.notes.map(n => `<div class="jnote">${esc(n.body)}<div class="jnote-foot"><span>${n.shared ? '↗ ' + esc(T.shared) : lockSvg + ' ' + esc(T.private)}</span>
      <span><label class="wb-mini-switch" title="${esc(T.shareLbl)}"><input type="checkbox" class="wb-switch sm" ${n.shared ? 'checked' : ''} onchange="wbShareNote('${n.id}',this.checked)" aria-label="${esc(T.shareLbl)}"></label>
      <button class="wb-link sm" onclick="wbDeleteNote('${n.id}')">${esc(T.deleteNote)}</button></span></div></div>`).join('');
  return `<div class="day"><div class="day-h"><b>${esc(wbDate(d.day, { weekday: 'short', day: 'numeric', month: 'short' }))}</b>${v && v.sleep_minutes ? `<span>${esc(T.dur(v.sleep_minutes))}</span>` : ''}</div>
    ${v ? `<div class="minis">${WB_QS.map(mini).join('')}</div>` : ''}${notes}</div>`;
}
function wbWeeklyRows(list) {
  const T = wt();
  return list.map(w => `<div class="day"><div class="day-h"><b>${esc(w.week)}</b><span class="wb-tag">${esc(T.weekly)}</span></div>
    <div class="minis" style="grid-template-columns:repeat(3,1fr)">${[['energy', w.energy], ['soreness', w.soreness], ['mood', w.mood]].map(([k, x]) => x == null ? '' : `<div class="mini ${WB_REVERSED[k] ? 'rev' : ''}"><small>${esc(T.short[k])} ${x}</small><div class="dots">${[1, 2, 3, 4, 5].map(n => `<i class="${n <= x ? 'f' : ''}"></i>`).join('')}</div></div>`).join('')}</div></div>`).join('');
}
async function wbSaveNote() {
  const text = document.getElementById('wbNoteText')?.value.trim();
  if (!text) return;
  try { await wbRpc('save_journal_note', { p_body: text, p_shared: document.getElementById('wbNoteShare')?.checked || false }); } catch (e) { console.error(e); return; }
  wbAddOpen = false; wbRenderJournal(); wbRefresh();
}
async function wbShareNote(id, on) { try { await wbRpc('set_note_shared', { p_id: id, p_shared: on }); } catch (e) { console.error(e); } wbRenderJournal(); }
async function wbDeleteNote(id) { if (!confirm(wt().deleteNoteQ)) return; try { await wbRpc('delete_journal_note', { p_id: id }); } catch (e) { console.error(e); } wbRenderJournal(); }
async function wbImportNotes() {
  const old = wbOldNotes().map(n => ({ text: n.text, date: n.date }));
  try {
    const n = await wbRpc('import_journal_notes', { p_notes: old });   // also marks the offer as answered
    if (W) W.once.notes_import_done = true;
    alert(wt().imported(n));
  } catch (e) { console.error(e); return; }
  wbRenderJournal();
}
async function wbSkipNotesImport() {
  try { await wbRpc('mark_once', { p_key: 'notes_import' }); } catch (e) { console.error(e); }
  if (W) W.once.notes_import_done = true;
  wbRenderJournal();
}

// ── Cycle (Progress → Cycle, member only) ────────────────────────────────
const WB_PH_COL = { menstrual: '#C1848B', follicular: '#E6D5AA', ovulation: '#9B6B6F', luteal: '#D4A89A' };
let wbCycle = null, wbHc = null;
function wbOpenCycleConsent() {
  const T = wt();
  wbHc = null;
  const render = () => wbSheet(`${wbX()}<div class="wb-pad"><div class="h-k">${esc(T.cConsentK)}</div><h2>${esc(T.cConsentH)}</h2><p>${esc(T.cConsentP)}</p>
    <ul>${T.cConsentList.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
    <label class="wb-consent"><input type="checkbox" id="wbCyBox" ${wbCyTicked ? 'checked' : ''} onchange="wbCyTicked=this.checked;wbCyRender()"><span>${esc(T.cConsentBox)} <a href="${wbPolicyHref()}" target="_blank" rel="noopener">${esc(T.policy)}</a></span></label>
    <div style="margin-top:14px">${esc(T.hcQ)}</div><div class="wb-yn"><button class="${wbHc === true ? 'on' : ''}" onclick="wbHc=true;wbCyRender()">${esc(T.yes)}</button><button class="${wbHc === false ? 'on' : ''}" onclick="wbHc=false;wbCyRender()">${esc(T.no)}</button></div>
    <p class="wb-muted">${esc(T.hcNote)}</p>
    <div class="wb-actions"><button class="h-btn" ${wbCyTicked && wbHc !== null ? '' : 'disabled'} onclick="wbGiveCycleConsent()">${esc(T.cStart)}</button><button class="h-btn ghost" onclick="wbClose()">${esc(T.notNow)}</button></div></div>`);
  wbCyRender = render; wbCyTicked = false; render();
}
let wbCyRender = () => {}, wbCyTicked = false;
async function wbGiveCycleConsent() {
  try {
    await wbRpc('set_health_consent', { p_purpose: 'cycle', p_given: true, p_lang: lang });
    await wbRpc('set_cycle_settings', { p_hormonal: wbHc });
  } catch (e) { console.error(e); return; }
  // One-time import of the old browser tracker (start date only)
  let old = null; try { old = JSON.parse(lsGet(uidKey('twb_cycle_')) || 'null'); } catch (e) { old = null; }
  const T = wt();
  if (old && old.startDate && W && !W.once.cycle_import_done) {
    wbSheet(`${wbX()}<div class="wb-pad"><div class="h-k">${esc(T.cConsentK)}</div><p style="margin-top:10px">${esc(T.impCycle(wbDate(old.startDate)))}</p>
      <div class="wb-actions"><button class="h-btn" onclick="wbImportCycle('${esc(old.startDate)}')">${esc(T.impBtn)}</button><button class="h-btn ghost" onclick="wbSkipCycleImport()">${esc(T.skipImp)}</button></div></div>`);
  } else { wbClose(); }
  await loadWellbeing(); renderHome(); if (window.MemberShell) wbSyncTabs();
}
async function wbImportCycle(day) { try { await wbRpc('import_cycle_start', { p_day: day }); } catch (e) { console.error(e); } wbClose(); wbRefresh(); }
async function wbSkipCycleImport() { try { await wbRpc('mark_once', { p_key: 'cycle_import' }); } catch (e) { console.error(e); } wbClose(); wbRefresh(); }
async function wbRenderCycle() {
  const host = document.getElementById('hostCycle');
  if (!host) return;
  const T = wt();
  try { wbCycle = await wbRpc('api_cycle', {}); } catch (e) { console.error(e); return; }
  if (!wbCycle.consent) { host.innerHTML = `<p class="wb-muted">${esc(T.pCycleOff)}</p><button class="h-btn" onclick="wbOpenCycleConsent()">${esc(T.turnOn)}</button>`; return; }
  const c = wbCycle.state;
  let head = '', strip = '', next = '';
  if (!c.has_periods) {
    head = `<p class="wb-muted">${esc(T.noPeriods)}</p>`;
  } else {
    const title = c.hormonal_contraception ? T.chipHormonal(c.day) : c.irregular ? `${T.chipDay(c.day)} · ${T.irregular}` : c.phase_estimate ? T.chipPhase(c.day, T.phases[c.phase_estimate]) : T.chipDay(c.day);
    head = `<h3 class="wb-h3 light">${esc(title)}</h3>`;
    const len = Math.max(c.length || 28, c.day);
    const phased = !c.hormonal_contraception && !c.irregular && c.phase_estimate !== undefined;
    const ov = c.length ? c.length - 14 : 14;
    const phaseOf = d => (d <= (c.period_days || 5) ? 'menstrual' : !phased ? null : d >= ov - 2 && d <= ov + 2 ? 'ovulation' : d < ov - 2 ? 'follicular' : 'luteal');
    strip = `<div class="cyc-strip" style="grid-template-columns:repeat(${len},1fr)" aria-hidden="true">${Array.from({ length: len }, (_, i) => { const ph = phaseOf(i + 1);
      return `<i class="${i + 1 === c.day ? 'today' : ''} ${ph && ph !== 'menstrual' ? 'est' : ''}" style="background-color:${ph ? WB_PH_COL[ph] : 'rgba(45,42,46,.08)'}"></i>`; }).join('')}</div>
      <div class="wb-legend">${(phased ? ['menstrual', 'follicular', 'ovulation', 'luteal'] : ['menstrual']).map(k => `<span><i style="background:${WB_PH_COL[k]}"></i>${esc(T.legend[k])}</span>`).join('')}</div>`;
    next = c.hormonal_contraception ? `<p class="wb-muted" style="margin-top:10px">${esc(T.hormonalP)}</p>`
      : c.next_from ? `<div class="cyc-next"><span>${esc(T.nextK)}</span><b>${esc(wbDate(c.next_from, { day: 'numeric', month: 'short' }))} – ${esc(wbDate(c.next_to, { day: 'numeric', month: 'short' }))}</b></div>
        <div class="wb-muted">${esc(c.irregular ? T.nextIrr : c.default_length ? T.nextNew : T.avgLen(wbNum(c.mean_length), c.cycles_counted))}</div>` : '';
  }
  const pats = (wbCycle.patterns || []).length ? wbCycle.patterns.map(x => `<div class="wb-pat-row"><p>${esc(wbPatternText(x))}</p><small>${esc(T.basedOnAvg(x.n_a, x.n_b))}</small></div>`).join('')
    : `<p class="wb-muted">${esc(c.cycles_counted >= 2 ? T.cycPatNone : T.cycPatWait)}</p>`;
  host.innerHTML = `<div class="wb-cycle"><div class="wb-sec">${head}${strip}${next}
      <div class="wb-actions row"><button class="h-btn" onclick="wbLogPeriod('start')">${esc(T.started)}</button><button class="h-btn ghost" onclick="wbLogPeriod('end')" ${c.has_periods ? '' : 'disabled'}>${esc(T.ended)}</button><button class="h-btn ghost" onclick="wbOpenSymptoms()">${esc(T.symptomsBtn)}</button></div>
      <div class="wb-only">${lockSvg} ${esc(T.onlyYou)}</div><div class="wb-nottool">${esc(T.notTool)}</div></div>
    <div class="wb-sec"><div class="h-k">${esc(T.cycPatK)}</div>${pats}</div></div>`;
}
async function wbLogPeriod(action) { try { await wbRpc('log_period', { p_action: action, p_day: null }); } catch (e) { console.error(e); } wbRenderCycle(); wbRefresh(); }
let wbSymp = null;
function wbOpenSymptoms() {
  const T = wt(), cur = wbCycle?.symptoms_today;
  if (!wbSymp) wbSymp = { list: [...(cur?.symptoms || [])], other: cur?.other || '' };
  wbSheet(`${wbX()}<div class="wb-pad"><div class="h-k">${esc(T.cycK)}</div><h2>${esc(T.logH)}</h2><p>${esc(wbDate(W?.today || new Date().toISOString(), { weekday: 'long', day: 'numeric', month: 'long' }))}</p>
    <div class="h-k" style="margin-top:16px">${esc(T.symptomsBtn)}</div><div class="wb-chips">${Object.keys(T.symptoms).map(k => `<button class="${wbSymp.list.includes(k) ? 'on' : ''}" aria-pressed="${wbSymp.list.includes(k)}" onclick="wbToggle(wbSymp.list,'${k}',6);wbOpenSymptoms()">${esc(T.symptoms[k])}</button>`).join('')}</div>
    ${wbSymp.list.includes('other') ? `<input class="wb-input" maxlength="200" placeholder="${esc(T.otherPh)}" value="${esc(wbSymp.other)}" oninput="wbSymp.other=this.value">` : ''}
    <div class="wb-only">${lockSvg} ${esc(T.onlyYou)}</div>
    <div class="wb-actions"><button class="h-btn" onclick="wbSaveSymptoms()">${esc(T.save)}</button></div></div>`);
}
async function wbSaveSymptoms() {
  try { await wbRpc('log_symptoms', { p_symptoms: wbSymp.list, p_other: wbSymp.list.includes('other') ? wbSymp.other : null, p_day: null }); } catch (e) { console.error(e); return; }
  wbSymp = null; wbClose(); wbRenderCycle();
}

// ── Profile cards ────────────────────────────────────────────────────────
async function wbRenderProfile() {
  const host = document.getElementById('wbProfile');
  if (!host) return;
  if (!W) { host.innerHTML = ''; return; }
  const T = wt(), g = W.goal;
  const since = p => { const at = W.consent[`${p}_since`]; return at ? wbDate(String(at).slice(0, 10), { day: 'numeric', month: 'long', year: 'numeric' }) : ''; };
  const wake = W.wake_times || {};
  const goals = `<div class="vcard"><div class="vcard-k">${esc(T.pGoalsK)}</div><p class="vnote">${T.goalLine(g.sessions, esc((g.focus || []).map(k => T.focus[k]).join(', ')))}</p>
    ${(g.habits || []).length ? `<p class="vnote">${(g.habits || []).map(h => esc(h.key === 'custom' && h.text ? h.text : T.habits[h.key])).join(' · ')}</p>` : ''}${g.why ? `<p class="vnote"><i>“${esc(g.why)}”</i></p>` : ''}
    <div class="vlist"><button type="button" onclick="wbOpenGoalSetup()"><span>${esc(T.changeGoal)}</span><span class="go">›</span></button></div></div>`;
  const ci = W.consent.checkin
    ? `<div class="vlist"><div class="vrow-static">✓ ${esc(T.pConsentOn(since('checkin') || ''))}</div>
        <button type="button" onclick="wbExport('json')"><span>${esc(T.pExportJ)}</span><span class="go">↓</span></button>
        <button type="button" onclick="wbExport('csv')"><span>${esc(T.pExportC)}</span><span class="go">↓</span></button>
        <button type="button" class="danger" onclick="wbConfirmDelete('checkin')"><div><span>${esc(T.pDelete)}</span><small>${esc(T.pDeleteS)}</small></div><span class="go">›</span></button>
        <button type="button" onclick="wbWithdraw('checkin')"><span>${esc(T.pWithdraw)}</span><span class="go">›</span></button></div>`
    : `<p class="vnote">${esc(T.pConsentOff)}</p><div class="vlist"><button type="button" onclick="wbOpenConsent()"><span>${esc(T.turnOn)}</span><span class="go">›</span></button>
        <button type="button" onclick="wbExport('json')"><span>${esc(T.pExportJ)}</span><span class="go">↓</span></button></div>`;
  const cy = W.consent.cycle
    ? `<p class="vnote">${esc(T.pCycleOn(since('cycle') || ''))}</p><div class="vlist">
        <label class="vswitch"><span>${esc(T.hcSetting)}</span><input type="checkbox" ${W.cycle?.hormonal_contraception ? 'checked' : ''} onchange="wbSetHc(this.checked)"></label>
        <button type="button" class="danger" onclick="wbConfirmDelete('cycle')"><span>${esc(T.pCycleDelete)}</span><span class="go">›</span></button>
        <button type="button" onclick="wbWithdraw('cycle')"><span>${esc(T.pWithdraw)}</span><span class="go">›</span></button></div>`
    : `<p class="vnote">${esc(T.pCycleOff)}</p><div class="vlist"><button type="button" onclick="wbOpenCycleConsent()"><span>${esc(T.turnOn)}</span><span class="go">›</span></button></div>`;
  host.innerHTML = `${goals}
    <div class="vcard"><div class="vcard-k">${esc(T.pDataK)}</div>${ci}</div>
    <div class="vcard"><div class="vcard-k">${esc(T.pCycleK)}</div>${cy}</div>
    <div class="vcard"><div class="vcard-k">${esc(T.pWakeK)}</div><p class="vnote">${esc(T.pWakeS)}</p>
      <div class="wb-wake">${WB_DOW.map(d => `<label><span>${esc(T.days[d])}</span><input type="time" step="300" id="wbWake_${d}" value="${esc(wake[d] || '')}"></label>`).join('')}</div>
      <div class="wb-actions row"><button class="h-btn" onclick="wbSaveWake(this)">${esc(T.save)}</button></div></div>`;
}
async function wbSaveWake(btn) {
  const times = {};
  WB_DOW.forEach(d => { const v = document.getElementById(`wbWake_${d}`)?.value; if (v) times[d] = v.slice(0, 5); });
  try { await wbRpc('set_wake_times', { p_times: times }); btn.textContent = wt().savedOk; setTimeout(() => { btn.textContent = wt().save; }, 2000); } catch (e) { console.error(e); }
  wbRefresh();
}
async function wbSetHc(on) { try { await wbRpc('set_cycle_settings', { p_hormonal: on }); } catch (e) { console.error(e); } wbRefresh(); }
function wbConfirmDelete(scope) {
  const T = wt();
  wbSheet(`${wbX()}<div class="wb-pad"><h2>${esc(scope === 'cycle' ? T.pCycleDelete : T.pDelete)}</h2><p>${esc(scope === 'cycle' ? T.pCycleDeleteQ : T.deleteQ)}</p>
    <div class="wb-actions"><button class="h-btn danger" onclick="wbDelete('${scope}')">${esc(T.deleteBtn)}</button><button class="h-btn ghost" onclick="wbClose()">${esc(T.cancel)}</button></div></div>`);
}
async function wbDelete(scope) { try { await wbRpc('delete_my_health_data', { p_scope: scope }); } catch (e) { console.error(e); return; } wbClose(); await wbRefresh(); wbRenderProfile(); }
function wbWithdraw(purpose) {
  const T = wt();
  wbSheet(`${wbX()}<div class="wb-pad"><h2>${esc(T.withdrawH)}</h2><p>${esc(T.withdrawP)}</p>
    <label class="wb-consent"><input type="checkbox" id="wbWdDel" checked><span>${esc(T.withdrawDel)}</span></label>
    <div class="wb-actions"><button class="h-btn" onclick="wbDoWithdraw('${purpose}')">${esc(T.withdrawBtn)}</button><button class="h-btn ghost" onclick="wbClose()">${esc(T.cancel)}</button></div></div>`);
}
async function wbDoWithdraw(purpose) {
  const del = document.getElementById('wbWdDel')?.checked ?? true;
  try { await wbRpc('set_health_consent', { p_purpose: purpose, p_given: false, p_lang: lang, p_delete: del }); } catch (e) { console.error(e); return; }
  wbClose(); await wbRefresh(); wbRenderProfile(); if (window.MemberShell) wbSyncTabs();
}
async function wbExport(kind) {
  let data;
  try { data = await wbRpc('export_my_health_data', {}); } catch (e) { console.error(e); return; }
  let blob, name;
  if (kind === 'json') { blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }); name = 'train-with-buse-health-data.json'; }
  else {
    const q = v => (v == null ? '' : `"${String(v).replace(/"/g, '""')}"`);
    const rows = [['type', 'date', 'sleep_quality', 'energy', 'stress', 'soreness', 'mood', 'bedtime', 'wake_time', 'sleep_minutes', 'text', 'shared']];
    data.daily_checkins.forEach(c => rows.push(['checkin', c.day, c.sleep_quality, c.energy, c.stress, c.soreness, c.mood, c.bedtime, c.wake_time, c.sleep_minutes, '', '']));
    data.weekly_checkins.forEach(c => rows.push(['weekly_checkin', c.created_at, '', c.energy, '', c.soreness, c.motivation, '', '', '', '', '']));
    data.journal_notes.forEach(n => rows.push(['note', n.day, '', '', '', '', '', '', '', '', n.body, n.shared_with_buse]));
    data.breathing.forEach(b => rows.push(['breathing', b.at, '', '', '', '', '', '', '', '', `${b.technique} ${b.seconds}s`, '']));
    (data.cycle.periods || []).forEach(p => rows.push(['period', p.start_day, '', '', '', '', '', '', '', '', p.end_day ? `until ${p.end_day}` : '', '']));
    (data.cycle.symptoms || []).forEach(s => rows.push(['symptoms', s.day, '', '', '', '', '', '', '', '', [...(s.symptoms || []), s.other_text].filter(Boolean).join('; '), '']));
    blob = new Blob(['﻿' + rows.map(r => r.map(q).join(',')).join('\n')], { type: 'text/csv;charset=utf-8' }); name = 'train-with-buse-health-data.csv';
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// Progress tabs: "Cycle" only for members who turned cycle tracking on; "Notes & body"
// becomes "Journal" only while wellbeing is on for this member
function wbSyncTabs() {
  const btn = document.querySelector('.vtabs[data-tabs="progress"] button[data-tab="cycle"]');
  if (btn) btn.hidden = !(W && W.consent.cycle);
  const notes = document.querySelector('.vtabs[data-tabs="progress"] button[data-tab="notes"]');
  if (notes && typeof vt === 'function') notes.textContent = W ? vt().tJournal : vt().tNotes;
}

// ============================================================
// Member dashboard home (v2)
// Renders POST /rest/v1/rpc/api_me_dashboard. Every number (goal, streak,
// badges, next class, membership) is computed by the server; this file only
// displays it, so the iOS / watchOS apps can show the same thing.
// Uses from the main dashboard script: sb, lang, currentUser, _purchases,
// joinClass(), openModal(), isoWeekKey(), COURSES.
// ============================================================
const HOME_T = {
  en: {
    greet: ['Good morning', 'Good afternoon', 'Good evening'],
    goalK: 'Weekly goal', thisWeek: 'this week', goalLeft: n => (n === 1 ? 'One more to go' : `${n} more to go`), goalMet: 'Goal met',
    goalSub: 'Any session counts. Rest days are part of the plan.', goalMetSub: 'Goal met. Recovery counts too.', goalSet: 'Sessions per week',
    nextK: 'Next live class', startsIn: (h, m) => `Starts in ${h ? h + 'h ' : ''}${m}m`, startsOn: d => d, liveNow: 'Live now', started: t => `Started ${t}`,
    joinOpensAt: t => `Join opens at ${t}`, joinBtn: 'Join class', replayBtn: 'Watch the replay', cancelled: 'Cancelled',
    hintWait: '10 minutes before the start · Berlin time', hintOpen: 'Opens Zoom · counts towards your week',
    hintClosed: 'Joining closes 15 minutes after the start. Coming in late means missing the warm-up, which raises the risk of injury. The recording stays up for 24 hours.',
    noClasses: 'No upcoming classes scheduled yet.', today: 'Today', tomorrow: 'Tomorrow',
    actK: 'Last 12 weeks', actSince: d => `Since ${d}`, actEmpty: d => `Your chart starts in the week of ${d}.`, details: 'Details',
    streak: n => (n === 1 ? 'week in a row with your goal met' : 'weeks in a row with your goal met'), totalClasses: n => (n === 1 ? 'class in total' : 'classes in total'), totalCoaching: n => (n === 1 ? 'coaching session' : 'coaching sessions'),
    met: n => `goal met (${n} ${n === 1 ? 'week' : 'weeks'})`, below: 'below goal', now: 'now', goal: n => `Goal ${n}`,
    progK: 'Progress', allBadges: (a, b) => `All badges · ${a} of ${b}`, seeAll: 'See all ›', toNext: n => (n === 1 ? '1 more class to go' : `${n} more classes to go`),
    noBadges: 'Your first badge is one class away.',
    programsK: 'My programs', liveClasses: 'Live Classes', liveSub: '4 live classes a week', coaching: '1:1 Coaching', coachingSub: 'Book or manage a session',
    labSub: 'The Lab System', exploreClasses: 'Live Classes', exploreClassesSub: 'Train live with Buse, 4 times a week',
    exploreCoaching: '1:1 Online Coaching', exploreCoachingSub: 'Personal sessions with Buse',
    ciK: 'Weekly check-in', energy: 'Energy', soreness: 'Soreness', motivation: 'Motivation', ciPurpose: 'Helps Buse adapt your training. Only Buse sees it.', ciNote: 'Takes 10 seconds', save: 'Save', saved: 'Saved for this week',
    dobK: 'Your birthday', dobQ: 'When is your birthday?', dobNote: 'So Buse can celebrate with you — and you get a small gift.', dobSave: 'Save', dobLater: 'Not now',
    dobErr: 'Please enter a valid date.', bdayK: 'Today', bdayH: n => `Happy birthday, <em>${n}.</em>`,
    bdayP: "Another year of showing up for yourself. I'm proud of you. Enjoy today, and take the rest day if you want it. That counts too.",
    giftK: 'Your birthday gift', giftAuto: d => `20% off your next month of Live Classes. Applied automatically on ${d}. Nothing to do.`,
    giftClasses: '20% off one month of Live Classes', giftCoaching: '20% off one 1:1 Online Coaching session', giftValid: d => `One use · valid until ${d}`,
    giftLater: 'Your gift arrives later today.', copy: 'Copy', copied: 'Copied',
    unlockK: 'New badge', tap: 'Tap to continue', more: n => `+${n} more ${n === 1 ? 'badge' : 'badges'}`,
    abTitle: 'All badges', cats: { classes: 'Live Classes', lab: 'The Lab System', coaching: 'Coaching', consistency: 'Consistency', birthday: 'Birthday' },
    loadError: 'Could not load your dashboard. Please reload the page.',
  },
  de: {
    greet: ['Guten Morgen', 'Guten Tag', 'Guten Abend'],
    goalK: 'Wochenziel', thisWeek: 'diese Woche', goalLeft: n => (n === 1 ? 'Noch eine' : `Noch ${n}`), goalMet: 'Ziel erreicht',
    goalSub: 'Jede Einheit zählt. Ruhetage gehören zum Plan.', goalMetSub: 'Ziel erreicht. Erholung zählt auch.', goalSet: 'Einheiten pro Woche',
    nextK: 'Nächste Live-Class', startsIn: (h, m) => `Beginnt in ${h ? h + ' Std. ' : ''}${m} Min.`, startsOn: d => d, liveNow: 'Jetzt live', started: t => `Begonnen ${t}`,
    joinOpensAt: t => `Beitreten ab ${t}`, joinBtn: 'Kurs beitreten', replayBtn: 'Aufzeichnung ansehen', cancelled: 'Abgesagt',
    hintWait: '10 Minuten vor Beginn · Berliner Zeit', hintOpen: 'Öffnet Zoom · zählt für deine Woche',
    hintClosed: 'Beitreten ist nur bis 15 Minuten nach Beginn möglich: Wer später kommt, verpasst das Aufwärmen, und das erhöht das Verletzungsrisiko. Die Aufzeichnung ist 24 Stunden verfügbar.',
    noClasses: 'Noch keine Kurse geplant.', today: 'Heute', tomorrow: 'Morgen',
    actK: 'Letzte 12 Wochen', actSince: d => `Seit ${d}`, actEmpty: d => `Dein Verlauf beginnt in der Woche vom ${d}.`, details: 'Details',
    streak: n => (n === 1 ? 'Woche in Folge mit erreichtem Ziel' : 'Wochen in Folge mit erreichtem Ziel'), totalClasses: n => (n === 1 ? 'Class insgesamt' : 'Classes insgesamt'), totalCoaching: n => (n === 1 ? 'Coaching-Session' : 'Coaching-Sessions'),
    met: n => `Ziel erreicht (${n} ${n === 1 ? 'Woche' : 'Wochen'})`, below: 'unter dem Ziel', now: 'jetzt', goal: n => `Ziel ${n}`,
    progK: 'Fortschritt', allBadges: (a, b) => `Alle Abzeichen · ${a} von ${b}`, seeAll: 'Alle ›', toNext: n => (n === 1 ? 'Noch 1 Class' : `Noch ${n} Classes`),
    noBadges: 'Dein erstes Abzeichen ist nur eine Class entfernt.',
    programsK: 'Meine Programme', liveClasses: 'Live Classes', liveSub: '4 Live-Classes pro Woche', coaching: '1:1 Coaching', coachingSub: 'Session buchen oder verwalten',
    labSub: 'The Lab System', exploreClasses: 'Live Classes', exploreClassesSub: 'Live mit Buse trainieren, 4-mal pro Woche',
    exploreCoaching: '1:1 Online Coaching', exploreCoachingSub: 'Persönliche Sessions mit Buse',
    ciK: 'Wöchentlicher Check-in', energy: 'Energie', soreness: 'Muskelkater', motivation: 'Motivation', ciPurpose: 'Hilft Buse, dein Training anzupassen. Nur Buse sieht es.', ciNote: 'Dauert 10 Sekunden', save: 'Speichern', saved: 'Für diese Woche gespeichert',
    dobK: 'Dein Geburtstag', dobQ: 'Wann hast du Geburtstag?', dobNote: 'Damit Buse mit dir feiern kann — und du bekommst ein kleines Geschenk.', dobSave: 'Speichern', dobLater: 'Später',
    dobErr: 'Bitte gib ein gültiges Datum ein.', bdayK: 'Heute', bdayH: n => `Alles Gute zum Geburtstag, <em>${n}.</em>`,
    bdayP: 'Wieder ein Jahr, in dem du für dich da warst. Ich bin stolz auf dich. Genieß den Tag, und gönn dir ruhig den Ruhetag. Der zählt auch.',
    giftK: 'Dein Geburtstagsgeschenk', giftAuto: d => `20 % auf deinen nächsten Monat Live Classes. Wird am ${d} automatisch abgezogen. Du musst nichts tun.`,
    giftClasses: '20 % auf einen Monat Live Classes', giftCoaching: '20 % auf eine 1:1-Online-Coaching-Session', giftValid: d => `Einmal einlösbar · gültig bis ${d}`,
    giftLater: 'Dein Geschenk kommt heute im Laufe des Tages.', copy: 'Kopieren', copied: 'Kopiert',
    unlockK: 'Neues Abzeichen', tap: 'Tippen zum Fortfahren', more: n => `+${n} weitere ${n === 1 ? 'Abzeichen' : 'Abzeichen'}`,
    abTitle: 'Alle Abzeichen', cats: { classes: 'Live Classes', lab: 'The Lab System', coaching: 'Coaching', consistency: 'Beständigkeit', birthday: 'Geburtstag' },
    loadError: 'Dein Dashboard konnte nicht geladen werden. Bitte lade die Seite neu.',
  },
  tr: {
    greet: ['Günaydın', 'İyi günler', 'İyi akşamlar'],
    goalK: 'Haftalık hedef', thisWeek: 'bu hafta', goalLeft: n => (n === 1 ? 'Bir tane kaldı' : `${n} tane kaldı`), goalMet: 'Hedefe ulaştın',
    goalSub: 'Her seans sayılır, dinlenme günleri de. Yaparsın!', goalMetSub: 'Hedefine ulaştın! Şimdi dinlenmenin tadını çıkar. Toparlanmak da antrenmanın parçası.', goalSet: 'Haftada seans',
    nextK: 'Sıradaki canlı ders', startsIn: (h, m) => `${h ? h + ' sa ' : ''}${m} dk sonra`, startsOn: d => d, liveNow: 'Şu an canlı', started: t => `${t}'da başladı`,
    joinOpensAt: t => `Katılım ${t}'da açılır`, joinBtn: 'Derse katıl', replayBtn: 'Kaydı izle', cancelled: 'İptal edildi',
    hintWait: 'Başlangıçtan 10 dakika önce · Berlin saati', hintOpen: "Zoom'u açar · haftana sayılır",
    hintClosed: 'Katılım, dersin başlamasından 15 dakika sonra kapanır: geç katılmak ısınmayı kaçırmak demek ve bu sakatlanma riskini artırır. Kayıt 24 saat boyunca izlenebilir.',
    noClasses: 'Takvimde şimdilik ders yok. Yeni tarihler yakında.', today: 'Bugün', tomorrow: 'Yarın',
    actK: 'Son 12 hafta', actSince: d => `${d} tarihinden beri`, actEmpty: d => `Grafiğin ${d} haftasında başlıyor.`, details: 'Detaylar',
    streak: () => 'hafta üst üste hedefe ulaştın', totalClasses: () => 'ders toplam', totalCoaching: () => 'koçluk seansı',
    met: n => `hedefe ulaşıldı (${n} hafta)`, below: 'hedefin altında', now: 'şimdi', goal: n => `Hedef ${n}`,
    progK: 'İlerleme', allBadges: (a, b) => `Tüm rozetler · ${a} / ${b}`, seeAll: 'Tümü ›', toNext: n => `${n} ders kaldı`,
    noBadges: 'İlk rozetine bir ders kaldı. Seni derste görmek için sabırsızlanıyorum.',
    programsK: 'Programlarım', liveClasses: 'Live Classes', liveSub: 'Haftada 4 canlı ders', coaching: 'Birebir Koçluk', coachingSub: 'Seans ayırt veya yönet',
    labSub: 'The Lab System', exploreClasses: 'Live Classes', exploreClassesSub: 'Haftada 4 kez Buse ile canlı antrenman',
    exploreCoaching: 'Birebir Online Koçluk', exploreCoachingSub: 'Buse ile kişisel seanslar',
    ciK: 'Haftalık check-in', energy: 'Enerji', soreness: 'Kas ağrısı', motivation: 'Motivasyon', ciPurpose: "Buse'nin antrenmanını sana göre ayarlamasına yardımcı olur. Sadece Buse görür.", ciNote: '10 saniye sürer', save: 'Kaydet', saved: 'Kaydedildi, teşekkürler!',
    dobK: 'Doğum günün', dobQ: 'Doğum günün ne zaman?', dobNote: 'Doğum gününü birlikte kutlayalım diye soruyoruz. Küçük bir hediyem de var.', dobSave: 'Kaydet', dobLater: 'Şimdi değil',
    dobErr: 'Lütfen geçerli bir tarih gir.', bdayK: 'Bugün', bdayH: n => `Doğum günün kutlu olsun, <em>${n}.</em>`,
    bdayP: 'Kendin için orada olduğun bir yıl daha. Seninle gurur duyuyorum. Günün tadını çıkar, dinlenmek istersen dinlen. O da sayılır.',
    giftK: 'Doğum günü hediyen', giftAuto: d => `Bir sonraki Live Classes ayında %20 indirim. ${d} tarihinde otomatik uygulanır. Hiçbir şey yapmana gerek yok.`,
    giftClasses: 'Bir aylık Live Classes’ta %20 indirim', giftCoaching: 'Bir birebir Online Koçluk seansında %20 indirim', giftValid: d => `Tek kullanımlık · ${d} tarihine kadar geçerli`,
    giftLater: 'Hediyen bugün içinde gelecek.', copy: 'Kopyala', copied: 'Kopyalandı',
    unlockK: 'Yeni rozet', tap: 'Devam etmek için dokun', more: n => `+${n} rozet daha`,
    abTitle: 'Tüm rozetler', cats: { classes: 'Live Classes', lab: 'The Lab System', coaching: 'Koçluk', consistency: 'İstikrar', birthday: 'Doğum Günü' },
    loadError: 'Bir şeyler yüklenemedi. Sayfayı yenilemeyi dener misin? Verilerin güvende.',
  },
};
const ht = () => HOME_T[lang] || HOME_T.en;
const homeLocale = () => (lang === 'tr' ? 'tr-TR' : lang === 'de' ? 'de-DE' : 'en-GB');
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nameOf = n => (n && typeof n === 'object' ? (n[lang] || n.en || '') : (n || ''));
const fmtDate = (iso, opts) => new Date(iso).toLocaleString(homeLocale(), { timeZone: 'Europe/Berlin', ...opts });
const dmyOf = ymd => (ymd ? `${ymd.slice(8, 10)}.${ymd.slice(5, 7)}.${ymd.slice(0, 4)}` : '');
const FORMAT_NAMES = { hiit: 'HIIT', mobility: 'Mobility', pilates: 'Pilates', strength: 'Strength' };

let _me = null;
let _homeTick = null;

async function loadHome() {
  sb.rpc('touch_dashboard').then(() => {}, () => {});
  // Two server views in parallel: the dashboard (goal, badges, classes, membership) and
  // wellbeing (check-in, sleep, cycle, patterns, Today's note) — dashboard-wellbeing.js
  const [{ data, error }] = await Promise.all([sb.rpc('api_me_dashboard'), typeof loadWellbeing === 'function' ? loadWellbeing() : null]);
  if (error) {
    console.error('Dashboard load failed:', error.message);
    document.getElementById('home').innerHTML = `<div class="h-card" style="grid-column:1/-1">${esc(ht().loadError)}</div>`;
    return;
  }
  _me = data;
  renderHome();
  if (!_homeTick) _homeTick = setInterval(() => { if (_me) renderNextClass(); }, 30000);
  playUnlocks((_me.badges && _me.badges.unseen) || []);
  if (typeof wbAutoPrompts === 'function') setTimeout(wbAutoPrompts, 600);
  if (typeof wbSyncTabs === 'function') wbSyncTabs();
}

// ── badge art ────────────────────────────────────────────────────────────
function badgeImg(id, size, opts = {}) {
  const count = opts.count > 1 ? `<span class="count" style="font-size:${Math.max(9, size * .17)}px;padding:${Math.max(2, size * .035)}px ${Math.max(5, size * .08)}px">×${opts.count}</span>` : '';
  // Below 48 px the plate-less art (no number plate, no level marks) stays legible
  const file = size < 48 ? `${id}-small` : id;
  return `<span class="badge ${opts.locked ? 'locked' : ''} ${opts.cls || ''}" style="width:${size}px;height:${size}px" ${opts.attr || ''}><img src="badges/${esc(file)}.png" alt="${esc(opts.alt || '')}" width="${size}" height="${size}" loading="lazy">${count}</span>`;
}
function ringed(id, size, value) {
  const pad = Math.round(size * .14), outer = size + pad * 2, r = outer / 2 - 3, len = 2 * Math.PI * r;
  return `<span class="ringed" style="width:${outer}px;height:${outer}px"><svg viewBox="0 0 ${outer} ${outer}">
    <circle cx="${outer / 2}" cy="${outer / 2}" r="${r}" fill="none" stroke="#EDE5DC" stroke-width="4"/>
    <circle cx="${outer / 2}" cy="${outer / 2}" r="${r}" fill="none" stroke="#C8A96E" stroke-width="4" stroke-linecap="round" stroke-dasharray="${(len * Math.min(1, value)).toFixed(1)} ${len.toFixed(1)}"/></svg>
    ${badgeImg(id, size, { locked: true })}</span>`;
}

// ── cards ────────────────────────────────────────────────────────────────
function helloCard() {
  const h = Number(new Date().toLocaleString('en-GB', { timeZone: 'Europe/Berlin', hour: '2-digit', hour12: false }));
  const greet = ht().greet[h < 12 ? 0 : h < 18 ? 1 : 2];
  // First name from the profile only; without one the greeting is just "Good evening."
  const name = (_me.member.first_name || '').trim();
  const wb = typeof W !== 'undefined' && W && typeof wbGoalLine === 'function' ? wbGoalLine() + wbCycleChip() + wbTodayNote() : '';
  return `<div class="hello o-hello"><div class="hello-date">${esc(fmtDate(new Date().toISOString(), { weekday: 'long', day: 'numeric', month: 'long' }))}</div>
    <h1>${esc(greet)}${name ? `, <em>${esc(name)}.</em>` : '.'}</h1>${wb}</div>`;
}

function dobCard() {
  const T = ht();
  const max = new Date(); max.setFullYear(max.getFullYear() - 13);
  return `<div class="h-card o-prompt" id="dobCard"><div class="h-k">${esc(T.dobK)}</div>
    <h3 style="font-family:var(--twb-font-display);font-weight:500;font-size:24px;margin-top:6px">${esc(T.dobQ)}</h3>
    <p style="font-size:13px;color:var(--twb-charcoal-2);margin-top:4px">${esc(T.dobNote)}</p>
    <div class="dob-row"><input type="date" id="dobInput" min="1900-01-01" max="${max.toISOString().slice(0, 10)}">
      <button class="h-btn" onclick="saveBirthday()">${esc(T.dobSave)}</button><button class="h-btn ghost" onclick="dismissBirthday()">${esc(T.dobLater)}</button></div>
    <div class="dob-msg" id="dobMsg" hidden>${esc(T.dobErr)}</div></div>`;
}

function birthdayCard() {
  const T = ht(), g = _me.birthday_gift, name = esc(_me.member.first_name || '');
  let gift;
  if (!g) {
    gift = `<div class="gift-main" style="font-weight:400">${esc(T.giftLater)}</div>`;
  } else if (g.kind === 'next_invoice_discount') {
    gift = `<div class="gift-main">${esc(T.giftAuto(dmyOf(_me.membership?.next_renewal || '')))}</div>`;
  } else {
    const codes = [g.code && [T.giftClasses, g.code], g.code_coaching && [T.giftCoaching, g.code_coaching]].filter(Boolean);
    gift = codes.map(([what, code]) => `<div class="gift-code"><div><small>${esc(what)}</small><b>${esc(code)}</b></div>
      <button onclick="copyGift(this,'${esc(code)}')">${esc(T.copy)}</button></div>`).join('')
      + `<div class="gift-valid">${esc(T.giftValid(dmyOf((g.expires_at || '').slice(0, 10))))}</div>`;
  }
  return `<div class="h-card bday o-prompt"><div class="bday-top">${badgeImg('birthday', 64)}
      <div><div class="h-k" style="color:var(--twb-gold-deep)">${esc(T.bdayK)}</div><h3>${T.bdayH(name)}</h3></div></div>
    <p>${esc(T.bdayP)}</p><div class="bday-sign">— Buse</div>
    <div class="gift"><div class="gift-k">${esc(T.giftK)}</div>${gift}</div></div>`;
}

function goalCard() {
  const T = ht(), wg = _me.weekly_goal, goal = wg.goal, done = Math.min(wg.done_this_week || 0, goal);
  const r = 50, c = 2 * Math.PI * r, gap = 8, seg = c / goal - gap;
  let arcs = '';
  for (let i = 0; i < goal; i++) {
    arcs += `<circle cx="62" cy="62" r="${r}" fill="none" stroke-width="10" stroke-linecap="round" stroke="${i < done ? '#C8A96E' : 'rgba(240,235,228,.14)'}" stroke-dasharray="${seg.toFixed(1)} ${(c - seg).toFixed(1)}" stroke-dashoffset="${(-i * (seg + gap)).toFixed(1)}"/>`;
  }
  const left = goal - (wg.done_this_week || 0);
  const days = (lang === 'de' ? 'MDMDFSS' : lang === 'tr' ? 'PSÇPCCP' : 'MTWTFSS').split('');
  return `<div class="h-card dark goal o-goal"><div class="goal-ring"><svg viewBox="0 0 124 124">${arcs}</svg>
      <div class="goal-num"><div><b>${wg.done_this_week || 0}<span style="font-size:22px;color:rgba(240,235,228,.5)">/${goal}</span></b><small>${esc(T.thisWeek)}</small></div></div></div>
    <div><div class="h-k">${esc(T.goalK)}</div><h3>${esc(left > 0 ? T.goalLeft(left) : T.goalMet)}</h3><p>${esc(left > 0 ? T.goalSub : T.goalMetSub)}</p>
      <div class="week">${days.map((d, i) => `<div class="${(wg.days_done || []).includes(i) ? 'done' : ''} ${i === wg.today_index ? 'today' : ''}">${d}<i></i></div>`).join('')}</div></div>
    <div class="goal-set">${typeof W !== 'undefined' && W ? `<button class="goal-change" onclick="wbOpenGoalSetup()">${esc(wt().changeGoal)} ›</button>`
      : `${esc(T.goalSet)}: ${[1, 2, 3, 4].map(n => `<button class="${n === goal ? 'on' : ''}" onclick="setWeeklyGoal(${n})" aria-pressed="${n === goal}">${n}</button>`).join('')}`}</div></div>`;
}

// Join window, computed from the server's times each render (button opens / closes on its own)
function classState(s) {
  const now = Date.now();
  if (s.cancelled) return 'cancelled';
  if (now < Date.parse(s.join_opens_at)) return 'upcoming';
  if (now <= Date.parse(s.join_closes_at)) return 'open';
  return 'closed';
}

function nextClassHtml() {
  const T = ht(), list = _me.next_classes || [];
  const next = list.find(s => !s.cancelled && classState(s) !== 'closed')
    || list.find(s => !s.cancelled && Date.now() < Date.parse(s.ends_at) + 24 * 3600 * 1000);
  if (!next) return `<div class="h-k">${esc(T.nextK)}</div><p class="next-hint" style="text-align:left">${esc(T.noClasses)}</p>`;
  const st = classState(next), start = Date.parse(next.starts_at);
  const mins = Math.max(0, Math.round((start - Date.now()) / 60000));
  const time = fmtDate(next.starts_at, { hour: '2-digit', minute: '2-digit', hour12: false });
  const day = new Date(next.starts_at).toLocaleDateString('en-CA', { timeZone: 'Europe/Berlin' });
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Berlin' });
  const tomorrow = new Date(Date.now() + 864e5).toLocaleDateString('en-CA', { timeZone: 'Europe/Berlin' });
  const dayLabel = day === today ? T.today : day === tomorrow ? T.tomorrow : fmtDate(next.starts_at, { weekday: 'long' });
  const right = st === 'open' ? `<span class="next-in live">${esc(T.liveNow)}</span>`
    : st === 'closed' ? `<span class="next-in">${esc(T.started(time))}</span>`
    : `<span class="next-in">${esc(mins < 24 * 60 ? T.startsIn(Math.floor(mins / 60), mins % 60) : fmtDate(next.starts_at, { weekday: 'short', day: 'numeric', month: 'short' }))}</span>`;
  const opens = fmtDate(next.join_opens_at, { hour: '2-digit', minute: '2-digit', hour12: false });
  const btn = st === 'open' ? `<button class="join is-open" onclick="joinClass('${next.id}',this)">${esc(T.joinBtn)}</button><div class="next-hint">${esc(T.hintOpen)}</div>`
    : st === 'closed' ? `<button class="join is-replay" onclick="openModal('upcomingModal')">${esc(T.replayBtn)} →</button><div class="next-hint">${esc(T.hintClosed)}</div>`
    : `<button class="join is-wait" disabled>${esc(T.joinOpensAt(opens))}</button><div class="next-hint">${esc(T.hintWait)}</div>`;
  const more = list.filter(s => s.id !== next.id && !s.cancelled).slice(0, 3)
    .map(s => `<div><b>${esc(FORMAT_NAMES[s.format] || s.format)}</b> · ${esc(fmtDate(s.starts_at, { weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false }))}</div>`).join('');
  return `<div class="h-k">${esc(T.nextK)}</div>
    <div class="next-head"><div class="next-format">${esc(FORMAT_NAMES[next.format] || next.format)}</div>${right}</div>
    <div class="next-when">${esc(dayLabel)} · ${esc(time)} – ${esc(fmtDate(next.ends_at, { hour: '2-digit', minute: '2-digit', hour12: false }))}</div>
    ${btn}${more ? `<div class="next-more">${more}</div>` : ''}`;
}
function renderNextClass() {
  const el = document.getElementById('homeNext');
  if (el) el.innerHTML = nextClassHtml();
}

function activityCard() {
  const T = ht(), weeks = _me.activity_12w || [], goal = _me.weekly_goal.goal;
  const max = Math.max(4, goal, ...weeks.map(w => w.sessions));
  const classesMember = _me.member.has_live_classes || _me.stats.classes_attended > 0;
  const total = classesMember ? _me.stats.classes_attended : _me.stats.coaching_sessions, streak = _me.stats.goal_streak_weeks || 0;
  // The chart starts at the member's first week (never before the classes start), not 12 empty weeks back
  const startLabel = d => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString(homeLocale(), { day: 'numeric', month: 'long' }) : '');
  const title = weeks.length && weeks.length < 12 ? T.actSince(startLabel(weeks[0].week_start || _me.activity_start)) : T.actK;
  const chart = weeks.length ? `<div class="bars"><div class="goal-line" style="bottom:${(goal / max * 100).toFixed(0)}%"><span>${esc(T.goal(goal))}</span></div>
      ${weeks.map(w => `<div class="bar ${w.goal_met ? 'met' : ''} ${w.current ? 'now' : ''}" style="height:${(w.sessions / max * 100).toFixed(0)}%" title="${esc(w.week)}: ${w.sessions}"></div>`).join('')}</div>
    <div class="bar-x">${weeks.map((w, i) => `<span>${i === weeks.length - 1 ? esc(T.now) : (weeks.length > 6 && i % 2 ? '' : esc(w.week.slice(-3)))}</span>`).join('')}</div>`
    : `<div class="act-empty">${esc(T.actEmpty(startLabel(_me.activity_start)))}</div>`;
  return `<div class="h-card dark o-activity"><div class="h-k">${esc(title)}</div>
    <div class="act-top"><div class="streak"><b>${streak}</b><span>${esc(T.streak(streak))}</span></div>
      <div class="act-total"><b>${total}</b>${esc(classesMember ? T.totalClasses(total) : T.totalCoaching(total))}</div></div>
    ${chart}
    <div class="act-legend"><span><i style="background:#C8A96E"></i>${esc(T.met(_me.stats.goal_weeks_met))}</span><span><i style="background:rgba(193,132,139,.55)"></i>${esc(T.below)}</span></div></div>`;
}

function progressCard() {
  const T = ht(), b = _me.badges, nb = b.next;
  const earned = b.earned || [];
  const next = nb ? `<div class="prog-next">${ringed(nb.id, 56, nb.current / nb.target)}
      <div style="flex:1"><b>${esc(nameOf(nb.name))}</b><small>${esc(T.toNext(nb.remaining))}</small>
      <div class="prog-bar"><i style="width:${Math.min(100, nb.current / nb.target * 100).toFixed(0)}%"></i></div></div></div>` : '';
  return `<div class="h-card o-progress" id="progress"><div class="h-k">${esc(T.progK)}<button onclick="openModal('badgesModal')">${esc(T.allBadges(earned.length, b.visible_total))}</button></div>
    ${next}${earned.length ? `<div class="earned-row" id="earnedRow">${[...earned].sort((x, y) => String(y.last_earned_at).localeCompare(String(x.last_earned_at))).slice(0, 6).map(e => badgeImg(e.id, 40, { count: e.count, alt: nameOf(e.name), attr: `title="${esc(nameOf(e.name))}" data-badge="${esc(e.id)}" role="button" tabindex="0" onclick="openModal('badgesModal')"` })).join('')}
      <button class="more" onclick="openModal('badgesModal')">${esc(T.seeAll)}</button></div>` : `<div class="earned-empty">${esc(T.noBadges)}</div>`}</div>`;
}

function programsCard() {
  const T = ht(), owned = (typeof _purchases !== 'undefined' && _purchases) || new Set(), items = [];
  const li = (href, bg, color, svg, title, sub) => `<a class="prog" href="${href}"><div class="prog-icon" style="background:${bg};color:${color}">${svg}</div><div><h4>${esc(title)}</h4><p>${esc(sub)}</p></div><div class="prog-go">→</div></a>`;
  const ico = {
    video: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="6" width="14" height="12" rx="3"/><path d="M16 10l6-3v10l-6-3"/></svg>',
    lab: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.7 3h10.6a2 2 0 0 0 1.7-3l-5-9V3"/></svg>',
    coach: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg>',
  };
  const suffix = lang === 'en' ? '' : '-' + lang;
  if (_me.member.has_live_classes) items.push(li('#', 'rgba(193,132,139,.12)', '#9B6B6F', ico.video, T.liveClasses, T.liveSub).replace('href="#"', 'href="#" onclick="openModal(\'upcomingModal\');return false"'));
  const labs = ['movement', 'sculpt', 'strength', 'metabolic'].filter(l => [...owned].some(id => id === l || id.startsWith(l + '-')));
  if (labs.length) labs.forEach(l => items.push(li('programs.html', '#2D2A2E', '#D9BF86', ico.lab, `${l[0].toUpperCase() + l.slice(1)} Lab`, T.labSub)));
  const coachingIds = ['inperson-single', 'inperson-10pack', 'online-single', 'online-8pack'];
  if ([...owned].some(id => coachingIds.includes(id))) items.push(li('booking.html', 'rgba(200,169,110,.16)', '#A88B50', ico.coach, T.coaching, T.coachingSub));
  // Nothing yet: show what can be booked (never Labs while LAB_SALES_OPEN is false)
  if (!items.length) {
    if (typeof CLASSES_SALES_OPEN !== 'undefined' && CLASSES_SALES_OPEN) items.push(li(`classes${suffix}.html`, 'rgba(193,132,139,.12)', '#9B6B6F', ico.video, T.exploreClasses, T.exploreClassesSub));
    items.push(li(`online-coaching${suffix}.html`, 'rgba(200,169,110,.16)', '#A88B50', ico.coach, T.exploreCoaching, T.exploreCoachingSub));
    if (typeof LAB_SALES_OPEN !== 'undefined' && LAB_SALES_OPEN) items.push(li('programs.html', '#2D2A2E', '#D9BF86', ico.lab, 'The Lab System', T.labSub));
  }
  return `<div class="h-card o-programs"><div class="h-k">${esc(T.programsK)}</div>${items.join('')}</div>`;
}

let _checkin = { energy: 0, soreness: 0, motivation: 0, saved: false };
function checkinCard() {
  const T = ht();
  const row = k => `<div class="ci-row"><label>${esc(T[k])}</label><div class="ci-scale">${[1, 2, 3, 4, 5].map(n => `<button class="${_checkin[k] === n ? 'on' : ''}" onclick="pickCheckin('${k}',${n})" ${_checkin.saved ? 'disabled' : ''}>${n}</button>`).join('')}</div></div>`;
  return `<div class="h-card o-checkin" id="homeCheckin"><div class="h-k">${esc(T.ciK)}</div><p class="ci-purpose">${esc(T.ciPurpose)}</p>${row('energy')}${row('soreness')}${row('motivation')}
    <div class="ci-foot"><span>${esc(_checkin.saved ? T.saved : T.ciNote)}</span>${_checkin.saved ? '' : `<button class="h-btn" onclick="saveCheckin(this)" ${_checkin.energy && _checkin.soreness && _checkin.motivation ? '' : 'disabled'}>${esc(T.save)}</button>`}</div></div>`;
}

function renderHome() {
  if (!_me) return;
  const showNext = _me.member.has_live_classes;
  const prompt = _me.member.is_birthday_today ? birthdayCard() : _me.member.needs_birthday ? dobCard() : '';
  const wb = typeof W !== 'undefined' && W && typeof wbCheckinCard === 'function';   // null while WELLBEING_OPEN is off for this member
  const review = wb && W.weekly_review ? wbReviewCard(W.weekly_review) : '';
  document.getElementById('home').innerHTML = `${helloCard()}
    <div class="col">${review}${prompt}${wb ? wbCheckinCard() : ''}${goalCard()}${showNext ? `<div class="h-card o-next" id="homeNext">${nextClassHtml()}</div>` : ''}${wb ? wbWeekStrip() : checkinCard()}</div>
    <div class="col">${wb ? wbTonight() : ''}${activityCard()}${progressCard()}${wb ? wbPatternsCard() + wbBreatheCard() : ''}${programsCard()}</div>`;
}

// ── actions ──────────────────────────────────────────────────────────────
async function setWeeklyGoal(n) {
  const { error } = await sb.rpc('set_member_settings', { p_weekly_goal: n });
  if (error) { console.error('Goal save failed:', error.message); return; }
  await loadHome();
}
async function saveBirthday() {
  const v = document.getElementById('dobInput').value, msg = document.getElementById('dobMsg');
  msg.hidden = true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) { msg.hidden = false; return; }
  const { error } = await sb.rpc('set_member_settings', { p_date_of_birth: v });
  if (error) { msg.hidden = false; console.error('Birthday save failed:', error.message); return; }
  await loadHome();
}
async function dismissBirthday() {
  await sb.rpc('set_member_settings', { p_dismiss_dob_prompt: true });
  await loadHome();
}
function copyGift(btn, code) {
  navigator.clipboard?.writeText(code).then(() => { btn.textContent = ht().copied; setTimeout(() => { btn.textContent = ht().copy; }, 2000); }, () => {});
}
function pickCheckin(k, n) {
  _checkin[k] = n;
  document.getElementById('homeCheckin').outerHTML = checkinCard();
}
async function saveCheckin(btn) {
  btn.disabled = true;
  const { error } = await sb.from('checkins').insert({ email: currentUser.email, energy: _checkin.energy, soreness: _checkin.soreness, motivation: _checkin.motivation });
  if (error) { console.error('Check-in save failed:', error.message); btn.disabled = false; return; }
  _checkin.saved = true;
  document.getElementById('homeCheckin').outerHTML = checkinCard();
}
// This week's check-in already saved? (same table and week key as before)
// Weekly check-in state (the card members see while WELLBEING_OPEN is false; with it on,
// the daily check-in in dashboard-wellbeing.js replaces it)
async function loadCheckinState() {
  try {
    const { data } = await sb.from('checkins').select('energy,soreness,motivation,created_at').eq('email', currentUser.email).order('created_at', { ascending: false }).limit(1);
    const last = data && data[0];
    if (last && typeof isoWeekKey === 'function' && isoWeekKey(new Date(last.created_at)) === isoWeekKey(new Date())) {
      _checkin = { energy: last.energy, soreness: last.soreness, motivation: last.motivation, saved: true };
    }
  } catch (e) { /* keep the empty check-in */ }
}

// ── unlock moment (2.5 s; tap to skip; reduced motion = fade) ────────────
function playUnlocks(queue) {
  if (!queue.length) return;
  const shown = queue.slice(0, 3), rest = queue.length - shown.length;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let ov = document.getElementById('unlockOverlay');
  if (!ov) {
    ov = document.createElement('div');
    ov.id = 'unlockOverlay';
    ov.className = 'unlock-overlay';
    ov.innerHTML = `<div class="unlock-inner"><div class="unlock-medal" id="ulMedal"><div class="unlock-glow" id="ulGlow"></div><img id="ulImg" alt=""></div>
      <div class="unlock-k" id="ulK"></div><div class="unlock-name" id="ulName"></div><div class="unlock-desc" id="ulDesc"></div><div class="unlock-skip" id="ulSkip"></div></div>`;
    document.body.appendChild(ov);
  }
  const $ = id => document.getElementById(id);
  const texts = () => ['ulK', 'ulName', 'ulDesc', 'ulSkip'].map($);
  let i = 0, anims = [], timer = null, busy = false;

  const finishAll = async () => {
    ov.classList.remove('show');
    await sb.rpc('mark_badges_seen', { p_award_ids: queue.map(q => q.award_id) }).then(() => {}, () => {});
  };
  const land = () => {
    if (!busy) return;
    busy = false;
    clearTimeout(timer);
    anims.forEach(a => a.finish());
    const medal = $('ulMedal'), target = document.querySelector(`#earnedRow [data-badge="${CSS.escape(shown[i].badge_id)}"]`);
    const done = () => {
      [...texts(), medal, $('ulGlow')].forEach(el => el.getAnimations().forEach(a => a.cancel()));
      if (target) { target.classList.remove('landing'); void target.offsetWidth; target.classList.add('landing'); }
      i++;
      if (i < shown.length) play(); else finishAll();
    };
    if (reduced || !target) { done(); return; }
    const a = medal.getBoundingClientRect(), b = target.getBoundingClientRect();
    texts().forEach(t => t.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, fill: 'forwards' }));
    medal.animate([{ transform: 'none', opacity: 1 }, { transform: `translate(${b.left + b.width / 2 - (a.left + a.width / 2)}px, ${b.top + b.height / 2 - (a.top + a.height / 2)}px) scale(${b.width / a.width})`, opacity: 1 }],
      { duration: 350, easing: 'cubic-bezier(.5,0,.2,1)', fill: 'forwards' }).onfinish = done;
  };
  const play = () => {
    const u = shown[i], T = ht();
    busy = true;
    $('ulImg').src = `badges/${u.badge_id}.png`;
    $('ulK').textContent = T.unlockK;
    $('ulName').textContent = nameOf(u.name) + (u.earn_number > 1 ? ` ×${u.earn_number}` : '');
    $('ulDesc').textContent = nameOf(u.description) + (i === shown.length - 1 && rest > 0 ? ` · ${T.more(rest)}` : '');
    $('ulSkip').textContent = T.tap;
    ov.classList.add('show');
    anims = [];
    if (reduced) {
      [$('ulMedal'), ...texts()].forEach(el => anims.push(el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, fill: 'forwards' })));
      return;   // stays until tapped
    }
    anims.push($('ulMedal').animate([{ transform: 'scale(.55) rotateY(0deg)', opacity: 0 }, { transform: 'scale(.9) rotateY(240deg)', opacity: 1, offset: .55 }, { transform: 'scale(1) rotateY(360deg)', opacity: 1 }],
      { duration: 1200, delay: 150, easing: 'cubic-bezier(.2,.7,.2,1)', fill: 'forwards' }));
    anims.push($('ulGlow').animate([{ opacity: 0, transform: 'scale(.6)' }, { opacity: 1, transform: 'scale(1.08)', offset: .6 }, { opacity: .45, transform: 'scale(1)' }], { duration: 800, delay: 900, easing: 'ease-out', fill: 'forwards' }));
    texts().forEach((t, k) => anims.push(t.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 450, delay: 1100 + k * 90, easing: 'ease-out', fill: 'forwards' })));
    timer = setTimeout(land, 2150);
  };
  ov.onclick = land;
  play();
}

// ── all badges (sidebar "My Badges" and the Progress card) ───────────────
async function renderBadgesModal() {
  const body = document.getElementById('badgesBody') || document.querySelector('#badgesModal .modal-b');
  if (!body) return;
  const T = ht();
  // Only badges whose content is live (e.g. Lab levels 2–3 stay out until launched)
  const { data: defs, error } = await sb.rpc('api_badges');
  if (error || !Array.isArray(defs)) { body.textContent = T.loadError; return; }
  const earned = new Map(((_me && _me.badges.earned) || []).map(e => [e.id, e]));
  const labsVisible = (typeof LAB_SALES_OPEN !== 'undefined' && LAB_SALES_OPEN) || [...earned.keys()].some(id => id.startsWith('lab-'));
  const cats = ['classes', 'consistency', 'coaching', 'lab', 'birthday'];
  body.innerHTML = cats.map(cat => {
    const items = defs.filter(d => d.category === cat && (earned.has(d.id) || !d.hidden_until_earned) && (cat !== 'lab' || labsVisible));
    if (!items.length) return '';
    return `<div class="ab-cat"><h5>${esc(T.cats[cat])}</h5><div class="ab-grid">${items.map(d => {
      const e = earned.get(d.id);
      return `<div class="ab-item ${e ? '' : 'locked'}" title="${esc(nameOf(d.description))}">${badgeImg(d.id, 72, { locked: !e, count: e?.count })}<small>${esc(nameOf(d.name))}</small></div>`;
    }).join('')}</div></div>`;
  }).join('');
}

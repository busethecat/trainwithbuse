// ============================================================
// Member dashboard pages (loaded after dashboard.html's main script and
// dashboard-home.js). The old drawer menu had ~20 items opening pop-ups;
// they now live as pages with tabs or sections. Nothing was removed:
//   #today                 home (dashboard-home.js)
//   #classes/schedule|upcoming|coaching   ("Classes & Coaching"; 1:1 booking links)
//   #progress/badges|lessons|notes|report
//   #labs/discover|purchases|favorites|remaining   (members with a Lab, or LAB_SALES_OPEN)
//   #inbox                 messages from Buse
//   #profile               personal info, language, email preferences, invite a friend,
//                          help & legal, sign out
//   memberships.html       plan, renewal and the whole purchase history (one place)
//   #me                    mobile "Me" tab: Inbox, My memberships, Profile, Labs, Sign out
// The panels keep their element ids, so the existing render functions work unchanged;
// openModal() for those ids now navigates to the page instead of opening a pop-up.
// ============================================================
const VIEW_T = {
  en: { classes: 'Classes & Coaching', classesSub: 'Four live classes a week and 1:1 sessions with Buse · Berlin time', tSchedule: 'Schedule', tUpcoming: 'Upcoming', tCoaching: '1:1 Coaching',
        coachingH: 'Personal sessions with Buse', coachingP: 'Online via Zoom or in person in Berlin. Request a time and Buse confirms it by email.',
        progress: 'Progress', progressSub: 'Badges, lessons, your journal and your report', tBadges: 'Badges', tLessons: 'Completed lessons', tNotes: 'Notes & body', tJournal: 'Journal', tCycle: 'Cycle', tReport: 'Share report',
        labs: 'Labs', labsSub: 'The Lab System', tDiscover: 'Discover', tPurchases: 'My purchases', tFavs: 'Favorites', tRemaining: 'Remaining lessons',
        discoverH: 'Four Labs, three levels each', discoverP: 'Movement, Sculpt, Strength and Metabolic — each Lab has Foundation, Intermediate and Advanced, with 12 lessons per level.', discoverBtn: 'Explore all Labs',
        inbox: 'Inbox', inboxSub: 'Messages from Buse', profile: 'Profile', kPersonal: 'Personal info', kLang: 'Language', kEmail: 'Email preferences',
        badgeEmails: 'Badge emails', badgeEmailsSub: 'When you earn a new badge', bdayEmails: 'Birthday emails', bdayEmailsSub: 'A note and a small gift on your birthday',
        saved: 'Saved', saveErr: 'Could not save. Please try again.', kInvite: 'Invite a friend', kCoaching: '1:1 Coaching', book: 'Book a session', bookSub: 'Request your 1:1 with Buse',
        myBookings: 'My bookings', myBookingsSub: 'Your session requests', kHistory: 'Purchase history', kHelp: 'Help & legal', contact: 'Contact', terms: 'Terms of use',
        privacy: 'Privacy', myData: 'My data', myDataSub: 'View or delete your data', signOut: 'Sign out' },
  de: { classes: 'Classes & Coaching', classesSub: 'Vier Live-Classes pro Woche und 1:1-Sessions mit Buse · Berliner Zeit', tSchedule: 'Zeitplan', tUpcoming: 'Demnächst', tCoaching: '1:1 Coaching',
        coachingH: 'Persönliche Sessions mit Buse', coachingP: 'Online über Zoom oder vor Ort in Berlin. Frag einen Termin an, Buse bestätigt ihn per E-Mail.',
        progress: 'Fortschritt', progressSub: 'Abzeichen, Lektionen, dein Journal und dein Bericht', tBadges: 'Abzeichen', tLessons: 'Abgeschlossene Lektionen', tNotes: 'Notizen & Körper', tJournal: 'Journal', tCycle: 'Zyklus', tReport: 'Bericht teilen',
        labs: 'Labs', labsSub: 'The Lab System', tDiscover: 'Entdecken', tPurchases: 'Meine Käufe', tFavs: 'Favoriten', tRemaining: 'Offene Lektionen',
        discoverH: 'Vier Labs mit je drei Stufen', discoverP: 'Movement, Sculpt, Strength und Metabolic — jedes Lab hat Foundation, Intermediate und Advanced mit je 12 Lektionen.', discoverBtn: 'Alle Labs ansehen',
        inbox: 'Postfach', inboxSub: 'Nachrichten von Buse', profile: 'Profil', kPersonal: 'Persönliche Daten', kLang: 'Sprache', kEmail: 'E-Mail-Einstellungen',
        badgeEmails: 'Abzeichen-E-Mails', badgeEmailsSub: 'Wenn du ein neues Abzeichen verdienst', bdayEmails: 'Geburtstags-E-Mails', bdayEmailsSub: 'Ein Gruß und ein kleines Geschenk zu deinem Geburtstag',
        saved: 'Gespeichert', saveErr: 'Speichern hat nicht geklappt. Bitte versuch es noch einmal.', kInvite: 'Freundin einladen', kCoaching: '1:1 Coaching', book: 'Session buchen', bookSub: 'Frag deine 1:1-Session mit Buse an',
        myBookings: 'Meine Buchungen', myBookingsSub: 'Deine Session-Anfragen', kHistory: 'Kaufhistorie', kHelp: 'Hilfe & Rechtliches', contact: 'Kontakt', terms: 'Nutzungsbedingungen',
        privacy: 'Datenschutz', myData: 'Meine Daten', myDataSub: 'Daten ansehen oder löschen', signOut: 'Abmelden' },
  tr: { classes: 'Dersler & Koçluk', classesSub: 'Haftada dört canlı ders ve Buse ile birebir seanslar · Berlin saati', tSchedule: 'Program', tUpcoming: 'Yaklaşan', tCoaching: 'Birebir Koçluk',
        coachingH: 'Buse ile kişisel seanslar', coachingP: "Zoom üzerinden online ya da Berlin'de yüz yüze. Bir zaman talep et, Buse e-postayla onaylar.",
        progress: 'İlerleme', progressSub: 'Rozetler, dersler, günlüğün ve raporun', tBadges: 'Rozetler', tLessons: 'Tamamlanan dersler', tNotes: 'Notlar & vücut', tJournal: 'Günlük', tCycle: 'Döngü', tReport: 'Raporu paylaş',
        labs: "Lab'ler", labsSub: 'The Lab System', tDiscover: 'Keşfet', tPurchases: 'Satın aldıklarım', tFavs: 'Favoriler', tRemaining: 'Kalan dersler',
        discoverH: "Dört Lab, her biri üç seviye", discoverP: "Movement, Sculpt, Strength ve Metabolic — her Lab'de Foundation, Intermediate ve Advanced seviyeleri, seviye başına 12 ders.", discoverBtn: "Tüm Lab'leri keşfet",
        inbox: 'Gelen kutusu', inboxSub: "Buse'den mesajlar", profile: 'Profil', kPersonal: 'Kişisel bilgiler', kLang: 'Dil', kEmail: 'E-posta tercihleri',
        badgeEmails: 'Rozet e-postaları', badgeEmailsSub: 'Yeni bir rozet kazandığında', bdayEmails: 'Doğum günü e-postaları', bdayEmailsSub: 'Doğum gününde bir not ve küçük bir hediye',
        saved: 'Kaydedildi', saveErr: 'Kaydedilemedi. Lütfen tekrar dene.', kInvite: 'Arkadaşını davet et', kCoaching: 'Birebir Koçluk', book: 'Seans ayırt', bookSub: 'Buse ile birebir seans talep et',
        myBookings: 'Rezervasyonlarım', myBookingsSub: 'Seans taleplerin', kHistory: 'Satın alma geçmişi', kHelp: 'Yardım & yasal', contact: 'İletişim', terms: 'Kullanım koşulları',
        privacy: 'Gizlilik', myData: 'Verilerim', myDataSub: 'Verilerini gör veya sil', signOut: 'Çıkış yap' },
};
const vt = () => VIEW_T[lang] || VIEW_T.en;

// Pop-up → page. The pop-up's body element moves into the page once, at load.
const MOVED_PANELS = {
  liveClassesModal: 'hostSchedule', upcomingModal: 'hostUpcoming',
  badgesModal: 'hostBadges', completedModal: 'hostCompleted', notesModal: 'hostNotes', progressReportModal: 'hostReport',
  purchasesModal: 'hostPurchases', favsModal: 'hostFavs', remainingModal: 'hostRemaining',
  profileModal: 'hostProfile', referralModal: 'hostReferral',
};
const MODAL_ROUTES = {
  liveClassesModal: 'classes/schedule', upcomingModal: 'classes/upcoming',
  badgesModal: 'progress/badges', completedModal: 'progress/lessons', notesModal: 'progress/notes', progressReportModal: 'progress/report',
  purchasesModal: 'labs/purchases', favsModal: 'labs/favorites', remainingModal: 'labs/remaining',
  profileModal: 'profile', referralModal: 'profile',
};
const TABS = { classes: ['schedule', 'upcoming', 'coaching'], progress: ['badges', 'lessons', 'notes', 'cycle', 'report'], labs: ['discover', 'purchases', 'favorites', 'remaining'] };
// What each page / tab draws when it is shown (the same functions the pop-ups used)
const PANEL_RENDER = {
  'classes/schedule': () => renderLiveClasses(),
  'classes/upcoming': () => renderUpcomingModal(),
  'progress/badges': () => renderBadgesModal(),
  'progress/lessons': () => renderCompleted(),
  'progress/notes': () => (typeof W !== 'undefined' && W ? wbRenderJournal() : renderNotes()),
  'progress/cycle': () => wbRenderCycle(),
  'progress/report': () => renderProgressReport(),
  'labs/purchases': () => renderPurchases(),
  'labs/favorites': () => renderFavs(),
  'labs/remaining': () => renderRemaining(),
  inbox: () => markInboxRead(),
  profile: () => { loadProfile(); renderReferralModal(); renderPrefs(); wbRenderProfile(); },
  me: () => renderMe(),
};

for (const [modal, host] of Object.entries(MOVED_PANELS)) {
  const body = document.querySelector(`#${modal} .modal-b`), target = document.getElementById(host);
  if (body && target) { target.appendChild(body); document.getElementById(modal).remove(); }
}

function labsVisible() {
  const ownsLab = typeof _purchases !== 'undefined' && [..._purchases].some(id => ['movement', 'sculpt', 'strength', 'metabolic'].some(l => id === l || id.startsWith(l + '-')));
  return (typeof LAB_SALES_OPEN !== 'undefined' && LAB_SALES_OPEN) || ownsLab;
}
const isDesktop = () => window.matchMedia('(min-width: 768px)').matches;   // rail / sidebar shown: no separate Me page

function currentRoute() {
  let [view, tab] = (location.hash.replace(/^#/, '') || 'today').split('/');
  if (!document.querySelector(`.view[data-view="${CSS.escape(view)}"]`)) view = 'today';
  if (view === 'labs' && !labsVisible()) view = 'today';
  if (view === 'me' && isDesktop()) view = 'profile';          // the sidebar already lists everything
  if (TABS[view] && !TABS[view].includes(tab)) {
    tab = view === 'classes' && _purchases.has('live-lab-classes') ? 'upcoming' : TABS[view][0];
  }
  return { view, tab: TABS[view] ? tab : null };
}

function showRoute() {
  const { view, tab } = currentRoute();
  document.querySelectorAll('.view').forEach(v => { v.hidden = v.dataset.view !== view; });
  if (tab) {
    document.querySelectorAll(`.vtabs[data-tabs="${view}"] button`).forEach(b => {
      const on = b.dataset.tab === tab; b.classList.toggle('on', on); b.setAttribute('aria-selected', on);
    });
    document.querySelectorAll(`.view[data-view="${view}"] .vpanel`).forEach(p => { p.hidden = p.dataset.panel !== `${view}/${tab}`; });
  }
  if (window.MemberShell) MemberShell.setActive(view);
  if (window._loaded) {
    const key = tab ? `${view}/${tab}` : view;
    try { PANEL_RENDER[key] && PANEL_RENDER[key](); } catch (e) { console.error('Page render failed:', key, e); }
  }
}

function go(route) {
  if (location.hash === '#' + route) showRoute(); else location.hash = route;
}

// Pop-ups that became pages navigate instead; the rest (FAQ, legal, My data, booking…) stay pop-ups
const _openModalPopup = openModal;
openModal = function (id) {
  // Purchase history lives in My memberships only
  if (id === 'invoicesModal') { location.href = 'memberships.html'; return; }
  if (MODAL_ROUTES[id]) {
    const sameView = (location.hash.replace(/^#/, '') || 'today').split('/')[0] === MODAL_ROUTES[id].split('/')[0];
    go(MODAL_ROUTES[id]);
    if (!sameView) window.scrollTo(0, 0);
    return;
  }
  _openModalPopup(id);
};

document.querySelectorAll('.vtabs').forEach(bar => bar.addEventListener('click', e => {
  const b = e.target.closest('button[data-tab]');
  if (b) go(`${bar.dataset.tabs}/${b.dataset.tab}`);
}));
window.addEventListener('hashchange', () => { showRoute(); window.scrollTo(0, 0); });

// ── texts ──────────────────────────────────────────────────────────────
function applyViewTexts() {
  const T = vt();
  document.querySelectorAll('[data-vt]').forEach(el => { if (T[el.dataset.vt] !== undefined) el.textContent = T[el.dataset.vt]; });
  if (typeof wbSyncTabs === 'function') wbSyncTabs();
}

// ── Profile: email preferences (set_member_settings) ───────────────────
function renderPrefs() {
  const T = vt(), st = (typeof _me !== 'undefined' && _me && _me.member.settings) || { badge_emails: true, birthday_emails: true };
  const row = (key, label, sub) => `<label class="vswitch"><span>${esc(label)}<small>${esc(sub)}</small></span>
    <input type="checkbox" ${st[key] !== false ? 'checked' : ''} onchange="savePref('${key}', this)"></label>`;
  const reviewOn = typeof W !== 'undefined' && W ? W.review_emails !== false : true, R = typeof W !== 'undefined' && W && typeof wt === 'function' ? wt() : null;
  document.getElementById('prefsBox').innerHTML = row('badge_emails', T.badgeEmails, T.badgeEmailsSub) + row('birthday_emails', T.bdayEmails, T.bdayEmailsSub)
    + (R ? `<label class="vswitch"><span>${esc(R.reviewEmails)}<small>${esc(R.reviewEmailsS)}</small></span><input type="checkbox" ${reviewOn ? 'checked' : ''} onchange="saveReviewPref(this)"></label>` : '');
}
async function saveReviewPref(input) {
  const T = vt(), msg = document.getElementById('prefsMsg');
  input.disabled = true;
  const { error } = await sb.rpc('set_review_emails', { p_on: input.checked });
  input.disabled = false;
  if (error) { input.checked = !input.checked; msg.textContent = T.saveErr; return; }
  if (W) W.review_emails = input.checked;
  msg.textContent = T.saved; setTimeout(() => { msg.textContent = ''; }, 2500);
}
async function savePref(key, input) {
  const T = vt(), msg = document.getElementById('prefsMsg');
  input.disabled = true; msg.textContent = '';
  const { error } = await sb.rpc('set_member_settings', { [`p_${key}`]: input.checked });
  input.disabled = false;
  if (error) { console.error('Saving email preference failed:', error.message); input.checked = !input.checked; msg.style.color = 'var(--twb-rose-dark)'; msg.textContent = T.saveErr; return; }
  if (_me) _me.member.settings[key] = input.checked;
  msg.style.color = ''; msg.textContent = T.saved;
  setTimeout(() => { msg.textContent = ''; }, 2500);
}

// ── Me (mobile) ────────────────────────────────────────────────────────
function renderMe() {
  const T = vt(), S = MemberShell.T[lang] || MemberShell.T.en, I = MemberShell.ICON, m = MemberShell.member;
  document.getElementById('meAvatar').textContent = (m.name || '·').charAt(0).toUpperCase();
  document.getElementById('meName').textContent = m.name || '—';
  document.getElementById('mePlan').textContent = m.label;
  const unread = !!document.querySelector('.shell-tabbar [data-dot]:not([hidden])');
  const item = (href, icon, label, extra = '') => `<a href="${href}">${I[icon]}<span>${esc(label)}</span>${extra}<span class="go">›</span></a>`;
  document.getElementById('meList').innerHTML =
    item('#inbox', 'inbox', S.inbox, unread ? '<span class="shell-dot"></span>' : '')
    + item('memberships.html', 'card', S.memberships)
    + item('#profile', 'user', S.profile)
    + (labsVisible() ? item('#labs', 'lab', S.labs) : '')
    + `<button type="button" class="danger" onclick="logout()">${I.out}<span>${esc(T.signOut)}</span></button>`;
}

// ── after the data has loaded (called at the end of loadData) ──────────
function onDashboardData() {
  MemberShell.setLabs(labsVisible());
  const live = _me && _me.member.has_live_classes && _me.membership && ['active', 'trialing', 'paid', 'past_due'].includes(_me.membership.status);
  MemberShell.setMember({ plan: live ? _me.membership.plan || 'standard' : null });
  showRoute();
}

MemberShell.mount({ active: currentRoute().view, onDashboard: true });
applyViewTexts();
showRoute();

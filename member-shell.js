// ============================================================
// Member area navigation (dashboard.html, memberships.html)
// Desktop ≥ 1024 px: dark sidebar — Today · Live Classes · Progress · Labs · Inbox |
// My memberships · Profile, member block at the bottom.
// Mobile: top bar (logo + inbox) and bottom tabs — Today · Classes · Progress · Me.
// Design: design-preview/v1-reference.html. Labs shows only for members with a Lab
// or once LAB_SALES_OPEN is true.
//
// MemberShell.mount({ active, onDashboard })   draw it (active = view id)
// MemberShell.setActive(view)                   highlight another item
// MemberShell.setMember({ name, plan })         name + plan in the sidebar / Me page
// MemberShell.setLabs(bool) · setUnread(bool)
// ============================================================
(function () {
  const ICON = {
    home: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/></svg>',
    cal: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
    medal: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="12" cy="13" r="7"/><circle cx="12" cy="13" r="3.5"/><path d="M8 3l2 4M16 3l-2 4"/></svg>',
    lab: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.7 3h10.6a2 2 0 0 0 1.7-3l-5-9V3"/><path d="M7.5 14h9"/></svg>',
    inbox: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><path d="M3 13l3-8h12l3 8v6H3z"/><path d="M3 13h5l1 3h6l1-3h5"/></svg>',
    card: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="M3 10h18"/></svg>',
    user: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg>',
    bell: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/></svg>',
    out: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3"/><path d="M10 17l-5-5 5-5M5 12h11"/></svg>',
  };
  const T = {
    en: { today: 'Today', classes: 'Classes & Coaching', classesShort: 'Classes', progress: 'Progress', labs: 'Labs', inbox: 'Inbox', memberships: 'My memberships', profile: 'Profile', me: 'Me', signOut: 'Sign out', member: 'Member', founding: 'Founding member', standard: 'Live Classes member', nav: 'Member area' },
    de: { today: 'Heute', classes: 'Classes & Coaching', classesShort: 'Classes', progress: 'Fortschritt', labs: 'Labs', inbox: 'Postfach', memberships: 'Meine Mitgliedschaften', profile: 'Profil', me: 'Ich', signOut: 'Abmelden', member: 'Mitglied', founding: 'Founding Member', standard: 'Live-Classes-Mitglied', nav: 'Mitgliederbereich' },
    tr: { today: 'Bugün', classes: 'Dersler & Koçluk', classesShort: 'Dersler', progress: 'İlerleme', labs: "Lab'ler", inbox: 'Gelen kutusu', memberships: 'Üyeliklerim', profile: 'Profil', me: 'Ben', signOut: 'Çıkış yap', member: 'Üye', founding: 'Kurucu üye', standard: 'Live Classes üyesi', nav: 'Üye alanı' },
  };
  // Views that the "Me" tab stands for on mobile
  const ME_VIEWS = ['me', 'inbox', 'profile', 'labs', 'memberships'];
  const state = { active: 'today', onDashboard: true, labs: false, unread: false, name: '', plan: null };
  const lang = () => {
    const l = (typeof window.lang === 'string' && window.lang) || localStorage.getItem('twb_lang') || 'en';
    return T[l] ? l : 'en';
  };
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const href = view => (view === 'memberships' ? 'memberships.html' : state.onDashboard ? `#${view}` : `dashboard.html#${view}`);
  const planLabel = t => (state.plan === 'founding' ? t.founding : state.plan ? t.standard : t.member);

  function render() {
    if (!document.getElementById('shellSide')) return;   // not mounted yet
    const t = T[lang()];
    const a = (view, icon, label, extra = '') =>
      `<a href="${href(view)}" data-view="${view}" class="${state.active === view ? 'on' : ''}" ${state.active === view ? 'aria-current="page"' : ''}>${ICON[icon]}<span>${esc(label)}</span>${extra}</a>`;
    const dot = `<span class="shell-dot" data-dot ${state.unread ? '' : 'hidden'}></span>`;
    const initial = esc((state.name || '·').trim().charAt(0).toUpperCase());
    document.getElementById('shellSide').innerHTML = `
      <a class="d-logo" href="index.html" style="padding:0;background:none">BUSE</a>
      ${a('today', 'home', t.today)}${a('classes', 'cal', t.classes)}${a('progress', 'medal', t.progress)}
      ${state.labs ? a('labs', 'lab', t.labs) : ''}${a('inbox', 'inbox', t.inbox, dot)}
      <div class="side-sep"></div>
      ${a('memberships', 'card', t.memberships)}${a('profile', 'user', t.profile)}
      <div class="side-member"><div class="avatar">${initial}</div><div class="side-member-text"><b>${esc(state.name || '—')}</b><span>${esc(planLabel(t))}</span></div></div>`;
    document.getElementById('shellTop').innerHTML = `<a class="d-logo" href="index.html">BUSE</a>
      <a class="d-iconbtn" href="${href('inbox')}" aria-label="${esc(t.inbox)}">${ICON.bell}${dot}</a>`;
    const tab = (view, icon, label, on, extra = '') => `<a href="${href(view)}" data-view="${view}" class="${on ? 'on' : ''}" ${on ? 'aria-current="page"' : ''}>${ICON[icon]}${esc(label)}${extra}</a>`;
    document.getElementById('shellTabbar').innerHTML =
      tab('today', 'home', t.today, state.active === 'today') + tab('classes', 'cal', t.classesShort, state.active === 'classes')
      + tab('progress', 'medal', t.progress, state.active === 'progress') + tab('me', 'user', t.me, ME_VIEWS.includes(state.active), dot);
    document.getElementById('shellSide').setAttribute('aria-label', t.nav);
    document.getElementById('shellTabbar').setAttribute('aria-label', t.nav);
  }

  window.MemberShell = {
    T, ICON, ME_VIEWS,
    mount(opts = {}) {
      Object.assign(state, opts);
      if (!document.getElementById('shellSide')) {
        const side = document.createElement('nav'); side.id = 'shellSide'; side.className = 'shell-side';
        const top = document.createElement('header'); top.id = 'shellTop'; top.className = 'shell-top';
        const bar = document.createElement('nav'); bar.id = 'shellTabbar'; bar.className = 'shell-tabbar';
        document.body.prepend(top); document.body.prepend(side); document.body.append(bar);
        document.body.classList.add('has-shell');
      }
      render();
    },
    setActive(view) { state.active = view; render(); },
    setMember({ name, plan } = {}) { if (name !== undefined) state.name = name; if (plan !== undefined) state.plan = plan; render(); },
    setLabs(on) { state.labs = !!on; render(); },
    // Pages without the dashboard's inbox code: unread = a message in messages.json not yet
    // marked read on this device (same storage key as the dashboard's Inbox page)
    async checkInbox(userId) {
      try {
        const res = await fetch('/messages.json?v=' + Date.now());
        if (!res.ok) return;
        const msgs = (await res.json()).messages || [];
        const read = new Set(JSON.parse(localStorage.getItem('twb_read_msgs_' + (userId || '')) || '[]'));
        this.setUnread(msgs.some(m => !read.has(m.id)));
      } catch (e) { /* no dot */ }
    },
    setUnread(on) { state.unread = !!on; document.querySelectorAll('[data-dot]').forEach(d => { d.hidden = !state.unread; }); },
    rerender: render,
    get labs() { return state.labs; },
    get member() { return { name: state.name, plan: state.plan, label: planLabel(T[lang()]) }; },
  };
})();

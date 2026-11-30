// Email Capture Worker — v2.1 (email labels uppercased per language in the HTML, <html lang>)
// Source of truth: workers/email-capture/worker.js in the site repo.
// Deployed separately in the Cloudflare dashboard (paste-deploy; not part of the site build).
//
// Lab System waitlist, quiz result by email and (later) the homepage newsletter.
// Double opt-in: the only email a sign-up triggers is a confirmation email with a
// one-time link. Nothing is stored as "subscribed" until that link is confirmed.
// No discount codes in any email.
//
// Routes (JSON; requests from the website must come from trainwithbuse.com):
//   POST /             { email, source: lab-waitlist|quiz|homepage, lang, consent: true,
//                        newsletter?: bool (quiz), plan (quiz: one of PLAN_TITLES), website: '' (honeypot) }
//   POST /confirm      { token }  → confirmed (quiz: the result email is sent now)
//   POST /unsubscribe  { token }  or ?t=<token> (one-click List-Unsubscribe from mail apps)
// Scheduled (cron "0 * * * *", hourly): 08:00 Berlin → yesterday's numbers to Buse via the
//   outbox (one email a day, counts only, nothing if there was no activity);
//   03:00 Berlin → cleanup (request log after 7 days, unconfirmed sign-ups after 30 days).
//
// Abuse protection: Origin check, honeypot field, per-IP and per-address rate limits and at
// most one confirmation email per address per 24 h (all enforced in the database:
// newsletter_subscribe()), every user value escaped before it goes into HTML.
//
// Required environment variables (Cloudflare → Worker → Settings → Variables and Secrets):
//   SUPABASE_URL           https://<project>.supabase.co, no trailing slash
//   SUPABASE_SERVICE_KEY   Supabase secret key (sb_secret_…)
//   RESEND_API_KEY         Resend API key (sends from hello@trainwithbuse.com)

const SITE = 'https://trainwithbuse.com';
const SELF = 'https://email-capture.trainwithbuse.workers.dev';
const FROM = 'Buse <hello@trainwithbuse.com>';
const ADMIN_EMAIL = 'hello@trainwithbuse.com';
const ALLOWED_ORIGINS = ['https://trainwithbuse.com', 'https://www.trainwithbuse.com'];
const REQUIRED_ENV = ['SUPABASE_URL', 'SUPABASE_SERVICE_KEY', 'RESEND_API_KEY'];
const SOURCES = ['lab-waitlist', 'quiz', 'homepage'];
const CONSENT_VERSION = 'v1-2026-12';

// The checkbox texts as shown on the site (stored with every sign-up; keep in sync with the forms)
const CONSENT = {
  'lab-waitlist': {
    en: "Email me when The Lab System opens. I can unsubscribe at any time. Details in the privacy policy.",
    de: 'Schickt mir eine E-Mail, wenn The Lab System startet. Ich kann mich jederzeit abmelden. Details in der Datenschutzerklärung.',
    tr: 'The Lab System açıldığında bana e-posta gönderin. İstediğim zaman abonelikten çıkabilirim. Ayrıntılar gizlilik politikasında.',
  },
  quiz: {
    en: 'Email me my quiz result. I can unsubscribe at any time. Details in the privacy policy.',
    de: 'Schickt mir mein Quiz-Ergebnis per E-Mail. Ich kann mich jederzeit abmelden. Details in der Datenschutzerklärung.',
    tr: 'Test sonucumu bana e-postayla gönderin. İstediğim zaman abonelikten çıkabilirim. Ayrıntılar gizlilik politikasında.',
  },
  quizNewsletter: {
    en: "Also send me Buse's training tips by email (newsletter, optional).",
    de: 'Schickt mir außerdem Buses Trainingstipps per E-Mail (Newsletter, freiwillig).',
    tr: "Ayrıca Buse'nin antrenman ipuçlarını e-postayla gönderin (bülten, isteğe bağlı).",
  },
  homepage: {
    en: "Send me Buse's newsletter. I can unsubscribe at any time. Details in the privacy policy.",
    de: 'Schickt mir Buses Newsletter. Ich kann mich jederzeit abmelden. Details in der Datenschutzerklärung.',
    tr: "Bana Buse'nin bültenini gönderin. İstediğim zaman abonelikten çıkabilirim. Ayrıntılar gizlilik politikasında.",
  },
};

// Quiz result titles (same as `results` in quiz.html). The email only ever uses these fixed titles,
// never text sent by the browser.
const PLAN_TITLES = {
  inperson: { en: 'In-Person Personal Training', de: 'Personal Training vor Ort', tr: 'Yüz Yüze Kişisel Antrenman' },
  online: { en: '1:1 Online Coaching', de: '1:1 Online Coaching', tr: '1:1 Online Koçluk' },
  group: { en: 'Live Classes', de: 'Live Classes', tr: 'Live Classes' },
  movement: { en: 'Movement Lab', de: 'Movement Lab', tr: 'Movement Lab' },
  sculpt: { en: 'Sculpt Lab', de: 'Sculpt Lab', tr: 'Sculpt Lab' },
  strength: { en: 'Strength Lab', de: 'Strength Lab', tr: 'Strength Lab' },
  program: { en: 'Movement Lab — Start Here', de: 'Movement Lab — Starte hier', tr: 'Movement Lab — Buradan Başla' },
};

// ── helpers ─────────────────────────────────────────────────────────────
const langOf = l => (['en', 'de', 'tr'].includes(l) ? l : 'en');
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pageFor = (base, lang) => `${SITE}/${base}${lang === 'en' ? '' : '-' + lang}.html`;
function berlinDate(d = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}
function berlinHour(d = new Date()) {
  return Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Berlin', hour: '2-digit', hour12: false }).format(d));
}
function cors(request) {
  const origin = request.headers.get('Origin');
  return {
    'Access-Control-Allow-Origin': ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0],
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Vary': 'Origin',
  };
}
const json = (request, body, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors(request), 'Content-Type': 'application/json' } });
const isUuid = v => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(v || ''));

// IP only as a salted hash (rate limiting); the salt is not secret, it just keeps raw IPs out of the table
async function ipHash(request) {
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`twb-email-capture:${ip}`));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}

// ── Supabase (service key; same pattern as member-api) ──────────────────
function sbHeaders(env, extra = {}) {
  const key = env.SUPABASE_SERVICE_KEY;
  const isJwt = key.split('.').length === 3 && key.startsWith('eyJ');
  return { apikey: key, ...(isJwt ? { Authorization: `Bearer ${key}` } : {}), 'Content-Type': 'application/json', ...extra };
}
async function sbRpc(env, fn, args = {}) {
  const res = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/${fn}`, { method: 'POST', headers: sbHeaders(env), body: JSON.stringify(args) });
  const text = await res.text();
  if (!res.ok) {
    let msg = text; try { msg = JSON.parse(text).message || text; } catch { /* plain text */ }
    const err = new Error(`Supabase rpc ${fn} → HTTP ${res.status} ${String(msg).slice(0, 200)}`);
    err.dbMessage = String(msg);
    throw err;
  }
  return text ? JSON.parse(text) : null;
}
async function sbInsert(env, table, rows, onConflict) {
  const res = await fetch(`${env.SUPABASE_URL}/rest/v1/${table}${onConflict ? `?on_conflict=${onConflict}` : ''}`, {
    method: 'POST', headers: sbHeaders(env, { Prefer: `return=minimal${onConflict ? ',resolution=ignore-duplicates' : ''}` }), body: JSON.stringify(rows),
  });
  if (!res.ok) throw new Error(`Supabase insert ${table} → HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
}

// ── Emails ──────────────────────────────────────────────────────────────
// Email clients (Gmail) apply CSS text-transform with the reader's locale, so "Confirm" became
// "CONFİRM" for Turkish readers. Labels are therefore uppercased in the HTML itself, in the email's
// language, and <html lang> is set. Entities (&amp; …) are left untouched. Safe to run twice.
function localizeHtml(html, lang) {
  const L = ['en', 'de', 'tr'].includes(lang) ? lang : 'en';
  return String(html)
    .replace(/<html>/, `<html lang="${L}">`)
    .replace(/(<[a-z][a-z0-9]*\b[^>]*?style="[^"]*?)text-transform:\s*uppercase;?([^"]*"[^>]*>)([^<]*)/gi,
      (m, open, rest, text) => open + rest + text.replace(/(&#?[a-z0-9]+;)|([^&]+)/gi, (t, ent, plain) => ent || plain.toLocaleUpperCase(L)));
}

function shell(inner, footer) {
  return `<!DOCTYPE html><html><body style="font-family:Arial,sans-serif;background:#F5EBE0;padding:32px 16px;margin:0;">
<table width="560" cellpadding="0" cellspacing="0" style="background:#fff;border-radius:20px;overflow:hidden;margin:0 auto;max-width:100%;">
  <tr><td style="background:#2D2A2E;padding:24px 32px;"><div style="font-family:Georgia,serif;font-size:20px;color:#FDF6F0;letter-spacing:3px;font-weight:600;">BUSE</div></td></tr>
  <tr><td style="padding:36px 32px 32px;">${inner}</td></tr>
  <tr><td style="padding:16px 32px;border-top:1px solid #F5EBE0;font-size:11px;color:#9A9297;line-height:1.6;">${footer}</td></tr>
</table></body></html>`;
}
const P = t => `<p style="font-size:14px;color:#4A4548;line-height:1.7;margin:0 0 16px;">${t}</p>`;
const H = t => `<div style="font-family:Georgia,serif;font-size:26px;color:#2D2A2E;line-height:1.25;margin-bottom:16px;">${t}</div>`;
const BTN = (label, href) => `<div style="text-align:center;margin:26px 0;"><a href="${href}" style="display:inline-block;padding:14px 30px;background:#2D2A2E;color:#FDF6F0;font-size:12px;letter-spacing:1.5px;text-transform:uppercase;text-decoration:none;border-radius:50px;">${label}</a></div>`;
const CONTACT = 'Train With Buse · Berlin · hello@trainwithbuse.com';

const COPY = {
  confirm: {
    en: { subject: 'Please confirm your email — Train With Buse', h: 'One click to confirm.', btn: 'Confirm my email',
          why: { 'lab-waitlist': 'You asked to be told when The Lab System opens. Please confirm your email address so we know it was really you.',
                 quiz: 'You asked for your quiz result by email. Please confirm your email address and we will send it right away.',
                 homepage: "You signed up for Buse's newsletter. Please confirm your email address to start receiving it." },
          ignore: "If this wasn't you, just ignore this email — nothing happens and we won't write again.", valid: 'The link is valid for 7 days.' },
    de: { subject: 'Bitte bestätige deine E-Mail — Train With Buse', h: 'Ein Klick zur Bestätigung.', btn: 'E-Mail bestätigen',
          why: { 'lab-waitlist': 'Du möchtest erfahren, wann The Lab System startet. Bitte bestätige deine E-Mail-Adresse, damit wir wissen, dass du es wirklich warst.',
                 quiz: 'Du möchtest dein Quiz-Ergebnis per E-Mail bekommen. Bitte bestätige deine E-Mail-Adresse, dann schicken wir es dir sofort.',
                 homepage: 'Du hast dich für Buses Newsletter angemeldet. Bitte bestätige deine E-Mail-Adresse, um ihn zu erhalten.' },
          ignore: 'Wenn du das nicht warst, ignoriere diese E-Mail einfach — es passiert nichts, und wir schreiben dir nicht wieder.', valid: 'Der Link ist 7 Tage gültig.' },
    tr: { subject: 'Lütfen e-postanı onayla — Train With Buse', h: 'Onaylamak için tek tık.', btn: 'E-postamı onayla',
          why: { 'lab-waitlist': 'The Lab System açıldığında haber almak istedin. Gerçekten sen olduğunu bilmemiz için lütfen e-posta adresini onayla.',
                 quiz: 'Test sonucunu e-postayla almak istedin. E-posta adresini onayla, sonucunu hemen gönderelim.',
                 homepage: "Buse'nin bültenine kaydoldun. Bülteni almaya başlamak için lütfen e-posta adresini onayla." },
          ignore: 'Bu sen değilsen bu e-postayı yok say — hiçbir şey olmaz ve sana tekrar yazmayız.', valid: 'Bağlantı 7 gün geçerlidir.' },
  },
  result: {
    en: { subject: 'Your quiz result — Train With Buse', h: 'Your quiz result', p: t => `Based on your answers, the best fit for you is <b>${t}</b>.`,
          p2: 'Every plan is designed by Buse and built on movement and training science. Take a look whenever you are ready — no pressure.', btn: 'See the plans',
          why: 'You get this email because you asked for your quiz result.', off: 'Unsubscribe' },
    de: { subject: 'Dein Quiz-Ergebnis — Train With Buse', h: 'Dein Quiz-Ergebnis', p: t => `Nach deinen Antworten passt am besten zu dir: <b>${t}</b>.`,
          p2: 'Alle Pläne sind von Buse entwickelt und basieren auf Bewegungs- und Trainingswissenschaft. Schau sie dir an, wann immer du bereit bist — ganz ohne Druck.', btn: 'Pläne ansehen',
          why: 'Du bekommst diese E-Mail, weil du dein Quiz-Ergebnis angefordert hast.', off: 'Abmelden' },
    tr: { subject: 'Test sonucun — Train With Buse', h: 'Test sonucun', p: t => `Cevaplarına göre sana en uygun olan: <b>${t}</b>.`,
          p2: 'Tüm planlar Buse tarafından tasarlandı ve hareket ile antrenman bilimine dayanıyor. Hazır olduğunda göz at — acele yok.', btn: 'Planları gör',
          why: 'Bu e-postayı test sonucunu istediğin için alıyorsun.', off: 'Abonelikten çık' },
  },
};

async function sendEmail(env, to, subject, html, unsubscribeToken) {
  const headers = unsubscribeToken ? {
    'List-Unsubscribe': `<${SELF}/unsubscribe?t=${unsubscribeToken}>, <mailto:${ADMIN_EMAIL}?subject=unsubscribe>`,
    'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
  } : undefined;
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: FROM, to: [to], reply_to: ADMIN_EMAIL, subject, html, ...(headers ? { headers } : {}) }),
  });
  if (!res.ok) throw new Error(`Resend failed: ${res.status} ${(await res.text()).slice(0, 200)}`);
}

function confirmEmail(lang, source, token) {
  const c = COPY.confirm[lang];
  const link = `${SITE}/email.html?a=confirm&t=${token}&lang=${lang}`;
  return { subject: c.subject, html: localizeHtml(shell(H(c.h) + P(c.why[source] || c.why.homepage) + BTN(c.btn, link) + P(c.valid) + P(c.ignore), CONTACT), lang) };
}
function resultEmail(lang, plan, unsubscribeToken) {
  const c = COPY.result[lang], title = PLAN_TITLES[plan][lang];
  const off = `${SITE}/email.html?a=unsub&t=${unsubscribeToken}&lang=${lang}`;
  return { subject: c.subject, html: localizeHtml(shell(H(c.h) + P(c.p(esc(title))) + P(c.p2) + BTN(c.btn, pageFor('plans', lang)),
    `${c.why} <a href="${off}" style="color:#9B6B6F">${c.off}</a> · ${CONTACT}`), lang) };
}

// ── Routes ──────────────────────────────────────────────────────────────
async function routeSubscribe(request, env) {
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') return json(request, { error: 'invalid_request' }, 400);
  if (body.website) return json(request, { ok: true });                         // honeypot: pretend it worked
  const email = String(body.email || '').trim().toLowerCase().slice(0, 254);
  const source = SOURCES.includes(body.source) ? body.source : null;
  const lang = langOf(body.lang);
  if (!source || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json(request, { error: 'invalid_input' }, 400);
  if (body.consent !== true) return json(request, { error: 'consent_required' }, 400);
  const plan = Object.hasOwn(PLAN_TITLES, body.plan) ? body.plan : null;
  if (source === 'quiz' && !plan) return json(request, { error: 'invalid_input' }, 400);

  const newsletter = source === 'quiz' ? body.newsletter === true : source === 'homepage';
  const consentText = CONSENT[source][lang] + (source === 'quiz' && newsletter ? ` + ${CONSENT.quizNewsletter[lang]}` : '');
  const meta = source === 'quiz'
    ? { quiz: { plan, at: new Date().toISOString(), consent: consentText, consent_version: `quiz-${CONSENT_VERSION}` }, ...(newsletter ? { newsletter: true } : {}) }
    : source === 'homepage' ? { newsletter: true } : {};

  let r;
  try {
    r = await sbRpc(env, 'newsletter_subscribe', { p_email: email, p_source: source, p_lang: lang, p_consent_text: consentText,
      p_consent_version: `${source}-${CONSENT_VERSION}`, p_ip_hash: await ipHash(request), p_meta: meta });
  } catch (err) {
    if (/invalid_email/.test(err.dbMessage || '')) return json(request, { error: 'invalid_input' }, 400);
    throw err;
  }
  if (r.result === 'rate_limited') return json(request, { error: 'too_many_requests' }, 429);
  if (r.result === 'send') {
    const m = confirmEmail(langOf(r.lang), source, r.confirm_token);
    await sendEmail(env, email, m.subject, m.html);
  } else if (r.result === 'already' && r.send_result) {
    const m = resultEmail(lang, plan, r.unsubscribe_token);
    await sendEmail(env, email, m.subject, m.html, r.unsubscribe_token);
  }
  // Same answer whether the address is new, pending or already confirmed
  return json(request, { ok: true });
}

async function routeConfirm(request, env) {
  const body = await request.json().catch(() => ({}));
  if (!isUuid(body.token)) return json(request, { ok: false }, 400);
  const r = await sbRpc(env, 'newsletter_confirm', { p_token: body.token });
  if (!r.ok) return json(request, { ok: false }, 404);
  const quiz = r.meta && r.meta.quiz;
  if ((r.sources || []).includes('quiz') && quiz && Object.hasOwn(PLAN_TITLES, quiz.plan)) {
    try {
      const m = resultEmail(langOf(r.lang), quiz.plan, r.unsubscribe_token);
      await sendEmail(env, r.email, m.subject, m.html, r.unsubscribe_token);
    } catch (err) { console.error(`Quiz result email failed: ${err.message}`); }
  }
  return json(request, { ok: true, sources: r.sources });
}

async function routeUnsubscribe(request, env, url) {
  const body = request.headers.get('Content-Type')?.includes('application/json') ? await request.json().catch(() => ({})) : {};
  const token = body.token || url.searchParams.get('t');
  if (!isUuid(token)) return json(request, { ok: false }, 400);
  const r = await sbRpc(env, 'newsletter_unsubscribe', { p_token: token });
  return json(request, { ok: !!r.ok }, r.ok ? 200 : 404);
}

// ── Daily summary (via the outbox, sent by member-api) and cleanup ─────
async function runHourly(env) {
  const hour = berlinHour();
  if (hour === 8) {
    const y = new Date(Date.now() - 24 * 3600 * 1000), day = berlinDate(y);
    const s = await sbRpc(env, 'newsletter_daily_summary', { p_day: day });
    if (s && (s.signups || s.confirmed || s.unsubscribed)) {
      const forms = Object.entries(s.confirmed_by_form || {}).map(([k, v]) => `${k} ${v}`).join(', ') || '—';
      await sbInsert(env, 'outbox', [{ kind: 'email_admin_notice', dedupe_key: `newsletter-summary:${day}`, payload: {
        subject: `Email sign-ups ${day}: ${s.signups} new, ${s.confirmed} confirmed`,
        day, new_signups: s.signups, confirmed: s.confirmed, unsubscribed: s.unsubscribed, confirmed_by_form: forms,
        lab_waitlist_confirmed_total: s.lab_waitlist_total, all_confirmed_total: s.confirmed_total,
        where: 'Supabase → Table editor → newsletter_subscribers' } }], 'dedupe_key');
    }
    console.log(`newsletter summary ${day}: ${JSON.stringify(s)}`);
  }
  if (hour === 3) console.log(`newsletter cleanup: ${JSON.stringify(await sbRpc(env, 'newsletter_cleanup'))}`);
}

async function route(request, env) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '') || '/';
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(request) });
  if (request.method !== 'POST') return json(request, { error: 'method_not_allowed' }, 405);

  // One-click unsubscribe from mail apps (RFC 8058) comes without an Origin header
  if (path === '/unsubscribe') return routeUnsubscribe(request, env, url);

  // Everything else only from the website
  if (!ALLOWED_ORIGINS.includes(request.headers.get('Origin'))) return json(request, { error: 'forbidden' }, 403);
  if (path === '/') return routeSubscribe(request, env);
  if (path === '/confirm') return routeConfirm(request, env);
  return json(request, { error: 'not_found' }, 404);
}

function configProblem(env) {
  const missing = REQUIRED_ENV.filter(name => !env[name]);
  return missing.length ? `missing environment variable(s) ${missing.join(', ')}` : null;
}

export default {
  async fetch(request, env) {
    const problem = configProblem(env);
    if (problem) {
      console.error(`Configuration error: ${problem}`);
      return json(request, { error: 'server_misconfigured' }, 500);
    }
    try {
      return await route(request, env);
    } catch (err) {
      console.error(`${request.method} ${new URL(request.url).pathname}: ${err?.message || err}`);
      return json(request, { error: 'server_error' }, 500);
    }
  },
  async scheduled(event, env, ctx) {
    const problem = configProblem(env);
    if (problem) { console.error(`Configuration error: ${problem}`); return; }
    ctx.waitUntil(runHourly(env).catch(err => console.error(`Hourly job: ${err?.message || err}`)));
  },
};

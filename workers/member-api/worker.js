// Member API — v1.4.3 (email labels uppercased per language in the HTML, <html lang>; v1.4.2: Turkish tone edits, badge subject with name)
// Source of truth: workers/member-api/worker.js in the site repo.
// Deployed separately in the Cloudflare dashboard (not part of the site build).
//
// Routes (JSON; CORS for trainwithbuse.com and www):
//   POST /membership/portal     member → Stripe Customer Portal link
//   GET  /membership/payments   member → all payments: invoices + paid one-off checkouts (our products only)
//   POST /membership/cancel     member → end the monthly membership at period end ({ reason? })
//   POST /membership/undo       member → undo that, until the last day
//   POST /public/cancel         anyone → §312k cancellation form (no login)
//   POST /hooks/outbox          Supabase database webhook (header x-outbox-secret) → send one queued item
// Scheduled (cron "0 * * * *", hourly):
//   completed coaching sessions → activity; birthday gifts (Stripe) + badge; birthday emails
//   at 18:00 Berlin to members who didn't open the dashboard; annual renewal offers at 09:00
//   Berlin; Mondays 08:00 Berlin a check-in digest to Buse (flagged members only, counts and
//   flags, no notes; none = no email) and the weekly review emails to members (no health
//   values); 03:00 Berlin the retention job (health data 24 months after the last entry);
//   retry anything left in the outbox. Every run copies WELLBEING_OPEN from the live
//   config.js into the database; while it is false there is no digest and review emails go
//   only to the admin account (the database enforces the same).
//
// Required environment variables (Cloudflare → Worker → Settings → Variables and Secrets):
//   SUPABASE_URL           https://<project>.supabase.co, no trailing slash
//   SUPABASE_SERVICE_KEY   Supabase secret key (sb_secret_…)
//   STRIPE_SECRET_KEY      Stripe secret key
//   RESEND_API_KEY         Resend API key (sends from hello@trainwithbuse.com)
//   OUTBOX_WEBHOOK_SECRET  any long random string; the same value goes into the Supabase webhook header
//
// Stripe: only our own prices (OUR_PRICES, kept in sync with workers/stripe-webhook) are ever
// shown or touched; Substack subscriptions in the same account are never involved.

const SITE = 'https://trainwithbuse.com';
const ADMIN_EMAIL = 'hello@trainwithbuse.com';
const FROM = 'Buse <hello@trainwithbuse.com>';
// Public key (same as the site's config.js) — only used to check member sessions
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_xNmBmtMoxeeYsrtohlookw_yadawA3q';
const ALLOWED_ORIGINS = ['https://trainwithbuse.com', 'https://www.trainwithbuse.com'];
const STRIPE_API_VERSION = '2024-06-20';
const REQUIRED_ENV = ['SUPABASE_URL', 'SUPABASE_SERVICE_KEY', 'STRIPE_SECRET_KEY', 'RESEND_API_KEY', 'OUTBOX_WEBHOOK_SECRET'];

// Birthday coupons (created in Stripe; restricted to their products there)
const COUPON_CLASSES = 'BDAY20-CLASSES';
const COUPON_COACHING = 'BDAY20-COACHING';

// Our prices — keep in sync with workers/stripe-webhook/worker.js (PRICES)
const OUR_PRICES = {
  'price_1TghDGCzMFNh06fGU4EKPKSB': 'Live Classes – Founding Member (monthly)',
  'price_1UhA5ICzMFNh06fGg4JmpzUh': 'Live Classes – Founding Member (12 months)',
  'price_1UhA5qCzMFNh06fGGVXE8Q4W': 'Live Classes (12 months)',
  'price_1TggzlCzMFNh06fG00cN0NGK': 'Movement Lab',
  'price_1Tgh21CzMFNh06fGFohUgMWf': 'Sculpt Lab',
  'price_1Tgh2ZCzMFNh06fGuC0uglF1': 'Strength Lab',
  'price_1Tgh3MCzMFNh06fGMtaFifi8': 'Metabolic Lab',
  'price_1TnF1sCzMFNh06fGkTCQXCkR': '1:1 In-Person Coaching',
  'price_1TghKeCzMFNh06fGR3Xmir8s': '1:1 In-Person Coaching · 10 sessions',
  'price_1TnFCeCzMFNh06fGcff2Ha74': '1:1 Online Coaching',
  'price_1TnFdzCzMFNh06fGvpH3Zv9g': '1:1 Online Coaching · 8 sessions',
};
const LAB_COURSES = ['movement', 'sculpt', 'strength', 'metabolic'];
const COACHING_COURSES = ['inperson-single', 'inperson-10pack', 'online-single', 'online-8pack'];
// Annual renewal links (one-off payments)
const ANNUAL_LINKS = {
  founding: 'https://buy.stripe.com/aFa4gy49j2Jm5W4cn01kA0r',
  standard: 'https://buy.stripe.com/00waEWdJT97KgAI3Qu1kA0s',
};

// ── small helpers ───────────────────────────────────────────────────────
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const escapeHtml = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ordinal = k => { const s = ['th', 'st', 'nd', 'rd'], v = k % 100; return k + (s[(v - 20) % 10] || s[v] || s[0]); };
const langOf = l => (['en', 'de', 'tr'].includes(l) ? l : 'en');
const pageFor = (base, lang) => `${SITE}/${base}${lang === 'en' ? '' : '-' + lang}.html`;

// Berlin calendar date of an instant, as YYYY-MM-DD
function berlinDate(d = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}
function berlinHour(d = new Date()) {
  return Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Berlin', hour: '2-digit', hour12: false }).format(d));
}
// DD.MM.YYYY (all three languages use this in the emails)
const dmy = ymd => (ymd ? `${ymd.slice(8, 10)}.${ymd.slice(5, 7)}.${ymd.slice(0, 4)}` : '');
function berlinDateTime(d) {
  const f = new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  return f.format(d).replace(',', '');
}
// Last day of paid access = the Berlin day before the period end (same rule as the database)
function lastDay(periodEndIso) {
  const d = new Date(berlinDate(new Date(periodEndIso)) + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

function withCors(response, request) {
  const origin = request.headers.get('Origin');
  const res = new Response(response.body, response);
  res.headers.set('Access-Control-Allow-Origin', ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0]);
  res.headers.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.headers.set('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.headers.set('Vary', 'Origin');
  return res;
}

// ── Stripe ──────────────────────────────────────────────────────────────
async function stripe(env, method, path, params) {
  const body = params ? new URLSearchParams(params).toString() : undefined;
  const res = await fetch(`https://api.stripe.com/v1/${path}`, {
    method,
    headers: { 'Authorization': `Bearer ${env.STRIPE_SECRET_KEY}`, 'Stripe-Version': STRIPE_API_VERSION,
               ...(body ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}) },
    body,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Stripe ${method} ${path.split('?')[0]} failed: ${res.status} ${data.error?.message || ''}`);
  return data;
}

// ── Supabase (service key) ──────────────────────────────────────────────
function sbHeaders(env, extra = {}) {
  const key = env.SUPABASE_SERVICE_KEY;
  const isJwt = key.split('.').length === 3 && key.startsWith('eyJ');
  return { apikey: key, ...(isJwt ? { Authorization: `Bearer ${key}` } : {}), 'Content-Type': 'application/json', ...extra };
}
async function sbError(res, what) {
  let detail = '';
  try { const b = await res.json(); detail = `${b.code || ''}: ${b.message || JSON.stringify(b)}`; } catch { /* no body */ }
  return new Error(`Supabase ${what} → HTTP ${res.status} ${detail}`);
}
async function sbGet(env, path) {
  const res = await fetch(`${env.SUPABASE_URL}/rest/v1/${path}`, { headers: sbHeaders(env) });
  if (!res.ok) throw await sbError(res, `GET ${path.split('?')[0]}`);
  return res.json();
}
async function sbPatch(env, path, body, returning = false) {
  const res = await fetch(`${env.SUPABASE_URL}/rest/v1/${path}`, {
    method: 'PATCH', headers: sbHeaders(env, { Prefer: returning ? 'return=representation' : 'return=minimal' }), body: JSON.stringify(body),
  });
  if (!res.ok) throw await sbError(res, `PATCH ${path.split('?')[0]}`);
  return returning ? res.json() : null;
}
// With onConflict (the unique columns), rows that already exist are skipped and not returned
async function sbInsert(env, table, rows, onConflict = null) {
  const res = await fetch(`${env.SUPABASE_URL}/rest/v1/${table}${onConflict ? `?on_conflict=${onConflict}` : ''}`, {
    method: 'POST', headers: sbHeaders(env, { Prefer: `return=representation${onConflict ? ',resolution=ignore-duplicates' : ''}` }),
    body: JSON.stringify(rows),
  });
  if (!res.ok) throw await sbError(res, `insert ${table}`);
  return res.json();
}
async function sbRpc(env, fn, args = {}) {
  const res = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/${fn}`, { method: 'POST', headers: sbHeaders(env), body: JSON.stringify(args) });
  if (!res.ok) throw await sbError(res, `rpc ${fn}`);
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

// The signed-in member, from their Supabase session token
async function getMember(request, env) {
  const match = (request.headers.get('Authorization') || '').match(/^Bearer\s+(\S+)$/i);
  if (!match) return null;
  const res = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, { headers: { apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${match[1]}` } });
  if (!res.ok) return null;
  const user = await res.json();
  return user?.id ? user : null;
}

// The member's most relevant Live Classes membership (active first)
async function memberMembership(env, userId) {
  const rows = await sbGet(env, `class_memberships?user_id=eq.${userId}&select=*&order=current_period_end.desc.nullslast`);
  const live = rows.find(m => ['active', 'trialing', 'past_due', 'paid'].includes(m.status) && new Date(m.current_period_end) > new Date());
  return live || rows[0] || null;
}

// Stripe customers that belong to this member (ours only)
async function memberCustomers(env, userId) {
  const [linked, memberships] = await Promise.all([
    sbGet(env, `stripe_customers?user_id=eq.${userId}&select=stripe_customer_id`),
    sbGet(env, `class_memberships?user_id=eq.${userId}&select=stripe_customer_id`),
  ]);
  return [...new Set([...linked, ...memberships].map(r => r.stripe_customer_id).filter(Boolean))];
}

function newReference() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const rnd = Array.from(crypto.getRandomValues(new Uint8Array(4)), b => alphabet[b % alphabet.length]).join('');
  return `K-${berlinDate()}-${rnd}`;
}

// ── Member routes ───────────────────────────────────────────────────────
async function routePortal(env, member) {
  const customers = await memberCustomers(env, member.id);
  if (!customers.length) return json({ error: 'no_customer' }, 404);
  const session = await stripe(env, 'POST', 'billing_portal/sessions', { customer: customers[0], return_url: `${SITE}/memberships.html` });
  return json({ url: session.url });
}

// The member's whole purchase history, our products only: invoices (memberships, and
// one-off payments with an invoice) plus paid one-off checkouts without an invoice
// (Labs, coaching, annual). Checkouts are also found by the account email, so
// purchases made before the Stripe customer was linked show up too.
async function routePayments(env, member) {
  const customers = await memberCustomers(env, member.id);
  const payments = [], seenInvoices = new Set(), seenSessions = new Set();
  for (const customer of customers) {
    const invoices = await stripe(env, 'GET', `invoices?customer=${encodeURIComponent(customer)}&limit=24`);
    for (const inv of invoices.data || []) {
      const lines = (inv.lines?.data || []).filter(l => OUR_PRICES[l.price?.id]);
      if (!lines.length || inv.status === 'draft') continue;   // never shows Substack or drafts
      seenInvoices.add(inv.id);
      payments.push({
        date: berlinDate(new Date(inv.created * 1000)), amount: inv.total / 100, currency: (inv.currency || 'eur').toUpperCase(),
        description: OUR_PRICES[lines[0].price.id], status: inv.status, pdf: inv.invoice_pdf || null, url: inv.hosted_invoice_url || null,
      });
    }
  }
  const lookups = [...customers.map(c => `customer=${encodeURIComponent(c)}`)];
  if (member.email) lookups.push(`customer_details[email]=${encodeURIComponent(member.email)}`);
  for (const q of lookups) {
    const sessions = await stripe(env, 'GET', `checkout/sessions?${q}&status=complete&limit=24&expand[]=data.line_items&expand[]=data.payment_intent.latest_charge`);
    for (const s of sessions.data || []) {
      if (seenSessions.has(s.id) || s.mode !== 'payment' || s.payment_status !== 'paid') continue;
      if (s.invoice && seenInvoices.has(typeof s.invoice === 'string' ? s.invoice : s.invoice.id)) continue;
      const line = (s.line_items?.data || []).find(l => OUR_PRICES[l.price?.id]);
      if (!line) continue;
      seenSessions.add(s.id);
      const charge = s.payment_intent?.latest_charge;
      payments.push({
        date: berlinDate(new Date(s.created * 1000)), amount: (s.amount_total || 0) / 100, currency: (s.currency || 'eur').toUpperCase(),
        description: OUR_PRICES[line.price.id], status: 'paid', pdf: null, url: (charge && charge.receipt_url) || null, receipt: true,
      });
    }
  }
  payments.sort((a, b) => (a.date < b.date ? 1 : -1));
  return json({ payments });
}

async function routeCancel(env, member, body) {
  const reason = ['no_time', 'price', 'not_expected', 'other'].includes(body.reason) ? body.reason : null;
  const m = await memberMembership(env, member.id);
  if (!m || m.billing_interval !== 'month' || !m.stripe_subscription_id || !['active', 'trialing', 'past_due'].includes(m.status)) {
    return json({ error: 'nothing_to_cancel' }, 409);
  }
  if (m.cancel_at_period_end) return json({ ends_on: lastDay(m.current_period_end), already: true });

  // Record the source and reason first; the webhook keeps them and queues the email
  await sbPatch(env, `class_memberships?id=eq.${m.id}`, { cancel_source: 'dashboard', cancel_reason: reason, cancel_requested_at: new Date().toISOString() });
  try {
    await stripe(env, 'POST', `subscriptions/${m.stripe_subscription_id}`, { cancel_at_period_end: 'true' });
  } catch (err) {
    await sbPatch(env, `class_memberships?id=eq.${m.id}`, { cancel_source: null, cancel_reason: null, cancel_requested_at: null });
    throw err;
  }
  const reference = newReference();
  await sbInsert(env, 'cancellation_requests', [{
    reference, source: 'dashboard', kind: 'ordentlich', reason_choice: reason, email: member.email, contract: 'Live Classes',
    user_id: member.id, membership_id: m.id, effective_on: lastDay(m.current_period_end), status: 'applied', applied_at: new Date().toISOString(),
  }]);
  if (reason) await sbInsert(env, 'cancellation_feedback', [{ membership_id: m.id, reason_choice: reason, source: 'sheet' }], 'membership_id,source');
  return json({ ends_on: lastDay(m.current_period_end), reference });
}

async function routeUndo(env, member) {
  const m = await memberMembership(env, member.id);
  if (!m || m.billing_interval !== 'month' || !m.cancel_at_period_end || new Date(m.current_period_end) <= new Date()) {
    return json({ error: 'nothing_to_undo' }, 409);
  }
  await stripe(env, 'POST', `subscriptions/${m.stripe_subscription_id}`, { cancel_at_period_end: 'false' });
  return json({ ok: true, next_renewal: berlinDate(new Date(m.current_period_end)) });
}

// ── Public §312k cancellation (no login) ────────────────────────────────
const recentByIp = new Map();   // best effort per Worker instance; add a Cloudflare rate-limit rule too

async function routePublicCancel(env, request, body) {
  if (body.website) return json({ ok: true });   // honeypot
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  const hits = (recentByIp.get(ip) || []).filter(t => Date.now() - t < 10 * 60 * 1000);
  if (hits.length >= 5) return json({ error: 'too_many_requests' }, 429);
  recentByIp.set(ip, [...hits, Date.now()]);

  const name = String(body.name || '').trim().slice(0, 200);
  const email = String(body.email || '').trim().slice(0, 320);
  const kind = body.kind === 'ausserordentlich' ? 'ausserordentlich' : 'ordentlich';
  const reasonText = String(body.reason || '').trim().slice(0, 4000);
  const lang = langOf(body.lang);
  if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: 'invalid_input' }, 400);
  if (kind === 'ausserordentlich' && reasonText.length < 3) return json({ error: 'reason_required' }, 400);

  const receivedAt = new Date();
  const reference = newReference();
  const userId = await sbRpc(env, 'user_id_for_email', { p_email: email });
  let m = null;
  if (userId) m = await memberMembership(env, userId);
  if (!m) {
    const rows = await sbGet(env, `class_memberships?user_id=is.null&email=ilike.${encodeURIComponent(email)}&select=*&order=current_period_end.desc`);
    m = rows.find(r => new Date(r.current_period_end) > new Date()) || null;
  }

  let status = 'no_match', effectiveOn = null;
  if (m && new Date(m.current_period_end) > new Date()) {
    effectiveOn = lastDay(m.current_period_end);
    if (kind === 'ausserordentlich') {
      status = 'manual_review';
    } else if (m.billing_interval === 'month' && !m.cancel_at_period_end && m.stripe_subscription_id) {
      await sbPatch(env, `class_memberships?id=eq.${m.id}`, { cancel_source: 'public_form', cancel_requested_at: receivedAt.toISOString() });
      await stripe(env, 'POST', `subscriptions/${m.stripe_subscription_id}`, { cancel_at_period_end: 'true' });
      status = 'applied';
    } else {
      status = 'applied';   // already ending, or an annual year that never renews
    }
  }
  await sbInsert(env, 'cancellation_requests', [{
    reference, source: 'public_form', kind, reason_text: reasonText || null, name, email, contract: 'Live Classes',
    user_id: userId || null, membership_id: m?.id || null, effective_on: effectiveOn, status,
    applied_at: status === 'applied' ? receivedAt.toISOString() : null,
  }]);
  const declaration = { reference, received_at: berlinDateTime(receivedAt), name, email, contract: 'Live Classes', kind, reason: reasonText || null };
  await sbInsert(env, 'outbox', [
    { kind: 'email_public_cancellation', payload: { ...declaration, lang, effective_on: effectiveOn, status }, dedupe_key: `public-cancel:${reference}` },
    { kind: 'email_admin_notice', payload: { subject: `Cancellation via the public form (${status})`, ...declaration, effective_on: effectiveOn }, dedupe_key: `public-cancel-admin:${reference}` },
  ], 'dedupe_key');
  // Same answer whether or not the email has an account; details go by email
  return json({ ok: true, declaration });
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

function emailShell(inner, footer) {
  return `<!DOCTYPE html><html><body style="font-family:Arial,sans-serif;background:#F5EBE0;padding:32px 16px;margin:0;">
<table width="560" cellpadding="0" cellspacing="0" style="background:#fff;border-radius:20px;overflow:hidden;margin:0 auto;max-width:100%;">
  <tr><td style="background:#2D2A2E;padding:24px 32px;"><div style="font-family:Georgia,serif;font-size:20px;color:#FDF6F0;letter-spacing:3px;font-weight:600;">BUSE</div></td></tr>
  <tr><td style="padding:36px 32px 32px;">${inner}</td></tr>
  <tr><td style="padding:16px 32px;border-top:1px solid #F5EBE0;font-size:11px;color:#9A9297;line-height:1.6;">${footer}</td></tr>
</table></body></html>`;
}
const P = (t, center) => `<p style="font-size:14px;color:#4A4548;line-height:1.7;margin:0 0 16px;${center ? 'text-align:center;' : ''}">${t}</p>`;
const H = t => `<div style="font-family:Georgia,serif;font-size:27px;color:#2D2A2E;line-height:1.25;margin-bottom:18px;text-align:center;">${t}</div>`;
const BTN = (label, href, outline) => `<div style="text-align:center;margin:26px 0;"><a href="${href}" style="display:inline-block;padding:14px 30px;${outline ? 'background:#fff;color:#2D2A2E;border:1.5px solid #2D2A2E;' : 'background:#2D2A2E;color:#FDF6F0;'}font-size:12px;letter-spacing:1.5px;text-transform:uppercase;text-decoration:none;border-radius:50px;">${label}</a></div>`;
const IMG = id => `<div style="text-align:center;margin:4px 0 18px;"><img src="${SITE}/badges/${id}.png" width="180" height="180" alt="" style="display:inline-block"></div>`;
const SIGN = { en: 'Warmly,<br>Buse', de: 'Herzliche Grüße,<br>Buse', tr: 'Sevgiler,<br>Buse' };
const CONTACT = 'Train With Buse · hello@trainwithbuse.com';

const REASONS = {
  en: { no_time: 'No time right now', price: 'The price', not_expected: 'Not what I expected', other: 'Something else' },
  de: { no_time: 'Gerade keine Zeit', price: 'Der Preis', not_expected: 'Nicht, was ich erwartet habe', other: 'Etwas anderes' },
  tr: { no_time: 'Şu an zamanım yok', price: 'Fiyat', not_expected: 'Beklediğim gibi değildi', other: 'Başka bir sebep' },
};

const HABIT_NAMES = {
  en: { breathe3: 'Breathe', checkin_daily: 'Check-ins', sleep7: '7+ h sleep', mobility10: '10 min mobility', custom: 'Your habit' },
  de: { breathe3: 'Atmen', checkin_daily: 'Check-ins', sleep7: '7+ Std. Schlaf', mobility10: '10 Min. Mobility', custom: 'Deine Gewohnheit' },
  tr: { breathe3: 'Nefes', checkin_daily: 'Check-in', sleep7: '7+ saat uyku', mobility10: '10 dk mobilite', custom: 'Alışkanlığın' },
};
const habitLine = lang => h => `${h.key === 'custom' && h.text ? h.text : HABIT_NAMES[lang][h.key] || h.key}: ${h.done ?? 0} / ${h.target ?? 7}`;
const COPY = {
  review: {
    en: { subject: 'Your weekly review is ready', h: n => `Your weekly review is ready${n ? ', ' + n : ''}.`, p: 'A quick look at your week. The details are waiting in your dashboard.',
          sessions: (d, g) => `${d} of ${g} sessions`, met: 'goal met', below: 'every session counts', habitsK: 'Habits', badgesK: 'Badges earned', btn: 'See my weekly review →',
          privacy: 'For your privacy, sleep, energy and stress values stay in your dashboard and are never sent by email.', why: 'You get this email every Monday.', off: 'Turn off weekly review emails', habit: habitLine('en') },
    de: { subject: 'Dein Wochenrückblick ist da', h: n => `Dein Wochenrückblick ist da${n ? ', ' + n : ''}.`, p: 'Ein kurzer Blick auf deine Woche. Die Details warten in deinem Dashboard.',
          sessions: (d, g) => `${d} von ${g} Einheiten`, met: 'Ziel erreicht', below: 'jede Einheit zählt', habitsK: 'Gewohnheiten', badgesK: 'Verdiente Abzeichen', btn: 'Zum Wochenrückblick →',
          privacy: 'Zum Schutz deiner Privatsphäre bleiben Schlaf-, Energie- und Stresswerte im Dashboard und werden nie per E-Mail verschickt.', why: 'Du bekommst diese E-Mail jeden Montag.', off: 'Wochenrückblick-E-Mails abbestellen', habit: habitLine('de') },
    tr: { subject: 'Haftalık özetin hazır', h: n => `Haftalık özetin hazır${n ? ', ' + n : ''}.`, p: 'Haftana kısa bir bakış. Ayrıntılar panelinde seni bekliyor.',
          sessions: (d, g) => `${g} seanstan ${d}`, met: 'hedefe ulaştın', below: 'her seans sayılır', habitsK: 'Alışkanlıklar', badgesK: 'Kazanılan rozetler', btn: 'Haftalık özetimi gör →',
          privacy: 'Gizliliğin için uyku, enerji ve stres değerlerin panelinde kalır, asla e-postayla gönderilmez.', why: 'Bu e-postayı her pazartesi alırsın.', off: 'Haftalık özet e-postalarını kapat', habit: habitLine('tr') },
  },
  badge: {
    en: { subject: n => (n ? `You earned a new badge, ${n}!` : 'You earned a new badge!'), lead: (n, b) => `Congratulations, ${n} — you earned a new badge: <b>${b}</b>.`, again: k => `That's the ${ordinal(k)} time. Consistency beats intensity.`, btn: 'See your badge →', why: 'You get this email when you earn a badge.', off: 'Turn off badge emails' },
    de: { subject: n => (n ? `Du hast ein neues Abzeichen verdient, ${n}!` : 'Du hast ein neues Abzeichen verdient!'), lead: (n, b) => `Glückwunsch, ${n} — du hast ein neues Abzeichen verdient: <b>${b}</b>.`, again: k => `Schon zum ${k}. Mal. Beständigkeit schlägt Intensität.`, btn: 'Zu deinem Abzeichen →', why: 'Du bekommst diese E-Mail, wenn du ein Abzeichen verdienst.', off: 'Abzeichen-E-Mails abbestellen' },
    tr: { subject: n => (n ? `Yeni bir rozet kazandın, ${n}!` : 'Yeni bir rozet kazandın!'), lead: (n, b) => `Tebrikler ${n}, yeni bir rozet kazandın: <b>${b}</b>.`, again: k => `Bu ${k}. kez. Uzun vadede istikrar, yoğunluğu yener.`, btn: 'Rozetini gör →', why: 'Bu e-postayı bir rozet kazandığında alıyorsun.', off: 'Rozet e-postalarını kapat' },
  },
  cancellation: {
    en: { subject: d => `Your membership ends on ${d}`, h: n => `We're sorry to see you go, ${n}.`,
          p1: d => `Your cancellation is confirmed. Your Live Classes membership <b>ends on ${d}</b>. Until then every class and replay is still yours, and you won't be charged again.`,
          p2: 'Thank you for every class you trained with us. Whatever comes next, I hope you keep moving in a way that feels good.',
          why: 'One click, if you like: why are you leaving?', whyNote: 'It only helps me make the classes better. No follow-up emails.',
          back: 'You can come back any time. The door stays open.', btn: 'See the classes →',
          undo: d => `Changed your mind before ${d}? Undo it in <a href="${SITE}/memberships.html" style="color:#9B6B6F">My memberships</a> and nothing changes.`,
          foot: (at, d) => `Cancellation received on ${at} (Berlin time) · Live Classes · last day ${d}` },
    de: { subject: d => `Deine Mitgliedschaft endet am ${d}`, h: n => `Schade, dass du gehst, ${n}.`,
          p1: d => `Deine Kündigung ist bestätigt. Deine Live-Classes-Mitgliedschaft <b>endet am ${d}</b>. Bis dahin kannst du alle Kurse und Aufzeichnungen nutzen, und es wird nichts mehr abgebucht.`,
          p2: 'Danke für jede Class, die du mit uns trainiert hast. Was auch immer als Nächstes kommt: Ich hoffe, du bleibst in Bewegung, so wie es sich für dich gut anfühlt.',
          why: 'Wenn du magst, mit einem Klick: Warum gehst du?', whyNote: 'Das hilft mir nur, die Classes besser zu machen. Keine weiteren E-Mails.',
          back: 'Du kannst jederzeit zurückkommen. Die Tür bleibt offen.', btn: 'Zu den Classes →',
          undo: d => `Doch anders entschieden? Bis zum ${d} kannst du die Kündigung unter <a href="${SITE}/memberships.html" style="color:#9B6B6F">Meine Mitgliedschaften</a> zurücknehmen.`,
          foot: (at, d) => `Kündigung eingegangen am ${at} Uhr (Berliner Zeit) · Live Classes · letzter Tag ${d}` },
    tr: { subject: d => `Üyeliğin ${d} tarihinde sona eriyor`, h: n => `Her ders için teşekkür ederim, ${n}. Kapım her zaman açık.`,
          p1: d => `İptal talebin onaylandı. Live Classes üyeliğin <b>${d} tarihinde sona eriyor</b>. O güne kadar tüm dersler ve kayıtlar senin; başka ödeme alınmayacak.`,
          p2: 'Bizimle birlikte yaptığın her ders için teşekkür ederim. Bundan sonra ne olursa olsun, sana iyi gelen şekilde hareket etmeye devam etmeni dilerim.',
          why: 'İstersen tek tıkla: neden ayrılıyorsun?', whyNote: 'Bu sadece dersleri daha iyi hale getirmeme yardımcı olur. Başka e-posta gelmeyecek.',
          back: 'İstediğin zaman geri dönebilirsin. Kapı hep açık.', btn: 'Derslere göz at →',
          undo: d => `Fikrini mi değiştirdin? ${d} tarihine kadar <a href="${SITE}/memberships.html" style="color:#9B6B6F">Üyeliklerim</a> sayfasından iptali geri alabilirsin.`,
          foot: (at, d) => `İptal talebi ${at} (Berlin saati) tarihinde alındı · Live Classes · son gün ${d}` },
  },
  renewal: {
    en: { subject: d => `Your Live Classes year ends on ${d}`, h: n => `Your year with us is almost complete, ${n}.`,
          p1: d => `Your 12 months of Live Classes end on <b>${d}</b>. Nothing renews automatically. If you'd like another year, you can book it now.`,
          p2: 'Renewing early never costs you days: your new year starts the day after the current one ends.', btn: 'Renew for another year →',
          p3: 'If now is not the right time, no action is needed.' },
    de: { subject: d => `Dein Live-Classes-Jahr endet am ${d}`, h: n => `Dein Jahr mit uns ist fast vorbei, ${n}.`,
          p1: d => `Deine 12 Monate Live Classes enden am <b>${d}</b>. Es verlängert sich nichts automatisch. Wenn du ein weiteres Jahr möchtest, kannst du es jetzt buchen.`,
          p2: 'Früh verlängern kostet dich keinen Tag: Dein neues Jahr beginnt am Tag nach dem Ende des aktuellen.', btn: 'Ein weiteres Jahr buchen →',
          p3: 'Wenn es gerade nicht passt, musst du nichts tun.' },
    tr: { subject: d => `Live Classes yılın ${d} tarihinde bitiyor`, h: n => `Bizimle geçen yılın neredeyse tamamlandı, ${n}.`,
          p1: d => `12 aylık Live Classes üyeliğin <b>${d}</b> tarihinde bitiyor. Hiçbir şey otomatik olarak yenilenmez. Bir yıl daha istersen şimdi alabilirsin.`,
          p2: 'Erken yenilemek sana hiç gün kaybettirmez: yeni yılın, mevcut yılın bittiği günün ertesinde başlar.', btn: 'Bir yıl daha devam et →',
          p3: 'Şu an uygun değilse hiçbir şey yapmana gerek yok.' },
  },
  birthday: {
    en: { subject: n => `Happy birthday, ${n}`, h: n => `Happy birthday, ${n}.`, p: "Another year of showing up for yourself. I'm proud of you. Take the rest day if you want it today; that counts too. You also earned the Birthday badge.",
          k: 'Your birthday gift', auto: d => `20% off your next month of Live Classes. Applied automatically to your payment on ${d}. Nothing to do.`,
          classes: 'one month of Live Classes', coaching: 'one 1:1 Online Coaching session', valid: d => `One use · valid until ${d}.`, btn: 'Use my gift →',
          why: 'You get one birthday email a year.', off: 'Turn off birthday emails', sign: 'With love,<br>Buse' },
    de: { subject: n => `Alles Gute zum Geburtstag, ${n}`, h: n => `Alles Gute zum Geburtstag, ${n}.`, p: 'Wieder ein Jahr, in dem du für dich da warst. Ich bin stolz auf dich. Gönn dir heute ruhig den Ruhetag; der zählt auch. Außerdem hast du das Geburtstags-Abzeichen verdient.',
          k: 'Dein Geburtstagsgeschenk', auto: d => `20 % Rabatt auf deinen nächsten Monat Live Classes. Wird automatisch bei deiner Zahlung am ${d} abgezogen. Du musst nichts tun.`,
          classes: 'einen Monat Live Classes', coaching: 'eine 1:1-Online-Coaching-Session', valid: d => `Einmal einlösbar · gültig bis ${d}.`, btn: 'Geschenk einlösen →',
          why: 'Du bekommst eine Geburtstags-E-Mail pro Jahr.', off: 'Geburtstags-E-Mails abbestellen', sign: 'Von Herzen,<br>Buse' },
    tr: { subject: n => `Doğum günün kutlu olsun, ${n}`, h: n => `Doğum günün kutlu olsun, ${n}.`, p: 'Kendin için orada olduğun bir yıl daha. Seninle gurur duyuyorum. Bugün dinlenmek istersen dinlen; o da sayılır. Ayrıca Doğum Günü rozetini kazandın.',
          k: 'Doğum günü hediyen', auto: d => `Bir sonraki Live Classes ayında %20 indirim. ${d} tarihindeki ödemene otomatik olarak uygulanır. Hiçbir şey yapmana gerek yok.`,
          classes: 'bir aylık Live Classes', coaching: 'bir birebir Online Koçluk seansı', valid: d => `Tek kullanımlık · ${d} tarihine kadar geçerli.`, btn: 'Hediyemi kullan →',
          why: 'Yılda bir doğum günü e-postası alırsın.', off: 'Doğum günü e-postalarını kapat', sign: 'Sevgiyle,<br>Buse' },
  },
  publicCancel: {
    de: { subject: r => `Deine Kündigung ist eingegangen (${r})`, h: 'Deine Kündigung ist eingegangen.', t: 'Kündigungserklärung',
          labels: { received: 'Eingegangen am', name: 'Name', email: 'E-Mail', contract: 'Vertrag', kind: 'Art', reason: 'Grund', effective: 'Wirksam zum', ref: 'Referenz' },
          kinds: { ordentlich: 'Ordentliche Kündigung', ausserordentlich: 'Außerordentliche Kündigung' },
          eff: d => (d ? `Ende des bezahlten Zeitraums (letzter Tag: ${d})` : 'Ende des bezahlten Zeitraums'),
          review: 'Eine außerordentliche Kündigung prüfe ich persönlich und melde mich innerhalb von 3 Werktagen bei dir.',
          nomatch: 'Unter dieser E-Mail-Adresse finden wir keine laufende Mitgliedschaft. Wenn du eine andere Adresse verwendet hast, antworte einfach auf diese E-Mail.',
          keep: 'Bitte bewahre diese E-Mail als Bestätigung auf.' },
    en: { subject: r => `Your cancellation has been received (${r})`, h: 'Your cancellation has been received.', t: 'Cancellation notice',
          labels: { received: 'Received on', name: 'Name', email: 'Email', contract: 'Contract', kind: 'Type', reason: 'Reason', effective: 'Effective', ref: 'Reference' },
          kinds: { ordentlich: 'Ordinary cancellation', ausserordentlich: 'Extraordinary cancellation (for cause)' },
          eff: d => (d ? `End of the paid period (last day: ${d})` : 'End of the paid period'),
          review: "I review extraordinary cancellations personally and will get back to you within 3 working days.",
          nomatch: "We couldn't find an active membership for this email address. If you used a different address, just reply to this email.",
          keep: 'Please keep this email as your confirmation.' },
    tr: { subject: r => `İptal talebin alındı (${r})`, h: 'İptal talebin alındı.', t: 'İptal beyanı',
          labels: { received: 'Alınma tarihi', name: 'Ad Soyad', email: 'E-posta', contract: 'Sözleşme', kind: 'Tür', reason: 'Gerekçe', effective: 'Geçerlilik', ref: 'Referans' },
          kinds: { ordentlich: 'Olağan fesih', ausserordentlich: 'Olağanüstü (haklı nedenle) fesih' },
          eff: d => (d ? `Ödenmiş dönemin sonu (son gün: ${d})` : 'Ödenmiş dönemin sonu'),
          review: 'Olağanüstü fesihleri kişisel olarak inceliyorum; 3 iş günü içinde sana dönüş yapacağım.',
          nomatch: 'Bu e-posta adresiyle aktif bir üyelik bulamadık. Farklı bir adres kullandıysan bu e-postayı yanıtlaman yeterli.',
          keep: 'Lütfen bu e-postayı onay olarak sakla.' },
  },
};

async function sendEmail(env, to, subject, html, replyTo) {
  html = localizeHtml(html, 'en');   // no-op for emails already localized in their own language (admin emails are English)
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: FROM, to: [to], reply_to: replyTo || ADMIN_EMAIL, subject, html }),
  });
  if (!res.ok) throw new Error(`Resend failed: ${res.status} ${(await res.text()).slice(0, 300)}`);
}

async function profileFor(env, userId) {
  const rows = await sbGet(env, `user_profiles?user_id=eq.${userId}&select=email,first_name,lang,email_prefs_token,badge_emails,birthday_emails,review_emails`);
  return rows[0] || null;
}

// One outbox item → one email / Stripe update
async function handleOutboxItem(env, item) {
  const p = item.payload || {};
  switch (item.kind) {
    case 'email_badge_earned': {
      const prof = await profileFor(env, item.user_id);
      if (!prof?.email || prof.badge_emails === false) return 'skipped (opted out)';
      const [def] = await sbGet(env, `badge_definitions?id=eq.${encodeURIComponent(p.badge_id)}&select=id,name,description`);
      const lang = langOf(prof.lang), c = COPY.badge[lang], name = escapeHtml(prof.first_name || '');
      const badgeName = escapeHtml(def?.name?.[lang] || def?.name?.en || p.badge_id);
      const html = emailShell(IMG(p.badge_id) + H(badgeName) + P(c.lead(name, badgeName), true)
        + (p.earn_number > 1 ? P(c.again(p.earn_number), true) : P(escapeHtml(def?.description?.[lang] || ''), true))
        + BTN(c.btn, `${SITE}/dashboard.html#progress`) + P(SIGN[lang], true),
        `${c.why} <a href="${SITE}/email.html?a=optout&k=badge&t=${prof.email_prefs_token}&lang=${lang}" style="color:#9B6B6F">${c.off}</a> · ${CONTACT}`);
      // Subject is plain text (not HTML): raw first name on one line; without a name the short version
      await sendEmail(env, prof.email, c.subject(String(prof.first_name || '').replace(/\s+/g, ' ').trim().slice(0, 60)), localizeHtml(html, lang));
      return 'sent';
    }
    case 'email_cancellation': {
      const [m] = await sbGet(env, `class_memberships?id=eq.${p.membership_id}&select=*`);
      if (!m || !m.cancel_at_period_end) return 'skipped (no longer cancelled)';
      const prof = await profileFor(env, m.user_id || item.user_id);
      if (!prof?.email) return 'skipped (no email)';
      const lang = langOf(prof.lang), c = COPY.cancellation[lang], d = dmy(lastDay(m.current_period_end));
      const sheetReason = (await sbGet(env, `cancellation_feedback?membership_id=eq.${m.id}&source=eq.sheet&select=id`)).length > 0;
      const reasons = (m.cancel_reason || sheetReason) ? '' :
        `<div style="background:#FDF6F0;border-radius:14px;padding:18px 20px;margin:22px 0;"><div style="font-size:11px;letter-spacing:2px;text-transform:uppercase;color:#A88B50;margin-bottom:10px;">${c.why}</div>`
        + Object.entries(REASONS[lang]).map(([k, label]) => `<a href="${SITE}/email.html?a=feedback&r=${k}&t=${m.feedback_token}&lang=${lang}" style="display:inline-block;margin:0 6px 8px 0;padding:9px 14px;border:1px solid #E4D6C6;border-radius:50px;font-size:13px;color:#2D2A2E;text-decoration:none;background:#fff;">${label}</a>`).join('')
        + `<div style="font-size:12px;color:#9A9297;margin-top:4px;">${c.whyNote}</div></div>`;
      const at = berlinDateTime(new Date(m.cancel_requested_at || item.created_at));
      const html = emailShell(H(c.h(escapeHtml(prof.first_name || ''))) + P(c.p1(d)) + P(c.p2) + reasons + P(c.back)
        + BTN(c.btn, pageFor('classes', lang), true) + P(c.undo(d)) + P(SIGN[lang]), `${c.foot(at, d)} · ${CONTACT}`);
      await sendEmail(env, prof.email, c.subject(d), localizeHtml(html, lang));
      return 'sent';
    }
    case 'email_renewal_offer': {
      const [m] = await sbGet(env, `class_memberships?id=eq.${p.membership_id}&select=*`);
      if (!m) return 'skipped (membership gone)';
      const prof = await profileFor(env, m.user_id);
      if (!prof?.email) return 'skipped (no email)';
      const lang = langOf(prof.lang), c = COPY.renewal[lang], d = dmy(lastDay(m.current_period_end));
      const html = emailShell(H(c.h(escapeHtml(prof.first_name || ''))) + P(c.p1(d)) + P(c.p2)
        + BTN(c.btn, ANNUAL_LINKS[m.plan] || ANNUAL_LINKS.standard) + P(c.p3) + P(SIGN[lang]), CONTACT);
      await sendEmail(env, prof.email, c.subject(d), localizeHtml(html, lang));
      return 'sent';
    }
    case 'email_birthday': {
      const [g] = await sbGet(env, `birthday_gifts?id=eq.${p.gift_id}&select=*`);
      if (!g) return 'skipped (no gift)';
      const prof = await profileFor(env, g.user_id);
      if (!prof?.email || prof.birthday_emails === false) return 'skipped (opted out)';
      const lang = langOf(prof.lang), c = COPY.birthday[lang], name = escapeHtml(prof.first_name || '');
      let gift;
      if (g.kind === 'next_invoice_discount') {
        gift = `<div style="font-size:15px;color:#2D2A2E;font-weight:bold;">${c.auto(dmy(p.renewal_on || ''))}</div>`;
      } else {
        const codes = [g.code && [c.classes, g.code, pageFor('classes', lang)], g.code_coaching && [c.coaching, g.code_coaching, pageFor('online-coaching', lang)]].filter(Boolean);
        gift = codes.map(([what, code, href]) => `<div style="margin:10px 0;"><div style="font-size:13px;color:#4A4548;">20% · ${what}</div>
          <div style="font-family:Menlo,monospace;font-size:21px;letter-spacing:3px;font-weight:700;color:#2D2A2E;margin:6px 0;">${escapeHtml(code)}</div>
          <a href="${href}" style="font-size:12px;color:#9B6B6F;">${c.btn}</a></div>`).join('')
          + `<div style="font-size:12px;color:#4A4548;margin-top:8px;">${c.valid(dmy(berlinDate(new Date(g.expires_at))))}</div>`;
      }
      const html = emailShell(IMG('birthday') + H(c.h(name)) + P(c.p, true)
        + `<div style="border:1.5px dashed #C8A96E;border-radius:16px;padding:20px;text-align:center;margin:22px 0;"><div style="font-size:11px;letter-spacing:2px;text-transform:uppercase;color:#A88B50;margin-bottom:8px;">${c.k}</div>${gift}</div>`
        + P(c.sign, true), `${c.why} <a href="${SITE}/email.html?a=optout&k=birthday&t=${prof.email_prefs_token}&lang=${lang}" style="color:#9B6B6F">${c.off}</a> · ${CONTACT}`);
      await sendEmail(env, prof.email, c.subject(name), localizeHtml(html, lang));
      await sbPatch(env, `birthday_gifts?id=eq.${g.id}`, { emailed_at: new Date().toISOString() });
      return 'sent';
    }
    case 'email_public_cancellation': {
      const lang = langOf(p.lang), c = COPY.publicCancel[lang], L = c.labels;
      const row = (k, v) => `<tr><td style="padding:6px 12px 6px 0;color:#9A9297;font-size:13px;vertical-align:top;white-space:nowrap;">${k}</td><td style="padding:6px 0;font-size:13px;color:#2D2A2E;">${v}</td></tr>`;
      const decl = `<table style="width:100%;border:1px solid #EEE6DD;border-radius:12px;padding:12px 16px;margin:12px 0 20px;">
        ${row(L.received, `${escapeHtml(p.received_at)} (Berlin)`)}${row(L.name, escapeHtml(p.name))}${row(L.email, escapeHtml(p.email))}
        ${row(L.contract, escapeHtml(p.contract))}${row(L.kind, c.kinds[p.kind] || p.kind)}${p.reason ? row(L.reason, escapeHtml(p.reason)) : ''}
        ${row(L.effective, c.eff(p.effective_on ? dmy(p.effective_on) : null))}${row(L.ref, escapeHtml(p.reference))}</table>`;
      const note = p.status === 'manual_review' ? P(c.review) : p.status === 'no_match' ? P(c.nomatch) : '';
      const html = emailShell(H(c.h) + `<div style="font-size:11px;letter-spacing:2px;text-transform:uppercase;color:#A88B50;">${c.t}</div>` + decl + note + P(c.keep) + P(SIGN[lang]), CONTACT);
      await sendEmail(env, p.email, c.subject(p.reference), localizeHtml(html, lang));
      return 'sent';
    }
    case 'email_checkin_digest': {
      // For Buse only: flagged members (weekly averages of the daily check-in: energy ≤ 2,
      // stress ≥ 4, soreness ≥ 4 or sleep quality ≤ 2, two weeks in a row). Counts and flags
      // only — never note text, never cycle data.
      const members = Array.isArray(p.members) ? p.members : [];
      if (!members.length) return 'skipped (nobody flagged)';
      const REASON = { energy: 'low energy', stress: 'high stress', soreness: 'high soreness', sleep: 'poor sleep' };
      const blocks = members.map(m => `<div style="margin:0 0 16px;padding:12px 14px;border:1px solid #EEE6DD;border-radius:12px;">
        <div style="font-size:15px;color:#2D2A2E;"><b>${escapeHtml(m.name || m.email)}</b>${m.name ? ` <span style="color:#9A9297;">${escapeHtml(m.email)}</span>` : ''}</div>
        <div style="font-size:13px;color:#B0413E;margin-top:4px;">${(m.reasons || []).map(r => escapeHtml(REASON[r] || r)).join(' · ')}</div>
        <div style="font-size:12px;color:#9A9297;margin-top:4px;">Check-ins: ${(m.counts || []).map(c => `${escapeHtml(c.week)} ${Number(c.n) || 0}`).join(' · ')}</div></div>`).join('');
      const html = emailShell(`<div style="font-size:18px;margin-bottom:6px;color:#2D2A2E;">Check-ins: ${members.length} ${members.length === 1 ? 'member' : 'members'} to look at</div>`
        + P('Weekly averages two weeks in a row (at least 3 check-ins a week). Details and shared notes are in the admin page.')
        + blocks + BTN('Open check-ins', `${SITE}/admin.html#checkins`), 'member-api · weekly check-in digest · health data, do not forward');
      await sendEmail(env, ADMIN_EMAIL, `Check-ins: ${members.length} ${members.length === 1 ? 'member' : 'members'} to look at`, html);
      return 'sent';
    }
    case 'email_weekly_review': {
      // Members: "your weekly review is ready" — sessions vs goal, habits, badges. No health values.
      const prof = await profileFor(env, item.user_id);
      if (!prof?.email || prof.review_emails === false) return 'skipped (opted out)';
      const lang = langOf(prof.lang), c = COPY.review[lang], r = p.review || {};
      const habits = (r.habits || []).map(h => `<li style="margin:4px 0;">${escapeHtml(c.habit(h))}</li>`).join('');
      const badges = (r.badges || []).map(b => escapeHtml(b.name?.[lang] || b.name?.en || b.id)).join(', ');
      const html = emailShell(H(c.h(escapeHtml(prof.first_name || ''))) + P(c.p, true)
        + P(`<b>${c.sessions(r.sessions ?? 0, r.goal ?? 0)}</b> — ${r.goal_met ? c.met : c.below}`, true)
        + (habits ? `<div style="font-size:11px;letter-spacing:2px;text-transform:uppercase;color:#A88B50;margin-top:6px;">${c.habitsK}</div><ul style="font-size:14px;color:#4A4548;margin:6px 0 14px 18px;padding:0;">${habits}</ul>` : '')
        + (badges ? P(`${c.badgesK}: ${badges}`) : '')
        + BTN(c.btn, `${SITE}/dashboard.html#today`) + P(c.privacy) + P(SIGN[lang]),
        `${c.why} <a href="${SITE}/email.html?a=optout&k=review&t=${prof.email_prefs_token}&lang=${lang}" style="color:#9B6B6F">${c.off}</a> · ${CONTACT}`);
      await sendEmail(env, prof.email, c.subject, localizeHtml(html, lang));
      return 'sent';
    }
    case 'email_admin_notice': {
      const rows = Object.entries(p).filter(([k]) => k !== 'subject').map(([k, v]) => `<tr><td style="padding:4px 12px 4px 0;color:#9A9297;font-size:13px;">${escapeHtml(k)}</td><td style="font-size:13px;">${escapeHtml(typeof v === 'object' ? JSON.stringify(v) : v)}</td></tr>`).join('');
      await sendEmail(env, ADMIN_EMAIL, p.subject || 'Notice', emailShell(`<div style="font-size:18px;margin-bottom:12px;">${escapeHtml(p.subject || 'Notice')}</div><table>${rows}</table>`, 'member-api'));
      return 'sent';
    }
    case 'stripe_customer_email': {
      const customers = await memberCustomers(env, item.user_id);
      for (const id of customers) await stripe(env, 'POST', `customers/${id}`, { email: p.email });
      return `updated ${customers.length} customer(s)`;
    }
    default:
      return 'skipped (unknown kind)';
  }
}

// Claims an outbox row (so two runs never send it twice), handles it, marks the result
async function processOutbox(env, id) {
  const staleClaim = new Date(Date.now() - 10 * 60 * 1000).toISOString();
  const claimed = await sbPatch(env,
    `outbox?id=eq.${id}&done_at=is.null&attempts=lt.5&or=(claimed_at.is.null,claimed_at.lt.${staleClaim})`,
    { claimed_at: new Date().toISOString() }, true);
  if (!claimed.length) return 'not claimed';
  const item = claimed[0];
  try {
    const result = await handleOutboxItem(env, item);
    await sbPatch(env, `outbox?id=eq.${id}`, { done_at: new Date().toISOString(), last_error: result.startsWith('skipped') ? result : null });
    return result;
  } catch (err) {
    console.error(`Outbox ${item.kind} ${id} failed: ${err.message}`);
    await sbPatch(env, `outbox?id=eq.${id}`, { attempts: item.attempts + 1, last_error: err.message.slice(0, 500), claimed_at: null });
    return 'failed';
  }
}

// ── Birthdays ───────────────────────────────────────────────────────────
// WELLBEING_OPEN from the live config.js (site, Worker and database follow one switch)
async function wellbeingOpen() {
  try {
    const text = await (await fetch(`${SITE}/config.js`, { cf: { cacheTtl: 300 } })).text();
    return /const\s+WELLBEING_OPEN\s*=\s*true\b/.test(text);
  } catch {
    return null;   // unknown: leave the database setting as it is
  }
}

// CLASSES_SALES_OPEN from the live config.js (one switch for site and Worker)
async function classesSalesOpen() {
  try {
    const text = await (await fetch(`${SITE}/config.js`, { cf: { cacheTtl: 300 } })).text();
    return /const\s+CLASSES_SALES_OPEN\s*=\s*true\b/.test(text);
  } catch {
    return false;
  }
}

function giftCode(firstName) {
  const base = (firstName || 'BDAY').normalize('NFD').replace(/[^A-Za-z]/g, '').toUpperCase().slice(0, 8) || 'BDAY';
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return `${base}-BDAY-${Array.from(crypto.getRandomValues(new Uint8Array(4)), b => alphabet[b % alphabet.length]).join('')}`;
}

async function createPromotionCode(env, coupon, userId, firstName, expiresAt) {
  const code = giftCode(firstName);
  const promo = await stripe(env, 'POST', 'promotion_codes', {
    coupon, code, max_redemptions: '1', expires_at: String(Math.floor(expiresAt.getTime() / 1000)), 'metadata[user_id]': userId, 'metadata[reason]': 'birthday',
  });
  return { id: promo.id, code: promo.code };
}

// Gift = a product the member does not have yet (Lab products are never discounted)
async function createBirthdayGift(env, member, classesOpen) {
  const year = Number(berlinDate().slice(0, 4));
  const m = await memberMembership(env, member.user_id);
  const activeMonthly = m && m.billing_interval === 'month' && ['active', 'trialing'].includes(m.status) && !m.cancel_at_period_end && m.stripe_subscription_id;
  const activeAnnual = m && m.billing_interval === 'year' && m.status === 'paid' && new Date(m.current_period_end) > new Date();
  const purchases = (await sbGet(env, `purchases?user_id=eq.${member.user_id}&select=course_id`)).map(r => r.course_id);
  const hasCoaching = purchases.some(c => COACHING_COURSES.includes(c));

  // Claim this year's gift first, so a second run can't create a second one
  const [gift] = await sbInsert(env, 'birthday_gifts', [{ user_id: member.user_id, year, kind: 'promotion_code', offer: 'coaching_session' }], 'user_id,year');
  if (!gift) return 'already has this year’s gift';

  const expires = new Date(Date.now() + 14 * 24 * 3600 * 1000);
  try {
    if (activeMonthly) {
      // 20% off the next monthly payment, no code (coupon duration "once")
      await stripe(env, 'POST', `subscriptions/${m.stripe_subscription_id}`, { coupon: COUPON_CLASSES });
      await sbPatch(env, `birthday_gifts?id=eq.${gift.id}`, { kind: 'next_invoice_discount', offer: 'classes_month', stripe_subscription_id: m.stripe_subscription_id, expires_at: m.current_period_end });
    } else {
      const wantClasses = !activeAnnual && classesOpen;
      const wantCoaching = activeAnnual || !hasCoaching || !wantClasses;
      const classes = wantClasses ? await createPromotionCode(env, COUPON_CLASSES, member.user_id, member.first_name, expires) : null;
      const coaching = wantCoaching ? await createPromotionCode(env, COUPON_COACHING, member.user_id, member.first_name, expires) : null;
      await sbPatch(env, `birthday_gifts?id=eq.${gift.id}`, {
        kind: 'promotion_code', offer: classes && coaching ? 'classes_or_coaching' : classes ? 'classes_month' : 'coaching_session',
        code: classes?.code || null, stripe_promotion_code_id: classes?.id || null,
        code_coaching: coaching?.code || null, stripe_promotion_code_id_coaching: coaching?.id || null,
        expires_at: expires.toISOString(),
      });
    }
  } catch (err) {
    // Remove the claim so the next hourly run tries again
    await fetch(`${env.SUPABASE_URL}/rest/v1/birthday_gifts?id=eq.${gift.id}`, { method: 'DELETE', headers: sbHeaders(env) });
    throw err;
  }
  await sbRpc(env, 'award_badge', { p_user: member.user_id, p_badge: 'birthday', p_period: String(year) });
  return 'gift created';
}

// ── Scheduled jobs (hourly) ─────────────────────────────────────────────
async function runHourly(env) {
  const today = berlinDate(), hour = berlinHour();
  const log = [];

  log.push(`coaching sessions recorded: ${await sbRpc(env, 'record_completed_coaching_sessions')}`);

  // Wellbeing switch: config.js → database (the database enforces it for every member call)
  const wbOpen = await wellbeingOpen();
  if (wbOpen !== null) await sbRpc(env, 'sync_wellbeing_open', { p_open: wbOpen });
  log.push(`wellbeing open: ${wbOpen}`);

  const due = await sbRpc(env, 'due_birthdays', { p_day: today });
  if (due?.length) {
    const open = await classesSalesOpen();
    for (const member of due) {
      try { log.push(`birthday ${member.user_id}: ${await createBirthdayGift(env, member, open)}`); }
      catch (err) { console.error(`Birthday gift for ${member.user_id} failed: ${err.message}`); }
    }
  }

  if (hour >= 18) {
    for (const row of (await sbRpc(env, 'due_birthday_emails', { p_day: today })) || []) {
      const m = await memberMembership(env, row.user_id);
      await sbInsert(env, 'outbox', [{ kind: 'email_birthday', user_id: row.user_id,
        payload: { gift_id: row.gift_id, renewal_on: m?.current_period_end ? berlinDate(new Date(m.current_period_end)) : null },
        dedupe_key: `birthday:${row.gift_id}` }], 'dedupe_key');
    }
  }

  if (hour === 9) {
    for (const row of (await sbRpc(env, 'due_renewal_offers', { p_day: today })) || []) {
      await sbInsert(env, 'outbox', [{ kind: 'email_renewal_offer', user_id: row.user_id, payload: { membership_id: row.membership_id }, dedupe_key: `renewal:${row.membership_id}` }], 'dedupe_key');
      await sbPatch(env, `class_memberships?id=eq.${row.membership_id}`, { renewal_offer_sent_at: new Date().toISOString() });
    }
  }

  // Mondays 08:00 Berlin: check-in digest for Buse (flagged only, counts and flags, no notes)
  // and the weekly review emails for members (no health values)
  if (hour === 8 && new Date(`${today}T12:00:00Z`).getUTCDay() === 1) {
    // Digest only while wellbeing is open; review emails: the database returns only the
    // admin account while it is closed
    const overview = wbOpen ? (await sbRpc(env, 'checkin_overview', { p_weeks: 8 })) || [] : [];
    const flagged = overview.filter(m => m.flagged_now).map(m => ({
      name: m.name, email: m.email, reasons: m.reasons_now || [],
      counts: (m.weeks || []).slice(0, 2).map(w => ({ week: w.week, n: w.n })) }));
    log.push(`check-in digest: ${flagged.length} flagged`);
    if (flagged.length) {
      await sbInsert(env, 'outbox', [{ kind: 'email_checkin_digest', payload: { members: flagged }, dedupe_key: `checkin-digest:${today}` }], 'dedupe_key');
    }
    const due = (await sbRpc(env, 'due_weekly_reviews')) || [];
    const rows = due.map(r => ({ kind: 'email_weekly_review', user_id: r.user_id,
      payload: { review: { week: r.review?.week, sessions: r.review?.sessions, goal: r.review?.goal, goal_met: r.review?.goal_met, habits: r.review?.habits, badges: r.review?.badges } },
      dedupe_key: `review:${r.user_id}:${r.review?.week}` }));
    for (let i = 0; i < rows.length; i += 100) await sbInsert(env, 'outbox', rows.slice(i, i + 100), 'dedupe_key');
    log.push(`weekly reviews queued: ${rows.length}`);
  }

  // 03:00 Berlin: retention — check-in, sleep, journal and cycle data 24 months after the last entry
  if (hour === 3) log.push(`health data purged for ${await sbRpc(env, 'purge_old_health_data')} member(s)`);

  // Anything not sent yet (webhook missed, earlier failure) — oldest first
  const pending = await sbGet(env, `outbox?done_at=is.null&attempts=lt.5&select=id&order=created_at.asc&limit=50`);
  for (const { id } of pending) log.push(`outbox ${id}: ${await processOutbox(env, id)}`);
  console.log(log.join(' | '));
}

// ── Entry ───────────────────────────────────────────────────────────────
async function route(request, env, ctx) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204 });
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '');

  if (path === '/hooks/outbox' && request.method === 'POST') {
    if (request.headers.get('x-outbox-secret') !== env.OUTBOX_WEBHOOK_SECRET) return json({ error: 'unauthorized' }, 401);
    const body = await request.json().catch(() => ({}));
    const id = body.record?.id;
    if (id) ctx.waitUntil(processOutbox(env, id).catch(err => console.error(`Outbox hook ${id}: ${err.message}`)));
    return json({ ok: true });
  }

  if (path === '/public/cancel' && request.method === 'POST') {
    return routePublicCancel(env, request, await request.json().catch(() => ({})));
  }

  if (path.startsWith('/membership/')) {
    const member = await getMember(request, env);
    if (!member) return json({ error: 'not_signed_in' }, 401);
    if (path === '/membership/portal' && request.method === 'POST') return routePortal(env, member);
    if (path === '/membership/payments' && request.method === 'GET') return routePayments(env, member);
    if (path === '/membership/cancel' && request.method === 'POST') return routeCancel(env, member, await request.json().catch(() => ({})));
    if (path === '/membership/undo' && request.method === 'POST') return routeUndo(env, member);
  }
  return json({ error: 'not_found' }, 404);
}

function configProblem(env) {
  const missing = REQUIRED_ENV.filter(name => !env[name]);
  if (missing.length) return `missing environment variable(s) ${missing.join(', ')}`;
  const placeholders = Object.keys(OUR_PRICES).filter(id => id.startsWith('REPLACE_'));
  if (placeholders.length) return `price IDs not filled in: ${placeholders.join(', ')} (edit OUR_PRICES in worker.js)`;
  return null;
}

export default {
  async fetch(request, env, ctx) {
    const problem = configProblem(env);
    if (problem) {
      console.error(`Configuration error: ${problem}`);
      return withCors(json({ error: 'server_misconfigured' }, 500), request);
    }
    try {
      return withCors(await route(request, env, ctx), request);
    } catch (err) {
      console.error(`${request.method} ${new URL(request.url).pathname}: ${err?.message || err}`);
      return withCors(json({ error: 'server_error' }, 500), request);
    }
  },
  async scheduled(event, env, ctx) {
    const problem = configProblem(env);
    if (problem) { console.error(`Configuration error: ${problem}`); return; }
    ctx.waitUntil(runHourly(env).catch(err => console.error(`Hourly job: ${err?.message || err}`)));
  },
};

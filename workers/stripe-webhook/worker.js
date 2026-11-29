// Stripe → Supabase purchases sync — v4
// Source of truth: workers/stripe-webhook/worker.js in the site repo.
// Deployed separately in the Cloudflare dashboard (not part of the site build).
//
// Required environment variables (Cloudflare → Worker → Settings → Variables and Secrets).
// If any is missing, every request is refused with 500 and the log names the missing ones:
//   STRIPE_SECRET_KEY      Stripe secret key (reads checkout line items, subscriptions, customers)
//   STRIPE_WEBHOOK_SECRET  signing secret of this webhook endpoint (whsec_…)
//   SUPABASE_URL           https://<project>.supabase.co, no trailing slash
//   SUPABASE_SERVICE_KEY   Supabase secret key (sb_secret_…), or a legacy service_role JWT
//
// Stripe webhook events this endpoint must receive:
//   checkout.session.completed, customer.subscription.updated, customer.subscription.deleted
//
// v4 vs v3.2:
//  - Only our own products: every price is listed in PRICES below. Events for any other
//    price (e.g. the Substack "€5 a month" / "€30 a year" subscriptions in the same
//    Stripe account) are acknowledged and ignored.
//  - Members are matched by ID: at the first checkout the account is found once by email
//    (user_id_for_email) and the user, customer and subscription IDs are stored; every
//    later event (renewal, cancellation, undo, end) is matched by subscription ID.
//    A buyer without an account yet: the membership is kept with the email and the
//    Lab/coaching purchase goes to pending_purchases; both are linked when the account
//    is created (database trigger).
//  - Annual Live Classes = one-off payment for 12 months of access, never charged again.
//    Renewing early starts the new year when the paid one ends (annual_period_start).
//  - When a monthly membership is set to end at period end (our cancel sheet, the
//    Customer Portal or the public §312k page), the cancellation email is queued
//    (membership_cancellation_scheduled); a later undo or renewal clears it.
//  - Stripe API calls are pinned to one API version (STRIPE_API_VERSION).
//
// v3.x notes: detailed Supabase errors with the key type (never the key), new sb_secret_
// keys sent as apikey only, strict signature check, 500 on Supabase errors so Stripe
// retries, fail-fast on missing environment variables.

// ── Our products (everything else in the Stripe account is ignored) ──────
// kind: classes → class_memberships; lab / coaching → purchases (course_id)
const PRICES = {
  // Live Classes – Founding Member
  'price_1TghDGCzMFNh06fGU4EKPKSB': { kind: 'classes', plan: 'founding', interval: 'month' },       // €59 / month
  'REPLACE_WITH_PRICE_ID_FOUNDING_ANNUAL_499': { kind: 'classes', plan: 'founding', interval: 'year' },  // €499 one-off (buy.stripe.com/aFa4gy49j2Jm5W4cn01kA0r)
  // Live Classes (regular)
  'REPLACE_WITH_PRICE_ID_REGULAR_ANNUAL_899': { kind: 'classes', plan: 'standard', interval: 'year' },   // €899 one-off (buy.stripe.com/00waEWdJT97KgAI3Qu1kA0s)
  // The Lab System
  'price_1TggzlCzMFNh06fG00cN0NGK': { kind: 'lab', course: 'movement' },
  'price_1Tgh21CzMFNh06fGFohUgMWf': { kind: 'lab', course: 'sculpt' },
  'price_1Tgh2ZCzMFNh06fGuC0uglF1': { kind: 'lab', course: 'strength' },
  'price_1Tgh3MCzMFNh06fGMtaFifi8': { kind: 'lab', course: 'metabolic' },
  // Coaching
  'price_1TnF1sCzMFNh06fGkTCQXCkR': { kind: 'coaching', course: 'inperson-single' },
  'price_1TghKeCzMFNh06fGR3Xmir8s': { kind: 'coaching', course: 'inperson-10pack' },
  'price_1TnFCeCzMFNh06fGcff2Ha74': { kind: 'coaching', course: 'online-single' },
  'price_1TnFdzCzMFNh06fGvpH3Zv9g': { kind: 'coaching', course: 'online-8pack' },
};

const STRIPE_API_VERSION = '2024-06-20';
const SIGNATURE_TOLERANCE_SEC = 300;
const REQUIRED_ENV = ['STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET', 'SUPABASE_URL', 'SUPABASE_SERVICE_KEY'];

// ── Signature ────────────────────────────────────────────────────────────
async function verifyStripeSignature(payload, signature, secret) {
  if (!signature || !secret) return false;
  const parts = signature.split(',');
  const timestamp = parts.find(p => p.startsWith('t='))?.slice(2);
  const signatures = parts.filter(p => p.startsWith('v1=')).map(p => p.slice(3));
  if (!timestamp || signatures.length === 0) return false;
  if (Math.abs(Date.now() / 1000 - Number(timestamp)) > SIGNATURE_TOLERANCE_SEC) return false;

  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(`${timestamp}.${payload}`));
  const computed = Array.from(new Uint8Array(sig)).map(b => b.toString(16).padStart(2, '0')).join('');
  return signatures.some(v1 => timingSafeEqual(computed, v1));
}

function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// Participant name from the checkout's custom fields (first text field, whatever its label)
function extractParticipantName(customFields) {
  if (!Array.isArray(customFields)) return null;
  const nameField = customFields.find(f => f.type === 'text' && f.text?.value);
  return nameField ? nameField.text.value : null;
}

// ── Stripe + Supabase helpers ────────────────────────────────────────────
async function stripeGet(env, path) {
  const res = await fetch(`https://api.stripe.com/v1/${path}`, {
    headers: { 'Authorization': `Bearer ${env.STRIPE_SECRET_KEY}`, 'Stripe-Version': STRIPE_API_VERSION },
  });
  if (!res.ok) throw new Error(`Stripe GET ${path.split('?')[0]} failed: ${res.status} ${(await res.text()).slice(0, 300)}`);
  return res.json();
}

function isJwt(key) {
  return typeof key === 'string' && key.split('.').length === 3 && key.startsWith('eyJ');
}

function supabaseHeaders(env, extra = {}) {
  const key = env.SUPABASE_SERVICE_KEY;
  return {
    'apikey': key,
    // New sb_secret_… keys go in apikey only; legacy service_role JWTs also as Bearer
    ...(isJwt(key) ? { 'Authorization': `Bearer ${key}` } : {}),
    'Content-Type': 'application/json',
    ...extra,
  };
}

// What kind of key is configured, without revealing it
function describeKey(key) {
  if (!key) return 'SUPABASE_SERVICE_KEY is not set';
  if (key.startsWith('sb_secret_')) return 'key type: sb_secret (secret key)';
  if (key.startsWith('sb_publishable_')) return 'key type: sb_publishable (PUBLIC key, cannot write here)';
  if (isJwt(key)) {
    try {
      const claims = JSON.parse(atob(key.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
      return `key type: legacy JWT, role=${claims.role}`;
    } catch {
      return 'key type: legacy JWT (unreadable)';
    }
  }
  return 'key type: unknown format';
}

// "Supabase rpc upsert_class_membership → HTTP 401 42501: permission denied for function …"
async function supabaseError(res, env, what) {
  let detail;
  try {
    const body = await res.json();
    detail = `${body.code || ''}: ${body.message || body.msg || body.error || JSON.stringify(body)}`.trim();
    if (body.hint) detail += ` (hint: ${body.hint})`;
  } catch {
    detail = '(no JSON error body)';
  }
  let message = `Supabase ${what} → HTTP ${res.status} ${detail}`;
  if (res.status === 401 || res.status === 403) message += ` [${describeKey(env.SUPABASE_SERVICE_KEY)}]`;
  if (res.status === 404 && !/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(env.SUPABASE_URL || '')) {
    message += ` [SUPABASE_URL is "${env.SUPABASE_URL || '(not set)'}" — expected https://<project>.supabase.co, no trailing slash]`;
  }
  return new Error(message);
}

async function supabaseRpc(env, fn, args) {
  const res = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: 'POST', headers: supabaseHeaders(env), body: JSON.stringify(args),
  });
  if (!res.ok) throw await supabaseError(res, env, `rpc ${fn}`);
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

// Insert rows; duplicates (Stripe retries) are ignored
async function supabaseInsert(env, table, rows, onConflict) {
  const res = await fetch(`${env.SUPABASE_URL}/rest/v1/${table}${onConflict ? `?on_conflict=${onConflict}` : ''}`, {
    method: 'POST',
    headers: supabaseHeaders(env, { 'Prefer': 'resolution=ignore-duplicates,return=minimal' }),
    body: JSON.stringify(rows),
  });
  if (!res.ok) throw await supabaseError(res, env, `insert ${table}`);
}

const toIso = unixSeconds => (unixSeconds ? new Date(unixSeconds * 1000).toISOString() : null);

// ── Subscriptions ────────────────────────────────────────────────────────
// Our Live Classes price on a subscription, or null (= not ours, e.g. Substack)
function ourClassesPrice(subscription) {
  for (const item of subscription.items?.data || []) {
    const p = PRICES[item.price?.id];
    if (p && p.kind === 'classes') return p;
  }
  return null;
}

// Newer Stripe API versions keep the billing period on the subscription item
function subscriptionPeriod(subscription) {
  const item = subscription.items?.data?.[0] || {};
  return {
    start: subscription.current_period_start ?? item.current_period_start,
    end: subscription.current_period_end ?? item.current_period_end,
  };
}

// "Ends at period end": cancel_at_period_end, or a cancel_at on the period end
function isEnding(subscription) {
  if (subscription.cancel_at_period_end) return true;
  const period = subscriptionPeriod(subscription);
  return !!subscription.cancel_at && subscription.cancel_at === period.end && !subscription.ended_at;
}

async function saveSubscription(env, subscription, eventCreated, extra = {}) {
  const price = ourClassesPrice(subscription);
  if (!price) return false;
  const period = subscriptionPeriod(subscription);
  let email = extra.email || null;
  if (!email && subscription.customer) {
    // Only used if this is the first event we see for the subscription (the row needs an email)
    const customer = await stripeGet(env, `customers/${subscription.customer}`);
    email = customer.email || null;
  }
  await supabaseRpc(env, 'upsert_class_membership', {
    p: {
      stripe_ref: subscription.id,
      stripe_subscription_id: subscription.id,
      stripe_customer_id: subscription.customer || null,
      user_id: extra.userId || null,
      email,
      plan: price.plan,
      billing_interval: 'month',
      status: subscription.status,
      current_period_start: toIso(period.start),
      current_period_end: toIso(period.end),
      cancel_at_period_end: isEnding(subscription),
      ended_at: toIso(subscription.ended_at),
      event_at: toIso(eventCreated),
    },
  });
  console.log(`Membership ${subscription.id} (${price.plan}) → ${subscription.status}${isEnding(subscription) ? ', ending' : ''}, period end ${toIso(period.end)}`);
  return true;
}

// ── Event handlers ───────────────────────────────────────────────────────
async function handleCheckoutCompleted(env, event) {
  const session = event.data.object;
  const email = session.customer_details?.email || session.customer_email || null;

  const lineItems = await stripeGet(env, `checkout/sessions/${session.id}/line_items?limit=100`);
  const ours = (lineItems.data || []).map(item => PRICES[item.price?.id]).filter(Boolean);
  if (ours.length === 0) {
    console.log(`Checkout ${session.id}: no product of ours, ignored`);
    return new Response('Ignored: not our product', { status: 200 });
  }
  if (!email) {
    console.error(`Checkout ${session.id}: our product but no customer email`);
    return new Response('No email', { status: 200 });
  }

  // The one place email is used: find the account once, then everything goes by ID
  const userId = await supabaseRpc(env, 'user_id_for_email', { p_email: email });
  if (session.customer) {
    await supabaseInsert(env, 'stripe_customers', [{ stripe_customer_id: session.customer, user_id: userId, email_at_link: email }], 'stripe_customer_id');
  }

  const classes = ours.find(p => p.kind === 'classes');
  if (classes) {
    if (classes.interval === 'month' && session.mode === 'subscription' && session.subscription) {
      const subscription = await stripeGet(env, `subscriptions/${session.subscription}`);
      await saveSubscription(env, subscription, event.created, { email, userId });
    } else {
      // Annual: one-off payment, 12 months of access, never charged again
      const startIso = await supabaseRpc(env, 'annual_period_start', { p_user: userId, p_email: email });
      const start = new Date(startIso || event.created * 1000);
      const end = new Date(start);
      end.setUTCFullYear(end.getUTCFullYear() + 1);
      await supabaseRpc(env, 'upsert_class_membership', {
        p: {
          stripe_ref: session.id,
          stripe_customer_id: session.customer || null,
          user_id: userId,
          email,
          plan: classes.plan,
          billing_interval: 'year',
          status: 'paid',
          current_period_start: start.toISOString(),
          current_period_end: end.toISOString(),
          cancel_at_period_end: true,   // nothing renews; the year simply ends
          event_at: toIso(event.created),
        },
      });
      console.log(`Annual membership ${session.id} (${classes.plan}) ${start.toISOString()} → ${end.toISOString()}`);
    }
    try {
      // Informational list for the admin Participants tab; never blocks the membership
      await supabaseInsert(env, 'participants', [{
        full_name: extractParticipantName(session.custom_fields), email,
        class_tier: classes.interval === 'year' ? (classes.plan === 'founding' ? 'annual' : 'standard') : 'founding',
        stripe_session_id: session.id,
      }]);
    } catch (err) {
      console.error(err.message);
    }
  }

  // Lab and coaching purchases (course_id); live-lab-classes also kept for older pages
  const courses = [...new Set([
    ...ours.filter(p => p.kind !== 'classes').map(p => p.course),
    ...(classes ? ['live-lab-classes'] : []),
  ])];
  if (courses.length) {
    if (userId) {
      await supabaseRpc(env, 'record_purchases', { p_user: userId, p_courses: courses });
    } else {
      await supabaseInsert(env, 'pending_purchases', courses.map(course_id => ({
        email, course_id, stripe_session_id: session.id, stripe_customer_id: session.customer || null,
      })), 'stripe_session_id,course_id');
      console.log(`No account yet for checkout ${session.id}; ${courses.join(', ')} kept as pending`);
    }
  }
  return new Response('OK', { status: 200 });
}

// customer.subscription.updated / .deleted: renewals, payment problems, cancel at
// period end (from any source), undo, and the final end of a subscription
async function handleSubscriptionChange(env, event) {
  const subscription = event.data.object;
  const saved = await saveSubscription(env, subscription, event.created);
  if (!saved) return new Response('Ignored: not our product', { status: 200 });

  const previous = event.data.previous_attributes || {};
  const becameEnding = event.type === 'customer.subscription.updated' && isEnding(subscription)
    && ('cancel_at_period_end' in previous || 'cancel_at' in previous)
    && !(previous.cancel_at_period_end === true);
  if (becameEnding) {
    // Source stays whatever our own routes recorded first (dashboard / public form)
    await supabaseRpc(env, 'membership_cancellation_scheduled', { p_stripe_ref: subscription.id, p_source: 'portal' });
  }
  return new Response('OK', { status: 200 });
}

export default {
  async fetch(request, env) {
    if (request.method !== 'POST') return new Response('OK', { status: 200 });

    // 500 (not 400) so Stripe keeps retrying until the configuration is fixed
    const missing = REQUIRED_ENV.filter(name => !env[name]);
    if (missing.length) {
      console.error(`Configuration error: missing environment variable(s) ${missing.join(', ')} — set them in Cloudflare → stripe-webhook → Settings → Variables and Secrets`);
      return new Response('Server misconfigured', { status: 500 });
    }
    const placeholders = Object.keys(PRICES).filter(id => id.startsWith('REPLACE_'));
    if (placeholders.length) {
      console.error(`Configuration error: price IDs not filled in: ${placeholders.join(', ')} — edit PRICES at the top of worker.js`);
      return new Response('Server misconfigured', { status: 500 });
    }

    const payload = await request.text();
    const valid = await verifyStripeSignature(payload, request.headers.get('stripe-signature'), env.STRIPE_WEBHOOK_SECRET);
    if (!valid) return new Response('Invalid signature', { status: 400 });

    const event = JSON.parse(payload);
    try {
      switch (event.type) {
        case 'checkout.session.completed':
          return await handleCheckoutCompleted(env, event);
        case 'customer.subscription.updated':
        case 'customer.subscription.deleted':
          return await handleSubscriptionChange(env, event);
        default:
          return new Response('OK', { status: 200 });
      }
    } catch (err) {
      // 500 makes Stripe retry the event later
      console.error(`Error handling ${event.type} (${event.id}): ${err?.message || err}`);
      if (err?.stack) console.error(err.stack);
      return new Response('Error', { status: 500 });
    }
  }
};

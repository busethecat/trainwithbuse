# The Lab System — pre-launch notes

Everything to resolve before `LAB_SALES_OPEN` is switched on (Lab sales are closed until 2027). Not deployed (`docs` is in `.assetsignore`).

## Checkout
- **Rebuild the `bundle-checkout` Worker properly.** Status since 2026-11-30: its workers.dev URL is switched off, so it cannot create Checkout Sessions; the old code stays only in Cloudflare and is deliberately not in this repo. The rebuild needs:
  - an Origin check (trainwithbuse.com only), not just CORS headers;
  - a server-side sales switch (`LAB_SALES_OPEN` from the database, like `WELLBEING_OPEN`), so the Worker refuses checkouts while sales are closed;
  - fixed success/cancel URLs (the old Worker accepted any URL from the request);
  - member linking (`client_reference_id` / customer email), so stripe-webhook can attach the purchase to the right account;
  - escaping and validation as in the other Workers, plus a `wrangler.toml` in `workers/bundle-checkout/`.
- **Movement Lab price ID mismatch:** the old bundle-checkout used `price_1Tggz1…` (digit 1), stripe-webhook / member-api use `price_1Tggzl…` (lowercase L). Check both against Stripe and fix the wrong one.
- **Bundle discounts don't match:** `bundle.html` shows 15 / 20 / 25 % (2 / 3 / 4 Labs), the Lab pages and `welcome.html` say 5 / 10 / 15 %. The real discount comes from the Stripe coupons `BUNDLE2` / `BUNDLE3` / `BUNDLE4`; align coupons, pages and the Stripe bundle links on `welcome.html`.

## Dashboard
- Hide "Start your first Lab" for members who only have Live Classes until `LAB_SALES_OPEN` is true.

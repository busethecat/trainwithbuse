# Homepage redesign — notes

Open items collected for the homepage redesign (EN/DE/TR). Not live work; nothing here is deployed (`docs` is in `.assetsignore`).

## Layout
- **Top menu is cramped at 820 px (tablet portrait).** Nav items and the language switch crowd each other; check 768–1023 px.

## Content removed in the trust hotfix (Nov 2026), to bring back properly
- **Newsletter section:** comes back with double opt-in via the email-capture Worker (`source: 'homepage'`), with a consent checkbox and privacy link like the Lab and quiz forms.
- **Testimonials and rating:** only with real, verifiable reviews (no placeholders, no aggregateRating without a source).
- **Lab System teaser** ("Now let me show you something you've never seen before") introduced the `#programs` section; rethink the bridge.

## Credentials
- `about.html`, `about-de.html`, `about-tr.html` still name Charité (meta description, og:description, Charité section, credentials list) and Kioyo Performance Center. The homepage JSON-LD no longer names any institution (Person description and FAQ: movement scientist, MSc Movement and Training Science, 12+ years of coaching, works with professional athletes). Align the about pages in the redesign.

## Before the Lab launch
- **Bundle discounts don't match:** `bundle.html` uses 15 / 20 / 25 % (2 / 3 / 4 Labs), while the Lab pages and `welcome.html` say 5 / 10 / 15 %. Resolve before `LAB_SALES_OPEN` is switched on (and check the Stripe bundle links on `welcome.html` against the chosen prices).

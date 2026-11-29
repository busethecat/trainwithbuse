# Privacy policy & terms — points for legal review

Not published (the `legal` folder is excluded in `.assetsignore`).
Pages: policy.html (EN), policy-de.html (DE), policy-tr.html (TR). The DE/TR texts are
faithful translations of the EN text; none of the points below were changed in them.

## Language and structure
1. **Which language applies.** EN has no clause; DE and TR both say German applies. Decide one rule for all three pages.
2. **No withdrawal notice.** German law requires a Widerrufsbelehrung and model form for online consumer contracts (coaching, programs, class memberships); none exists in any language. "All sales are generally final" for digital programs only holds if buyers explicitly consent and acknowledge losing the right.

## Privacy
3. **Consent by using the site.** "By using our website… you agree to the practices" isn't a valid legal basis under GDPR.
4. **Outdated service providers.** The list names Calendly, Payhip and Formspree. It omits Stripe, Supabase (stores PAR-Q health answers, contact messages, class reservations and class attendance), Resend, Cloudflare Workers, Google Fonts and jsDelivr. Zoom was added in November 2026 (see 18).
5. **Health data needs explicit consent.** Pregnancy status, limitations and PAR-Q answers are special-category data (GDPR Art. 9); no explicit consent is described.
6. **Cookies / browser storage.** Login session and preferences are kept in browser storage; check against TTDSG § 25.
7. **"Within 30 days".** GDPR says "without undue delay, at the latest within one month". Minor.

## Terms
8. **"Based in Berlin"** vs the Impressum address in Schöneiche bei Berlin.
9. **"Include applicable taxes (MwSt exempt)".** Translated as "no VAT charged under § 19 UStG". A small business isn't technically "exempt"; confirm the wording.
10. **Outdated payment providers.** Terms say "booked through Calendly" and "payment… through Payhip"; the site uses Stripe and its own booking form.
11. **Responsibility and liability.** "You accept full responsibility" and "total liability limited to the amount paid" are likely invalid in German standard terms for injury, intent or gross negligence (§ 309 Nr. 7 BGB).
12. **Berlin courts** as the only venue can't be imposed on consumers; choice of German law is limited for EU consumers.
13. **"Continued use constitutes acceptance"** of changed terms generally isn't valid against consumers.
14. **"Lifetime access".** Whose lifetime, and what happens if the service shuts down?

## Cancellation
15. **Full fee for late cancellation or no-show** is a flat-rate charge; standard terms must let the customer prove a lower loss (§ 309 Nr. 5 BGB).
16. **The 14-day refund rule.** "Reviewed individually" contradicts "full refund if under 20%", and overlaps with the statutory withdrawal right (2).
17. **Replay promise.** Group classes promise a 24-hour recording; make sure it is actually provided for every class.

## Added November 2026
18. **Zoom (live classes and 1:1 video sessions).** Listed as a service provider since November 2026. Zoom Video Communications, Inc. is a US company: check the data processing agreement (DPA) with Zoom, the legal basis for the transfer to the USA (EU–US Data Privacy Framework certification or Standard Contractual Clauses), and whether recordings of live classes (24-hour replay) need their own notice or consent, since participants may be visible or audible in them.
19. **Class attendance tracking.** The dashboard records which live classes a member joined and when (used for the membership and for progress badges). Check the stated purpose and legal basis (contract performance vs legitimate interest) and the retention period (currently: until the account is deleted).
20. **Class reservation form.** Name, email and class interests are stored for the launch announcement. Check the retention period once classes have launched.

## Added November 2026 — public cancellation page (§312k BGB)
21. **Type of cancellation on the logged-out page.** The form asks for „Art der Kündigung“: ordentlich (at the end of the paid period) or außerordentlich (for an important reason), and requires a free-text „Kündigungsgrund“ for außerordentlich. Check the wording, whether a reason may be required at this step, and how an außerordentliche Kündigung is handled (it is reviewed by hand, not applied automatically).
22. **Cancellation declaration to save / print.** After „Jetzt kündigen“ the page shows the full declaration (date and time received, name, email, contract, type, reason if any, effective date, reference number) with a „Speichern / Drucken“ button, in addition to the confirmation email. Check that this meets the §312k requirement that the consumer can save the declaration with its date and time.

## Added November 2026 — member dashboard v2
23. **Birthday emails without opt-in.** The date of birth from registration is used for a yearly birthday email with a personal discount code (or an automatic 20% discount on the next monthly payment). There is no consent checkbox; every email has a one-click opt-out and the dashboard has a switch. Check whether this is allowed as existing-customer advertising (§ 7 Abs. 3 UWG) — which requires the address to come from a sale and the right to object at collection and in every email — or whether a separate opt-in is needed for members who never bought anything.
24. **Annual membership without auto-renewal.** Annual Live Classes are a one-off payment for 12 months that never renews; a renewal offer email goes out 30 days before the end. Check the wording on the sales pages and the checkout, and that the renewal email is a permitted existing-customer email.
25. **Logged-out §312k page.** "Verträge hier kündigen" (cancel-de.html, also EN/TR) is linked in every page footer and works without login; ordentlich cancels at the end of the paid period, außerordentlich is reviewed by hand. Check the button wording, the confirmation page, and that the confirmation email (date, time, reference) satisfies § 312k Abs. 4 BGB.
26. **Collecting the cancellation reason.** The cancel sheet asks an optional reason (no time / price / not what I expected / other); if none is given, the confirmation email offers the same one-click choices. Check that asking is allowed and that it never delays or conditions the cancellation.
27. **Future health data (HealthKit / Strava / Whoop).** The activity log already has sources for wearables and health apps, not active yet. Workout and heart-rate data are health data under GDPR Art. 9: explicit consent, a separate privacy notice, and a data-processing review are needed before any of them is switched on.

## Added December 2026 — weekly check-in
28. **Check-in data = possible health data (GDPR Art. 9).** The dashboard asks members once a week for energy, soreness and motivation (1–5). Soreness in particular can count as health data. Buse sees the answers per member (last 8 weeks, flagged when energy ≤ 2 or soreness ≥ 4 two weeks in a row) and gets a Monday email listing flagged members. Current wording under the card: "Helps Buse adapt your training. Only Buse sees it." Check whether explicit consent is needed (Art. 9(2)(a)) and how to ask for it, the purpose and consent wording in the dashboard and the privacy policy, the retention period (currently until the account is deleted), and whether the digest email to Buse's inbox is acceptable.

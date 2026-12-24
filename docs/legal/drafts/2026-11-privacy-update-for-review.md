# For the lawyer — Privacy Policy update of 2026-11-14 (avukat gözden geçirecek)

Published by the owner's decision **before** legal review; both changes are marked `LEGAL REVIEW REQUIRED` in all five dictionaries (`src/i18n/translations/{tr,en,de,fr,es}.ts`). The page now reads "Last updated: November 2026" (`legal.privacyLastReviewed`; Terms and Guidelines keep their own date).

1. **Reports, blocks and notifications** — first sentences rewritten. Signed-in reports are linked to the account; signed-out reports require a Cloudflare Turnstile check, and a keyed hash of the connection's IP address is kept in Cloudflare KV for at most 24 hours to limit misuse (5 per hour, one per card per 24 h). The report row itself holds no IP and no browser identifier. Code: `src/features/reports/` (PR #28).
2. **Automatic pre-screen** — new section. Cloudflare Workers AI (processor) pre-screens the text and language of a submitted thought; the result is admin-only; a human decides every thought; a possible self-harm risk is marked as a priority; kept as long as the thought; Cloudflare does not train models on it (source: developers.cloudflare.com/workers-ai/platform/data-usage/). Code: `src/features/moderation/providers/workersAi.ts` (PR #30).

Points to review: legal basis (legitimate interest vs. consent) for both; Turnstile as a Cloudflare service and the IP hash as personal data; Cloudflare's role and international transfers; whether the possible-crisis flag is special-category (health) data under KVKK/GDPR and what that requires; retention wording; whether an "automated processing" statement is needed (no decision is automated — a person decides).

## Account deletion paragraph — update needed (added 2026-11-28, NOT published)

**LEGAL REVIEW REQUIRED.** PR #35 (migration 0031, applied to production 2026-11-28; the behavior goes live when the PR is merged) changes what deletion does with retained records. The "Deleting your account" paragraph in all five dictionaries has not been changed.

What changes:

- Retained records move to **two separate, unrelated placeholder accounts** instead of one: one for content (published thoughts, now anonymous; reports the person filed), one for purchase records (Token ledger, wallet, purchase lots and allocations, refunds, orders, PDF unlocks, access codes, retained memory projects). Neither refers to the other.
- A retained memory project made from the person's **own** thought loses its link to that thought. Projects made from someone else's thought keep it.
- What is retained, and for how long, is unchanged.

Draft addition (after the sentence saying retained records are no longer associated with your identity):

- TR: “Saklanan satın alma kayıtları ile anonimleşen düşünceleriniz ve içerik bildirimleriniz birbirinden ayrı tutulur; kendi düşüncenizden hazırladığınız ve saklanması gereken anı projelerinde düşünceyle olan bağlantı kaldırılır.”
- EN: “Retained purchase records are kept separately from your anonymized thoughts and your content reports; where a memory project made from your own thought has to be retained, its link to that thought is removed.”

Points to review:

- The current wording says retained records are “no longer associated with your identity”. The ledger keeps the **Shopier order number**, and Shopier holds the buyer's details, so purchase records may be pseudonymous rather than anonymous. The claim may need narrowing.
- Timestamps of retained cards and orders could still be compared by someone with database access (the two placeholder accounts themselves carry only the day).
- The current list of retained records does not name purchase lots, refunds or memory projects.

# MINDOT

A limitless digital wall where anyone can leave a thought for strangers to discover — see [CLAUDE.md](./CLAUDE.md) for the full architecture.

## Getting started

```bash
npm install
cp .env.example .env.local   # then fill in the values below
npm run db:migrate
npm run db:seed
npm run dev
```

Open [http://localhost:3200](http://localhost:3200).

## Manual testing entry point

The exact order to go from a fresh checkout to a real, signed-in, authenticated
test session. Each step links to the section with the actual detail — this is
just the sequence, not a duplicate of it.

1. Create/configure Google OAuth credentials for local development — see
   "Google OAuth readiness" below.
2. Add the **localhost** authorized redirect URI from that section's table.
3. *(Only when deploying)* add the **production** authorized redirect URI
   from the same table — skip this step for local testing.
4. Configure `.env.local` — see "Environment variables" below.
5. Set `ADMIN_EMAIL`/`ADMIN_PASSWORD` and run `npm run db:create-admin` —
   see "Database commands" below for why the seeded `admin@mindot.dev` can't
   be signed into directly, and why Google sign-in never grants admin.
6. Start PostgreSQL — see "Local PostgreSQL" below.
7. Run migrations: `npm run db:migrate`.
8. *(Optional)* seed development data: `npm run db:seed`, then
   `npm run db:verify` to confirm it seeded correctly.
9. Start the application: `npm run dev`.
10. Sign in at `/admin/login` with your `ADMIN_EMAIL`/`ADMIN_PASSWORD`.
11. Work through "Manual QA — end-to-end checklist" below, A → K.

## Environments and deployment

Use separate databases, Google OAuth clients, and secrets for development,
staging, and production. Never copy production secrets into `.env.local` or
commit any environment file. The deployment platform must support a Next.js
Node.js runtime and PostgreSQL connectivity; no specific hosting provider is
required.

The production origin is `https://mind-ot.com`. MINDOT remains the product
and brand name; `mind-ot.com` is only its technical web address. Set both
`NEXT_PUBLIC_APP_URL` and `AUTH_URL` to the exact deployed HTTPS origin.

Builds deliberately do not require a database or OAuth credentials. Runtime
features validate their own configuration when invoked. A build is still
environment-specific: robots.txt, the sitemap, `metadataBase` and client-side
`NEXT_PUBLIC_*` values are fixed at build time, so staging and production are
built separately (see "Staging" below).

### Staging (`staging.mind-ot.com`)

A separate Cloudflare Worker, `mindot-staging` (`env.staging` in
`wrangler.jsonc`), on one fixed hostname — for mobile app development and
OAuth / Universal Links testing. Preview URLs are never a substitute for it.

| | Production | Staging |
|---|---|---|
| Worker | `mindot` (top level of `wrangler.jsonc`) | `mindot-staging` (`env.staging`) |
| Origin / `AUTH_URL` | `https://mind-ot.com` | `https://staging.mind-ot.com` (committed var) |
| `APP_ENV` | unset | `staging` (committed var) |
| Database | production Hyperdrive → production Neon DB | its own Hyperdrive → a separate, empty staging DB |
| Secrets | `wrangler secret put NAME` | `wrangler secret put NAME --env staging` |
| Indexing | robots.txt + sitemap | `Disallow: /`, empty sitemap, `noindex` on every page |

Guarantees in code (`src/lib/appEnvironment.ts`, checked by `npm test`):

- `APP_ENV=staging` refuses to build an auth config unless `AUTH_URL` is
  exactly the staging origin, so every Google/Apple `redirect_uri` is
  staging's; it never accepts the production origin.
- A staging Worker reaches the database only through its own `HYPERDRIVE`
  binding — no `DATABASE_URL` fallback. Wrangler never inherits `hyperdrive`
  into an environment, and `npm test` fails if staging's binding ever reuses
  production's id.
- `npm run build:cf:staging` refuses to run next to any `.env*`/`.dev.vars`
  file: OpenNext embeds every value from those files into the uploaded Worker
  bundle as runtime fallbacks, so staging is built from a clean worktree.
- Session cookies are host-only and staging has its own `AUTH_SECRET`, so a
  production session is never valid on staging.

Build, migrate and deploy staging:

```bash
git worktree add ../mindot-staging-build      # clean checkout: no .env.local
cd ../mindot-staging-build && npm ci
npm run build:cf:staging
STAGING_DATABASE_URL='postgresql://…' npm run db:migrate:staging   # all migrations, in journal order
npx opennextjs-cloudflare deploy --env staging
```

`db:migrate:staging` reads its target only from `STAGING_DATABASE_URL` in the
shell and refuses the local development `DATABASE_URL`. Create a staging
admin the same way as locally, with the staging connection string passed in
the shell: `DATABASE_URL='postgresql://…' ADMIN_EMAIL=… ADMIN_PASSWORD=… npm run db:create-admin`.

Manual, one-time setup (Cloudflare / Neon / Google / Apple accounts):

1. **Database** — create a new, empty Postgres database for staging (e.g. a
   separate Neon project or database). Not a branch or copy of production:
   that would bring real users and their content into staging.
2. **Hyperdrive** — `npx wrangler hyperdrive create mindot-staging-db
   --connection-string='postgresql://…'`, then add its id to `env.staging`
   as `"hyperdrive": [{ "binding": "HYPERDRIVE", "id": "<id>" }]`.
3. **Secrets** — `npx wrangler secret put <NAME> --env staging` for
   `AUTH_SECRET` (new, never production's), `GOOGLE_CLIENT_ID`,
   `GOOGLE_CLIENT_SECRET`, and optionally `AUTH_APPLE_ID`,
   `AUTH_APPLE_SECRET`, `AUTH_APPLE_TOKEN_KEY` (new key). Don't set
   `DATABASE_URL`, `EMAIL_PROVIDER`, `SHOPPIER_PRODUCT_URL` or
   `DILEKKUTUM_URL` on staging unless a test needs them — unset, email is
   never sent and commerce links stay disabled.
4. **Google OAuth** — a separate OAuth client for staging (recommended), with
   authorized redirect URI `https://staging.mind-ot.com/api/auth/callback/google`
   and JavaScript origin `https://staging.mind-ot.com`. Leave production's
   client unchanged.
5. **Apple (optional)** — a Services ID with domain `staging.mind-ot.com` and
   return URL `https://staging.mind-ot.com/api/auth/callback/apple`; generate
   its client secret with `npm run auth:apple-secret`.
6. **DNS** — nothing to create by hand: the first `deploy --env staging`
   attaches the `staging.mind-ot.com` custom domain (DNS record +
   certificate) to the `mindot-staging` Worker, since `mind-ot.com` is a zone
   in the same account.

## Environment variables

Copy `.env.example` to `.env.local` and fill in:

- `NEXT_PUBLIC_APP_URL` — public canonical origin; not a secret.
- `AUTH_URL` — Auth.js canonical origin; normally identical to the app URL.
- `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` — from a Google Cloud OAuth 2.0 Web application client. Redirect URI: `<origin>/api/auth/callback/google`.
- `AUTH_SECRET` — generate with `npx auth secret`.
- `DATABASE_URL` — a PostgreSQL connection string (see below).
- `ADMIN_EMAIL` / `ADMIN_PASSWORD` (and optionally `ADMIN_USERNAME`) — consulted only by `npm run db:create-admin`; `/admin/login` signs in with email + password, not username. See "Admin credentials login" in `.env.example`. Google sign-in never grants admin, regardless of email.

Public site identity itself (brand name, production URL, default description) is
centralized in `src/lib/siteConfig.ts`, not an environment variable — read from
there rather than hardcoding `MINDOT`/`mind-ot.com` in a new route's metadata.

## Local PostgreSQL

Any real Postgres works — pick whichever is easiest for you:

**Option A — Docker (optional, not required):**

```bash
docker run --name mindot-db -e POSTGRES_PASSWORD=password -e POSTGRES_DB=mindot -p 5432:5432 -d postgres:16
```

Then `DATABASE_URL=postgresql://postgres:password@localhost:5432/mindot`.

**Option B — a local PostgreSQL install.** Create a database named `mindot` and point `DATABASE_URL` at it.

**Option C — a free-tier hosted Postgres** (Neon, Supabase, Railway, etc.) — copy the connection string it gives you into `DATABASE_URL`.

## Database commands

- `npm run db:generate` — generate SQL migration files from `src/lib/db/schema.ts` after changing it.
- `npm run db:migrate` — apply generated migrations to `DATABASE_URL`.
- `npm run db:push` — push the schema directly without generating migration files (fast iteration in local dev only — prefer generate+migrate once the schema is stable).
- `npm run db:seed` — populate dev data: an admin user, a regular user, invitations in every state (active/expired/used/revoked), messages in every status (pending/approved/rejected, including one anonymous approved message and one approved+named message deliberately excluded from the personal wall), approved messages spread across several board tiles, personal wall visibility in both states, and representative Memory Project / digital access-code / physical-order data. Safe to re-run — see "Development seed data & test readiness" in CLAUDE.md for exactly what's created and why. Prints the digital access codes and physical order number it created, since those are otherwise unguessable.
- `npm run db:verify` — a repeatable automated check (no new dependency) that the seeded data's privacy/ownership invariants actually hold: anonymous authorship never reaches public output, pending/rejected messages stay private, wall curation and visibility are enforced at the query level, and access-code/ownership scoping can't be bypassed. Run it after `db:seed` (or any time you suspect a regression) — see CLAUDE.md for exactly what it checks.
- `npm run db:studio` — a local browser UI for inspecting the database.

**`admin@mindot.dev`/`visitor@mindot.dev` are backing data, not accounts you can sign in as** — their ids aren't real Google accounts. Google sign-in never grants admin, regardless of email (EPIC 035) — to test as an admin, set `ADMIN_EMAIL`/`ADMIN_PASSWORD` in `.env.local` and run `npm run db:create-admin`, then sign in at `/admin/login` with that email.

After seeding, try:

- `/invite/welcome-to-mindot` — an active invitation
- `/invite/expired-example`, `/invite/used-up-example`, `/invite/revoked-example` — the other invitation states
- `/board` — the real board, reading approved messages back out
- `/admin/moderation` — sign in at `/admin/login` (see above) to review the seeded pending messages
- `/u/devwall01` — the seeded enabled personal wall (one message deliberately hidden from it); `/u/devwall00` — the seeded disabled wall, showing the "private" state
- `/admin/access-codes` and `/admin/orders` — the seeded digital access codes (one of each status) and the one seeded physical order, already mid-fulfilment

### Standard card assets

`npm run assets:validate-standard` checks every runtime Standard card image
(`public/images/standard/web/*.png`, the only Standard artwork the app loads)
and exits 1 if any fails. Pass file paths after `--` to check a new export
before adding it: `npm run assets:validate-standard -- path/to/card.png`.

A runtime asset must be a non-interlaced PNG with a real alpha channel; its
outer pixel ring must not be fully opaque (a white/beige backdrop baked into
the export fails — the card must sit on transparency, with any shadow in
alpha); its longest side must be ≤ 1024px (~600px recommended); it must be
≤ 500 KB; it must carry no text/EXIF metadata; and a palette PNG needs at
least 64 colors. Failures that only a new export can fix are marked
`NEEDS-DESIGNER-EXPORT` — the gate never edits, crops or cleans an image.

Designer masters (full-size exports) are not runtime assets and should live
outside `public/`, since everything under `public/` is deployed publicly. Any
PNG left directly in `public/images/standard/` is listed as a master/candidate
with the same measurements, without affecting the exit code.

### Production database workflow

1. Create an empty production PostgreSQL database and set `DATABASE_URL` in
   the deployment environment.
2. Back up an existing database before every release.
3. Apply committed migrations in order with `npm run db:migrate` as a
   release step before serving the new application version.
4. Provision the admin account with `ADMIN_EMAIL`/`ADMIN_PASSWORD` (and
   optionally `ADMIN_USERNAME`) via `npm run db:create-admin` before the
   intended administrator needs `/admin/login`. Google sign-in never grants
   admin, regardless of email; later role changes for any account are
   database-managed.
5. Never run `npm run db:seed` in production. It creates development fixtures. `npm run db:verify` doesn't create or corrupt data (every check either reads or attempts a redemption that's expected to fail), but it's a development testing tool — there's no reason to run it against production either.

Do not use `db:push` for production. A database outage is a runtime service
failure and is handled by user-facing error boundaries; it must not expose a
connection string or environment-variable name to visitors.

## Google OAuth readiness

MINDOT uses Auth.js v5's Google provider (`src/features/auth/auth.ts`), routed
through its single catch-all handler at
`src/app/api/auth/[...nextauth]/route.ts`. That handler is what fixes the
exact callback path below — it isn't a guessed convention.

For each environment, create or configure an OAuth 2.0 **Web application** in
Google Cloud Console:

1. Configure the OAuth consent screen, application name, support contact,
   privacy URL, terms URL, and only the `openid email profile` scopes.
2. Add the exact authorized JavaScript origin and redirect URI for the
   environment you're configuring:

   | Environment | Authorized JavaScript origin | Authorized redirect URI |
   | --- | --- | --- |
   | Local development | `http://localhost:3200` | `http://localhost:3200/api/auth/callback/google` |
   | Production | `https://mind-ot.com` | `https://mind-ot.com/api/auth/callback/google` |

   (Local development's origin/port follows whatever `NEXT_PUBLIC_APP_URL`/
   `AUTH_URL` you actually set in `.env.local` — `http://localhost:3200` is
   this repo's own default in `.env.example`, matching `npm run dev`'s own
   pinned port; if you override the port, use that port instead.)
3. **Testing sign-in from a real phone over LAN** (e.g. opening
   `http://<your-machine's-LAN-IP>:3200` on a phone on the same network,
   rather than `http://localhost:3200` on the dev machine itself) needs one
   more deliberate step, or Google returns `Error 400: redirect_uri_mismatch`
   the moment "Continue with Google" is tapped. This is not a code bug:
   Auth.js computes the `redirect_uri` it sends to Google strictly from
   `AUTH_URL` (falling back to `NEXT_PUBLIC_APP_URL`/the actual request host
   only when `AUTH_URL` is unset — see `getAppUrl()`'s doc comment in
   `src/lib/env.ts`) — so as long as `.env.local` keeps `AUTH_URL` at its
   `http://localhost:3200` default, that is *always* the exact `redirect_uri`
   Auth.js sends, regardless of which origin the phone actually used to load
   the page. To test from a phone:
   1. Find your dev machine's LAN address (e.g. `ipconfig` on Windows,
      `ifconfig`/`ip addr` on macOS/Linux) — something like `192.168.1.143`.
   2. In Google Cloud Console, on the same **local development** OAuth
      client, add a *second* authorized JavaScript origin and redirect URI
      alongside the localhost ones from the table above: exactly
      `http://<your-LAN-IP>:3200` and
      `http://<your-LAN-IP>:3200/api/auth/callback/google`. Console accepts
      more than one of each — you don't need a separate client.
   3. Temporarily set both `NEXT_PUBLIC_APP_URL` and `AUTH_URL` in
      `.env.local` to that same `http://<your-LAN-IP>:3200`, restart
      `npm run dev`, then open that address on the phone.
   4. Revert both back to `http://localhost:3200` in `.env.local` when you're
      done — don't leave a LAN address configured, and never commit one to
      `.env.example` or any tracked file. This project's own architecture
      (see `getAppUrl()`/`getRequestOrigin()` in `src/lib/env.ts`) already
      forbids hardcoding a LAN IP in code or forcing `localhost` as a LAN/
      production callback for exactly this reason — a real device's network
      address is different for every developer and every network, so it can
      only ever be a per-session local config value, never a code constant.
4. Keep localhost, staging, and production as separate OAuth clients with
   explicit origins; avoid wildcard redirect URIs.
5. Verify `AUTH_URL` and `NEXT_PUBLIC_APP_URL` match the public origin for
   that environment exactly (scheme, host, and port).
6. Never commit a real `GOOGLE_CLIENT_SECRET` — it belongs in `.env.local`
   (gitignored) or your deployment platform's secret store only.

No real OAuth client, DNS record, database, or deployment is configured by
this repository.

## Production launch checklist

### Infrastructure

- [ ] Provision production PostgreSQL with backups and connection limits.
- [ ] Set every required environment variable from `.env.example` in the host.
- [ ] Apply all committed migrations; do not run the development seed.
- [ ] Confirm an environment-less `npm run build` still succeeds.

### Authentication and administration

- [ ] Complete Google consent-screen verification where required.
- [ ] Add the production origin and callback URL exactly.
- [ ] Set `AUTH_SECRET` to a new production-only value.
- [ ] Bootstrap the first admin once and verify moderation access.

### Domain and security

- [ ] Point `mind-ot.com` DNS to the selected host.
- [ ] Enforce HTTPS and verify canonical URLs and Open Graph images.
- [ ] Confirm private, invite, Memory, share-workflow, and admin routes are `noindex`.
- [ ] Obtain professional review of Privacy, Terms, and Community Guidelines drafts.

### Social and commerce

- [ ] Configure only real Instagram, TikTok, and YouTube URLs; unset entries stay hidden.
- [ ] Configure a real `SHOPPIER_PRODUCT_URL` before enabling purchase messaging.
- [ ] Verify `DILEKKUTUM_URL` and the documented manual order-reference workflow.
- [ ] Do not claim automated Shoppier or DilekKutum integration.

### Automated validation

- [ ] `npm run lint`
- [ ] `npx tsc --noEmit`
- [ ] `npm test`
- [ ] `npm run assets:validate-standard`
- [ ] `npm run build`

### Manual QA — end-to-end checklist

Run `npm run db:seed` first so pending content, both wall-visibility states,
and representative Memory Project/access-code/order data already exist —
see "Development seed data & test readiness" in CLAUDE.md. Run
`npm run db:create-admin` (see "Environment variables" above) if you want to
exercise the admin steps too, then sign in at `/admin/login` (see above —
the seeded admin user isn't a sign-in-able account, and Google sign-in never
grants admin).
Run `npm run db:verify` alongside this checklist to confirm the privacy/
ownership invariants below hold at the data layer, not just in the UI.

**A. Visitor**

- [ ] Homepage loads
- [ ] First-time onboarding opens automatically on a fresh visit
- [ ] Onboarding can be skipped (Skip, the close control, or Escape)
- [ ] Onboarding completion persists — it doesn't reopen automatically on the next visit
- [ ] Footer's "How MINDOT works" reopens onboarding on demand, from any page
- [ ] Header/footer navigation reaches Explore, Write, Privacy, Terms, Community Guidelines
- [ ] `/privacy`, `/terms`, `/community-guidelines` load and read correctly

**B. Authentication**

- [ ] Sign in with Google from `/write` (or the header)
- [ ] Sign out returns to a signed-out state (header avatar disappears)
- [ ] A returning signed-in visit doesn't require signing in again (session persists)
- [ ] The header avatar links to `/me`
- [ ] Visiting any `/admin/*` page while signed out (or signed in as a non-admin) shows "Admins only," not the real content or a crash

**C. Writing**

- [ ] Open `/write` — signed out shows the sign-in prompt, signed in shows the form
- [ ] Select a note template — the live preview updates
- [ ] Write content — the character counter updates
- [ ] Select anonymous sharing (the default) — preview hides name/photo
- [ ] Select named sharing — preview shows name/photo
- [ ] Submit — confirm the pending-state success message, with a next action (write another / view archive), not a dead end
- [ ] Confirm the new thought appears in `/me/cards` as "Pending review"

**D. Moderation**

- [ ] A newly submitted message remains "pending" and does not appear on `/board`
- [ ] `/admin/moderation` lists the pending thought(s)
- [ ] Admin can approve one — it disappears from the pending queue
- [ ] Admin can reject another — it disappears from the pending queue
- [ ] The approved message now appears correctly on `/board`
- [ ] The rejected message never appears on `/board` or anywhere public

**E. Board**

- [ ] `/board` loads and pans/zooms
- [ ] Approved messages appear, positioned deterministically
- [ ] An approved anonymous message's author identity never appears (name/photo absent)
- [ ] An approved named message shows its name (and photo, if set) — and only there, never for an anonymous one
- [ ] Hovering/focusing a note reveals its "Preserve"/"Share" actions
- [ ] "Preserve" opens `/memory/[messageId]`; "Share" opens `/share/[messageId]`

**F. Personal space**

- [ ] `/me` loads (signed in) and shows your display name/avatar
- [ ] Activity counts (thoughts written, published, pending review) reflect real data
- [ ] `/me/cards` lists your own cards in every state (published/in review/hidden/not published), with the status filter; `/me/cards` and `/me/cards` redirect there
- [ ] "Create PDF / Image" on a published card opens the design picker without a separate save step; pressing it again reuses the same project
- [ ] The wall visibility toggle and description field in `/me` are present and clearly labeled

**G. Personal wall**

- [ ] With your wall disabled, `/u/[your publicId]` shows the "this wall is private" state, not your notes
- [ ] Enabling your wall makes `/u/[your publicId]` show your named, approved, curated-in notes
- [ ] A wall with zero eligible notes shows a distinct "waiting for its first thought" empty state, not an error
- [ ] A named approved note you haven't excluded appears on your wall
- [ ] An anonymous note of yours never appears on your wall, regardless of wall visibility
- [ ] "Remove from personal wall" in `/me/cards` removes a note from your wall without touching the board
- [ ] "Add to personal wall" restores it
- [ ] The public wall link in `/me` is copyable and correct
- [ ] "Share my wall" is only offered while the wall is enabled and has content
- [ ] The wall's Open Graph preview never reveals identity for a disabled or empty wall

**H. Memory Project**

- [ ] Start a Memory Project from an approved message (via "Preserve")
- [ ] Choose capture mode (note only / with surrounding notes) and output type
- [ ] Create the project
- [ ] For a digital frame project, select a frame template — every template renders
- [ ] Download the PDF and confirm it opens
- [ ] View the PDF inline (admin order detail's "View PDF," or `/me/cards`)
- [ ] Turkish/German/French/Spanish diacritics render correctly in the PDF (already confirmed programmatically this EPIC — see the Final Report; re-confirm visually if content changes)

**I. Digital product flow**

- [ ] Redeem the seeded active/unassigned access code (printed by `db:seed`) against a `digital_frame` project — access is granted
- [ ] Entering an invalid code shows a clear, specific error
- [ ] Entering the already-redeemed seeded code again (against a different project) is rejected
- [ ] Entering the seeded revoked code is rejected
- [ ] Entering the seeded expired code is rejected
- [ ] Sign out and back in, revisit the unlocked project — access persists without re-entering the code
- [ ] Download only becomes available after access is actually granted

**J. Physical gift flow**

- [ ] Create a `physical_gift` project — an order number is generated
- [ ] The order-number-entry instructions for DilekKutum are visible and clear
- [ ] The "choose your box and packaging" handoff link is present
- [ ] As admin, find the order in `/admin/orders` by its number
- [ ] Admin can update its status, and the change is reflected back to the buyer's `/me/cards`

**K. Admin**

- [ ] `/admin/moderation` — pending queue, approve, reject
- [ ] `/admin/invitations` — create, copy link, active/expired/used/revoked states render distinctly (the seeded ones already cover every state)
- [ ] `/admin/access-codes` — issue, list, revoke; the seeded active/redeemed/revoked/expired codes all show distinct statuses
- [ ] `/admin/orders` — list and detail view
- [ ] Order detail's PDF view/download works
- [ ] Every `/admin/*` page independently rejects a non-admin session, not just the nav that links to it

**L. Token purchase (Token Al V1) — on staging, with sales closed**

No real payment, ever: Tokens are credited by hand after a Shopier order is checked (see "Token purchase" in CLAUDE.md). Use a test account and the admin account; every test order number starts with `STAGING-TEST-` (e.g. `STAGING-TEST-001`) so it's recognizable in the ledger, which is append-only — test entries stay there.

- [ ] With no `SHOPIER_TOKEN_*_URL` set: `/tokens` shows the three packages (10 Tokens / 12 TL, 50 / 50, 100 / 80), "not on sale" on each and the "not on sale yet" notice — no Shopier link anywhere in the page source
- [ ] `/tokens` signed out: packages and prices, the sign-in prompt and sign-in options; no balance, no email, no Shopier link
- [ ] `/tokens` signed in: your Token balance and your account email, the "use your MINDOT email on Shopier" hint, the manual-crediting notice; no promised time
- [ ] `/tokens` page source has `noindex`, and `/sitemap.xml` doesn't list it
- [ ] Package links (only once setting them on staging is approved — still no payment): a valid `https://www.shopier.com/<product>` link shows "Buy on Shopier" for that package only, opening in a new tab; an `http://`, other-host or malformed value keeps that package "not on sale" and never appears in the page source; the other packages are unaffected
- [ ] Header (both CTA zones, 375 / 390 / 768px and desktop) and homepage hero: "Buy Tokens" sits after the write CTA, links to `/tokens`, no horizontal overflow, visible keyboard focus
- [ ] `/admin/users`: the search finds users by part of their email or name, case-, accent- and Turkish-I-insensitive (`ismail` finds `İsmail`, `info` finds `Info@…`); a search with no match shows "no users match"
- [ ] "Record Shopier purchase" (separate from "Grant Tokens"): the dialog shows the account's email, three packages with prices, required order number and buyer email; there is no amount or price field
- [ ] Record `STAGING-TEST-001` (50 Tokens) with the account's own email: success message, the row's balance grows by exactly 50, `/admin/tokens` shows a "Purchase" entry of +50 with `shopier · STAGING-TEST-001`, the recording admin and the note `email: matched` (the history view doesn't show the package id; the amount identifies it)
- [ ] Submit the same order again for the same account and package: "already recorded", balance unchanged
- [ ] The same order for another account, or for another package: "already used on <date> for <user>", nothing credited
- [ ] A different buyer email without manual review: "emails don't match", nothing credited; tick manual review without a reason: "give a reason", nothing credited; with a reason: credited, and the ledger note says `email: manual review — …` without the buyer email
- [ ] Invalid order number (`ab`, `12/34`), invalid email, unknown package: a clear error, nothing credited; double-clicking "Record" credits once
- [ ] PDF panel (`/memory/[id]` or `/me/cards`, a locked personal PDF): with 0 Tokens a "Buy Tokens" link to `/tokens` under the explanation; with ≥ 1 Token the unlock button and no link; once unlocked, or for a source that's no longer public, no link
- [ ] After the tests, the test account's balance equals the sum of its ledger entries in `/admin/tokens`

**Resilience (any section)**

- [ ] Database and OAuth failure screens are friendly and reveal no secrets

## Learn more

- [CLAUDE.md](./CLAUDE.md) — architecture rules and conventions for this project.
- [Next.js Documentation](https://nextjs.org/docs)
- [Drizzle ORM Documentation](https://orm.drizzle.team/docs/overview)
- [Auth.js Documentation](https://authjs.dev)

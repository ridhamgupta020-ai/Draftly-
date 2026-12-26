# Draftly

**Where ideas become stories.** A fresh, responsive blogging and digital publishing application. Supabase is the only application backend: authentication, PostgreSQL database, authorization, media storage and server-side database functions. The frontend is HTML, CSS and modern JavaScript; Node.js is only used as a local development file server.

## 1. First: create the Supabase database

1. Create a **new** project at https://supabase.com/dashboard.
2. Open the project and go to **SQL Editor** → New query.
3. Copy the entire contents of `supabase/schema.sql` into SQL Editor and run it. It is transactional and repeatable: it creates or retains the seven tables and rows, installs indexes, functions, triggers, privileges, RLS and two Storage buckets, and asks PostgREST to reload its schema cache. It never resets or deletes existing database rows. Existing usernames that match Draftly's old generated `writer_<32 hex characters>` format are changed to a readable display-name slug with a short unique suffix; custom usernames and stable ID-based profile URLs are retained. If a pre-existing table has a different/partial column layout, inspect that table before applying; this migration intentionally does not drop or rewrite existing records.
4. Run `supabase/verify_setup.sql` to inspect the structure; it reports missing tables without failing when the schema has not been installed.
5. Obtain your project URL and **public publishable key** (or legacy anon key) from your project settings/connect panel. Do **not** put a service-role key, secret key or database password in the frontend.
6. Edit `public/config.js`:

```js
window.DRAFTLY_CONFIG = {
  SUPABASE_URL: "https://YOUR_PROJECT_REF.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "YOUR_PUBLIC_PUBLISHABLE_KEY"
};
```

The public config is not a secret. All data security is enforced by the database and Storage policies, not by obscuring that key. Leave empty values for read-only preview mode. No demo account or fake writes are used.

## 2. Configure authentication

- Enable Email in Supabase Authentication. For production, leave email confirmation enabled and configure SMTP for reliable email delivery.
- Set the Authentication Site URL to your deployed app origin (for local testing use `http://localhost:3000/`).
- Add allowed redirect URLs for local and deployed app roots, including the recovery redirect with `?recovery=1`. For example, `http://localhost:3000/` and `http://localhost:3000/?recovery=1`. Add the corresponding exact HTTPS URLs for your production hostname.
- For Google: create a Web application OAuth client in Google Cloud, enable Google in Supabase Authentication → Providers and paste the client ID and secret **only into Supabase**. Add the callback URL Supabase provides to Google's authorized redirect URIs, typically `https://YOUR_PROJECT_REF.supabase.co/auth/v1/callback`. Add your app origin where Google requires authorized JavaScript origins. Google sign-in remains unavailable until you configure the provider.
- The app uses PKCE. Initiate confirmation, sign-in and password recovery from the same browser where you complete the flow.
- Test account signup, email confirmation, login, password recovery and Google login after connecting.

## 3. Run locally

Install Node.js 20 or later, extract the ZIP, open the project directory and execute:

```bash
npm start
```

Open **http://localhost:3000/**. There is no install/build step required. The browser loads a pinned Supabase JavaScript SDK from jsDelivr only when configured; it needs network access to that CDN and your Supabase project. The preview mode uses local example content only, with live-only operations disabled.

If port 3000 is occupied:

```bash
PORT=3001 npm start
```

Remember to add the new origin to your auth configuration.

## 4. Included features

- Responsive discovery homepage, topic filters, full-text story search, latest and following feeds.
- Email/password signup, login, recovery and Google OAuth integration through Supabase.
- Public writer profiles, custom usernames, biography and avatars.
- Markdown writing editor, formatting toolbar, preview, word count, reading-time calculation, private drafts and cover upload.
- Private drafts autosave after 1.5 seconds. Published stories are never changed by autosave; edits stay in tab-scoped recovery storage until the writer explicitly saves or publishes. Recovery data is removed when the account changes or signs out.
- Publish, edit, unpublish and delete your own stories. Writer dashboard with article counts and likes.
- Like, bookmark, respond to stories, follow writers, share article links and notification inbox.
- Download-free public reading after configuration, with database-generated social notifications.
- Light/dark appearance, responsive layout, safe text rendering, and clear empty/error states.
- Media validation and Supabase Storage policies; cover URLs are signed for 10 minutes to limit draft exposure. Previously issued signed URLs remain usable until their expiry even if a story is unpublished.

## 5. Data model

| Table | Purpose |
| --- | --- |
| profiles | One public writer profile per Supabase Auth user |
| articles | Author-owned drafts and public stories; title, body, tags, cover path and timestamps |
| comments | Story responses with article/author relationships |
| likes | Unique reader/article interactions |
| bookmarks | Private reader library |
| follows | Unique writer relationships |
| notifications | Recipient-only inbox populated by trusted database triggers |

The SQL adds row-level policies and column-level write grants, so a client cannot publish under a different writer's identity or fabricate notifications. The auth trigger creates profiles, and article timestamps are assigned in PostgreSQL. The `search_articles` function performs database-backed search under the caller's privileges. Published stories are public; drafts are owner-only. No separate Firebase, custom REST server or API secrets are required.

The two Storage buckets are:
- `draftly-covers`: private covers; only the owner or readers of a published story may request signed access.
- `draftly-avatars`: public profile photos, with owner-scoped upload/removal.

Uploads that are replaced or removed are not automatically garbage-collected. For an active production project, implement a scheduled orphan-media cleanup process after validating references and retention requirements. Never delete referenced media.

The optional title/topic relevance search update is prepared separately at `supabase/migrations/20261226_search_ranking.sql`. It is not applied by the app or CI. Review it and test it against a staging database before any manual application. Do not run it against production without explicit approval.

## 6. Deploy

Deploy the **public/** directory to any HTTPS static hosting service. The provided `vercel.json` configures the static output and basic response headers. In Vercel, choose Other/no framework and set Output Directory to `public` if needed. Do not configure a Node.js backend service: Supabase handles data and authentication.

Update your Supabase Site URL/redirect allowlist to the deployed HTTPS domain. No build system or server secret is required. For production, use an explicitly reviewed Content Security Policy that allows your actual Supabase and SDK origins, and configure auth rate limits, SMTP, abuse moderation, backups and retention according to your deployment. Do not call this deployment production-ready until live tests pass.

## 7. Verification

```bash
npm test
npm run check
npm run test:browser
```

The Node tests cover autosave serialization and retries, search query normalization and rank preservation, article metadata updates, SQL security invariants, rendering, HTML escaping, image signatures, safe media URLs and helpers. `test:browser` runs the Playwright preview suite in `tests/smoke.py`; it overrides the browser's `config.js` response with empty configuration, so it does not contact Supabase or write data.

```bash
python3 -m pip install playwright
python3 -m playwright install chromium
python3 tests/smoke.py
```

The Playwright suite checks home, discovery, search, article metadata, authentication guards, profiles, dashboard, editor guard, error routes, JavaScript errors and horizontal overflow at 320, 360, 375, 390, 430, 768, 1024, 1440 and 1920 pixels. It saves desktop and mobile screenshots under ignored `test-results/`. It does not test live draft persistence or RLS; those require a separately configured disposable Supabase project. Article metadata updates in the browser after client-side rendering. Hash-based routes are not guaranteed to provide complete metadata to crawlers that do not execute JavaScript, so this implementation does not claim server-rendered SEO.

### Live two-account verification checklist (before deployment)
Use two disposable users A and B.

1. Sign up A, confirm email, and verify that the profile was auto-created.
2. Sign up B and verify password and Google flows where configured.
3. A uploads a cover and saves a draft. Log out and confirm the draft ID cannot be read by anonymous visitors. As B, confirm A's draft and its cover cannot be read, edited or deleted.
4. A publishes the story. Anonymous visitors should now be able to read it.
5. B likes, bookmarks, responds and follows A. A should receive notifications and be able to mark them read; B must not be able to read A's notifications, spoof the sender or see another user's bookmarks.
6. B should be unable to update A's story/profile. A can edit or unpublish their own story. A draft should become invisible to B; existing signed cover links expire within 10 minutes.
7. Verify signed-out account pages do not show old private content.
8. Confirm on mobile and desktop: homepage, auth, editor, search, article, dashboard and profiles.
9. Confirm storage size/MIME restrictions and access policies. Inspect the actual RLS and grant configuration with the supplied read-only SQL and audit it against your project's existing policies.

## Project layout

```
Draftly/
  public/
    index.html        # app root
    styles.css        # responsive visual system
    config.js        # your Supabase public configuration
    app.js            # screens, routing, editor and event handling
    db.js             # Supabase SDK operations
    utils.js          # safe markdown, URL and form helpers
    preview.js        # read-only demo stories
  supabase/
    schema.sql        # complete initial schema
    verify_setup.sql  # read-only structural checks
  tests/
    utils.test.js
    render.test.js
    smoke.py
  server.mjs          # local static server
  package.json
  vercel.json
```

No credentials, remote schema changes, hosting subscriptions or Google configuration are included. Set up Supabase yourself, then connect the frontend using the documented public values.

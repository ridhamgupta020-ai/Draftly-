# Draftly reliability and production readiness

**Branch:** `fix/draftly-priority-reliability`
**Base:** fetched `origin/main` at `51b06d5`
**Updated:** 2026-12-26

## Verified repository and configuration findings

- The app remains static HTML, CSS, and ES modules. Supabase is the only application backend. No framework migration was made.
- `public/config.js` points to project reference `xaqzevhjcewpkdyapyay`; the configured credential is a public publishable key. The brief supplied no separate intended project reference to compare against. No key value is recorded here.
- Supabase initialization rejects `sb_secret_` keys and JWTs whose role is not `anon`. Missing configuration stays in read-only preview/setup mode.
- The SQL defines RLS for articles, profiles, comments, likes, bookmarks, follows, and notifications; private cover and public avatar storage policies; and an invoker search RPC. Policies were inspected locally only.
- No live database was contacted, no SQL was executed, and no user data was read or changed.

## Implementation status

| Area | Status | Evidence / limitation |
|---|---|---|
| Latest main and working tree inspection | Completed and verified | Fetched `origin/main` (`51b06d5`); started this branch from it with a clean tree. |
| Autosave debounce, serialization, stale-response handling, retry state | Completed and verified at unit level | `DebouncedSaveQueue` tests cover debounce, concurrent requests, stale completion, and retry after failure. |
| Editor autosave integration | Implemented but not verified with Supabase | Private drafts autosave after 1.5 seconds. Published articles do not autosave to the database. Unsent content is recovered from session storage and cleared on logout/account change. Live save, refresh, and publish scenarios need a disposable Supabase project. |
| Search input handling and ranked result hydration | Completed and verified in Node | Empty/long queries are normalized; RPC ranking order is retained and duplicate IDs removed. |
| Search ranking SQL | Implemented but not verified against PostgreSQL | Prepared as `supabase/migrations/20261226_search_ranking.sql`; uses invoker security and published-only filtering. It has not been executed. |
| Article metadata | Implemented and unit tested | Updates title, description, canonical URL, Open Graph, Twitter, publication date, author, and robots metadata on client navigation. Hash routes remain a crawler limitation; server/prerendered HTML was not added. |
| Image upload content checks | Completed and verified at unit level | JPEG, PNG, WebP, and AVIF file signatures are checked before upload. |
| Signed cover request deduplication and account cache invalidation | Implemented but not integration tested | Concurrent requests share one in-flight request; user changes invalidate the cache generation. |
| Local development server exposure | Completed and verified by code inspection | The static server now listens on loopback instead of all network interfaces. |
| Existing XSS, URL, ownership, RLS, storage, auth, and privacy controls | Implemented but not fully verified | Static code and policy regression checks pass. No two-account or live Supabase tests were run. |
| Responsive layout browser suite | Implemented but not verified in this environment | Playwright coverage includes nine widths and seven routes; test config overrides Supabase config to empty preview mode and writes no database data. |
| Browser screenshots | Implemented but not generated | The Playwright suite writes desktop/mobile screenshots under ignored `test-results/`; Playwright could not be installed locally. |
| GitHub Actions CI | Implemented but not run | Workflow installs Node and Python Playwright/Chromium, then runs syntax, unit, static-file, and preview browser checks without Supabase credentials. |
| Production SQL, cross-user authorization, draft persistence, OAuth, and deployment verification | Blocked | Require a disposable Supabase project and credentials. Production SQL was not run. |
| Lighthouse, real-device overflow, and performance measurements | Not started | No measurements are available. |

## Checks

`npm ci` completed with no dependency changes and reported zero vulnerabilities. Final local checks: `npm run check` passed; `npm test` passed 23/23; `tests/smoke.py` parsed successfully.

Playwright is not installed locally. Installing `@playwright/test` failed because `registry.npmjs.org` could not be resolved (`ENOTFOUND`); the Python install also found no package versions. `npm run test:browser` therefore failed with `ModuleNotFoundError: No module named 'playwright'`. The repository does not add a Node Playwright dependency; CI installs Python Playwright and Chromium. A local Chrome/CDP fallback also failed to produce rendered page content, so no browser or viewport result is claimed.

## Database and deployment

No SQL was applied. The search migration is a separate reviewable file and needs staging verification before anyone considers production use. No deployment was performed. SEO metadata runs after JavaScript loads and is not guaranteed for crawlers that do not execute the SPA.

## GitHub delivery

The branch contains commit `bb332df` (`v9`) on top of fetched `origin/main` at `51b06d5`. The working tree is clean. Push was attempted and GitHub returned `Permission to ridhamgupta020-ai/Draftly-.git denied to Ridhamgupta805` (HTTP 403). No PR was opened because the branch could not be pushed. Do not merge into `main`.

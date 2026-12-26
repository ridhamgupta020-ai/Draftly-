# Draftly 2.0 — Implementation Status

**Release:** The Creator Experience  
**Branch:** `feature/draftly-2-0-creator-experience`  
**Last updated:** 2026-12-26

## Architecture audit

The current project is a static HTML/CSS/ES module app in `public/`. It uses Supabase directly for Auth, Postgres, RLS, Storage, and database-triggered notifications. `server.mjs` is a local static file server. The README explicitly says not to deploy it as an API backend. The requested FastAPI services are not present yet; Phase 1 keeps the existing Supabase core intact, and later backend features still need a FastAPI design and implementation.

The schema defines seven tables: profiles, articles, comments, likes, bookmarks, follows, and notifications. It enables RLS, uses scoped policies and column grants, provides a search RPC, and configures private cover and public avatar buckets. The frontend uses hash routes and has no build dependencies. Supabase policy behavior and live data were not verified against the connected production project.

## Feature status

| Feature | Status | Evidence / limits |
|---|---|---|
| Repository, architecture, dependency, route, and schema inventory | Completed and verified | Inspected tracked files, package scripts, README, app, utilities, server, tests, and Supabase schema. |
| Existing local tests and syntax checks | Completed and verified | `npm test`: 10 passed. `npm run check`: passed. |
| Reading time for empty content | Completed and verified | Empty content now reports 0 minutes; unit test passes. |
| Singular/plural like labels | Completed and verified | Story cards say “1 like”; render test covers the singular case. |
| Article browser title | Completed and verified | Article title is used after client rendering; render test covers it. |
| Duplicate topic section | Completed and verified | Removed the second copy from the home/discovery sidebar. |
| Exclude current user from writer suggestions | Completed and verified in preview rendering | Suggestion selection filters the signed-in user by ID; live account case awaits Supabase. |
| Username validation and availability | Implemented but not verified against Supabase | Profile editor checks format, reserved names, and availability; unique database constraint protects concurrent claims. Requires a connected account to exercise. |
| Short readable generated profile usernames | Implemented but not verified against Supabase | Repeatable schema migration changes only old UUID-generated names and creates readable handles for new accounts. Migration has not been executed against a database. |
| Stable profile links | Completed and verified by code inspection | Existing app profile routes use user IDs and are unchanged. |
| Responsive overflow checks at 320, 375, 390, 430, 768, 1024, 1440, and 1920 px | Implemented but not verified | `tests/smoke.py` now checks home, discovery, and article routes at these widths. Playwright is not installed in the environment, so the browser run was unavailable. |
| Authentication, RLS, storage access, and cross-user privacy | Implemented but not verified | Policies and client flows exist. No live Supabase connection or two-account test was performed. |
| Article serialization and unexpected production text | Blocked | Markdown renderer escapes content and renders stored body text; production article data was not accessible to compare against the reported issue. |
| Mobile visual fit, navigation, and card clipping | Implemented but not verified | Responsive breakpoints exist and a viewport test is prepared, but no browser engine was available to execute it. |
| Draft saving and publishing | Implemented but not verified against Supabase | Existing editor calls Supabase and the schema has owner-scoped policies; no live database was connected. |
| Homepage, discovery, editor, reader, profile, and dashboard baseline | Implemented but not verified as a production system | Existing features are present; new Draftly 2.0 redesign and expanded capabilities remain. |
| AI assistant, creator analytics, advanced reader tools, complete social features, realtime notification center, portfolio, Shorts, Circles, publications, series, achievements, and Wrapped | Not started | No production implementation verified for these roadmap features. |
| Admin tools, production FastAPI services, CI, security/performance hardening, PWA, and complete WCAG 2.2 AA verification | Not started | Requires phased design, implementation, connected services, and deployment checks. |

## Database changes

Updated `supabase/schema.sql` additively. It now generates compact readable handles and migrates existing handles only when they match the former `writer_` plus 32-hex-character pattern. Custom profile usernames and records remain intact. A database trigger blocks newly assigned reserved names while allowing unrelated edits to any pre-existing profile. The migration has not been applied to Supabase; inspect existing project state and run `supabase/verify_setup.sql` before applying it.

## API documentation

No HTTP API backend exists in the current design. Supabase PostgREST and the `search_articles` RPC provide the data API. No endpoint contract was added in this phase.

## Verification and measurements

- `npm test`: 10 passed, 0 failed.
- `npm run check`: passed.
- Playwright viewport checks: not run; Python Playwright is unavailable.
- Live Supabase, two-account authorization, SQL migration, production build, Lighthouse, and deployment checks: not run.
- No performance scores or latency measurements are available.

## Remaining Phase 1 work

Run `tests/smoke.py` with Playwright and Chromium available, inspect the actual deployed site at the requested widths, connect to the intended Supabase project, and verify auth, RLS, storage, draft/publish, username uniqueness, and the reported article text issue with real data. Continue to Phase 2 after those baseline issues are verified.

## Deployment and Git

The feature branch exists locally. No migration was applied and no deployment was made. A commit, push, and pull request have not been created yet.

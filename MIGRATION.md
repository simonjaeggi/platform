# Migration to one shared stack

Goal: every app on the same stack and layout, with shared code in published packages instead of copies that drift.
Separate repos per app (so a collaborator can get one app without the rest), shared code in `simonjaeggi/platform`.

Legend: `[x]` done · `[ ]` open · `[~]` in progress · `[-]` dropped

## Decisions

- [x] Separate repos per app, not a monorepo (collaborator access is per repo)
- [x] Shared code in `simonjaeggi/platform`, published as `@bottomstearablesesameremover/*` with Changesets
- [x] New apps start from a GitHub template repo `simonjaeggi/app-template`
- [x] No own shadcn registry (overkill), and no `ui` package: shadcn components stay copied in each app (`shadcn add`), as shadcn intends; only the colour mapping is shared (`tokens/shadcn.css`)
- [x] Drizzle everywhere, on `pg`, Better Auth through `drizzleAdapter` (one pool)
- [x] Stack chosen by a scored matrix: see STACK-DECISIONS.md
- [x] API: Hono + `@hono/zod-openapi`, request and response schemas for every route; Hono also serves the built app
- [x] Public contract only under `/api/v1`, internal routes unversioned
- [x] Remove `MULTI_USER_PROJECT` from Tasks during its move
- [x] finance-genui: ignored for now
- [x] Packages published publicly on npm (no tokens needed to install) under the existing npm account's scope `@bottomstearablesesameremover`
- [x] TypeScript: current version (TS 7) wherever the tooling supports it; fall back per package only where it doesn't
- [x] Frontend: Vite SPA + TanStack Router everywhere, Next dropped (89 vs Next 68 in STACK-DECISIONS.md)
- [x] Runtime Node 26 LTS (tie with Bun), package manager pnpm, lint/format Biome, tests Vitest
- [x] SourceCheck: already Vite; moves to Hono for its API and TanStack Router if it grows past one page
- [x] timeline: merge timeline-frontend + timeline-backend into one repo (Vite app + Hono API)

## Target stack

| Concern     | Choice                                                                                                                   |
| ----------- | ------------------------------------------------------------------------------------------------------------------------ |
| Language    | TypeScript, current version (TS 7) where possible, strict + `noUncheckedIndexedAccess`                                   |
| Runtime     | Node 26 LTS                                                                                                              |
| App         | Vite + React 19 SPA, TanStack Router                                                                                     |
| API         | Hono + `@hono/zod-openapi`, zod 4, Scalar docs, error shape `{ error, issues }`; serves the built app in production      |
| Env         | zod-validated at startup                                                                                                 |
| DB          | Postgres (Neon), Drizzle on `pg`, drizzle-kit migrations as a deploy step, Neon branch per Vercel preview                |
| Auth        | Better Auth + ZITADEL (`genericOAuth`), emailed codes in development, bearer introspection for v1                        |
| UI          | Tailwind 4 + shadcn (new-york, Radix, lucide), charts via shadcn charts (recharts 3), effects stay in the app using them |
| Tokens      | from Design, committed copy in `@bottomstearablesesameremover/tokens`, refreshed by script                               |
| Client data | TanStack Query; Hono `hc` inside an app, `openapi-fetch` + `openapi-typescript` between apps                             |
| PWA         | `vite-plugin-pwa`                                                                                                        |
| Forms       | react-hook-form + `zodResolver`, same schemas as the API                                                                 |
| Tests       | vitest, PGlite for DB tests                                                                                              |
| Tooling     | pnpm, Biome                                                                                                              |
| CI          | reusable GitHub workflow from `platform`: typecheck, lint, test, build, oasdiff on v1                                    |

## App layout

```
src/client/routes/              TanStack Router routes (file-based)
src/client/features/<feature>/  components, query hooks
src/server/index.ts             Hono app: internal router + /v1 router, spec, docs, static app
src/server/features/<feature>/  schemas.ts · routes.ts · service.ts · logic.ts
src/server/db/                  Drizzle schema, migrations
openapi/v1.json                 committed v1 spec (checked by oasdiff)
```

## Phase 0 — make everything safe

- [x] Tasks: ignore `.claude/worktrees/` and `concept/ROADMAP.md`, commit `.claude/launch.json`, push (`d6b0fb9`)
- [x] SourceCheck: typecheck + build, commit code changes and `scripts/check_run.py`, ignore `docs/`, push (`05fdd6e`)
- [x] timeline-frontend: `git init`, first commit (`b4f1bed`), no remote yet
- [x] Stale branches deleted, locally and on GitHub (2026-12-20); all were fully in `main`. Left: Tasks' local
      `claude/friendly-spence-319c14` (has a worktree)

## Phase 1 — platform repo and template

- [x] Decide public npm vs GitHub Packages → public npm
- [x] You: set up trusted publishing on npm for the platform repo (db 0.1.1 was released that way)
- [x] Local repo `~/temp/platform`: pnpm 12 workspace with catalog, Turborepo, Changesets (public access), Node 26 (`.nvmrc`, `engines`), `minimumReleaseAge` 1 day
- [x] `@bottomstearablesesameremover/config`: `tsconfig.base/node/library/vite.json`, `biome.shared.json`; fixtures in `test/` type-check under TS 7
- [x] TS 7.0.2 everywhere so far, no fallback needed
- [x] Reusable workflow `.github/workflows/app.yml` (Biome, typecheck, test, build; spec up to date; oasdiff on PRs)
- [x] Platform's own `ci.yml` and `release.yml` (Changesets → npm with provenance)
- [x] Renovate preset `default.json` (`@bottomstearablesesameremover/*` grouped, others weekly, 3-day minimum age)
- [x] Commit this file, STACK-DECISIONS.md and `scripts/score.mjs` (local commit)
- [x] Licenses: MIT for platform and its packages, MIT-0 for app-template (copies need no notice); copyright
      holder `bottomstearablesesameremover`. config 0.1.1 ships the LICENSE file (changeset)
- [x] Create the public GitHub repo `simonjaeggi/platform` and push
- [x] Prepare `@bottomstearablesesameremover/config@0.1.0` (changeset, changelog; Changesets' own formatter off because it calls Biome by the wrong name, Biome runs after `changeset version` instead)
- [x] You: publish 0.1.0 once by hand (npm only allows trusted publishing for packages that already exist)
- [x] You: on npmjs.com, package settings → Trusted publisher: GitHub Actions, `simonjaeggi/platform`, workflow `release.yml`
- [x] Push the 0.1.0 commit; later releases come from CI with provenance (Release green)
- [x] Install the Renovate GitHub app (platform, app-template; each app is added when it is migrated)
- [x] Build `~/temp/app-template` (local commit ec398c4): notes example on every layer, tests, CI call, `CLAUDE.md`;
      checked: typecheck, Biome, 8 tests, dev in the browser, production server against Postgres, Vercel function handler
- [x] Push it as the GitHub template repo `simonjaeggi/app-template` (CI green)

## Phase 2 — shared packages

- [x] `auth`: merge Collaborate's and Tasks' `auth.ts` / `signin.ts` / `oidc.ts` into `createAuth()`; Collaborate's `api-auth.ts` (bearer introspection)
  - [x] Package with 14 tests (emailed-code sign-in end to end on PGlite, redirect to the provider with PKCE and role
        scope, bearer introspection with cache, schema checked against Better Auth's); dev sign-in is email codes only
        (Tasks' dev password goes), required role and provider sign-out included, Better Auth telemetry off
  - [x] 0.1.0 published (by hand, then approved), trusted publisher set
  - [x] 0.1.1 released by CI (middleware takes the app's env type; the template needs it)
  - [x] Template: full sign-in (login page, per-user notes with RLS, v1 takes bearer tokens); on `^0.1.1`
- [x] `tokens/shadcn.css`: palette → shadcn variables (`--background`, `--primary`, …, from Collaborate's `globals.css`); template gets `components.json` so `shadcn add` works there
  - [x] `shadcn.css` (ink as primary, chart-1…5), plus font stacks and radius scale in `tailwind.css`, `dark:` on
        `data-mode`; 11 tests. Template: `components.json`, `@/` alias, Button/Input/Textarea via the CLI (light/dark checked)
  - [x] tokens 0.2.0 released by CI (Version Packages PR #6, provenance, tag and GitHub release); template on `^0.2.0`
- [x] `tokens`: committed palette CSS + `tokens:pull` from Design's v1 API
  - [x] Package with 9 tests: `palettes.css` (rules identical to Design's), `tailwind.css`, data, `themeScript()` (the
        one Tasks and Collaborate each had); the template uses it (tested from a packed tarball, light/dark/switching)
  - [x] 0.1.0 published (by hand, then approved), trusted publisher set; template on `^0.1.0`
  - Pulls from Design's `/api/v1/palettes`
- [x] `api-kit`: `createApp()`, common schemas from Collaborate's `schemas.ts`, `{ error, issues }` + zod default hook, v1 router + Scalar docs, CORS, rate limit, request id, env schema helper (from timeline's `env-validation.ts`)
  - [x] Package with 19 tests; the template uses it (tested from a packed tarball, against Postgres)
  - [x] 0.1.0 published (by hand, then approved: npm stages a first publish until you confirm it); template on
        `^0.1.0` (`e54ddfd`, CI green)
- [x] `db`: Drizzle client on `pg` with `attachDatabasePool`, `withUser()` RLS helper (from Tasks), soft-delete helpers
  - [x] Package with 11 tests (RLS policies generated by drizzle-kit and enforced in PGlite, a real pg pool over a
        socket); the template uses it (tested from a packed tarball, against Postgres)
  - [x] 0.1.0 published (by hand, then approved), trusted publisher set; template on `^0.1.0`
- [x] First release of all packages (each new package: publish by hand once, approve the staged version on npm,
      set the trusted publisher; later versions come from CI)

## Phase 3 — move the apps (smallest first)

Per app: shared auth + `tokens` (shadcn components stay in the app) → Hono API, routes moved one by one with request and response schemas → pages to TanStack Router → `drizzle-kit pull` baseline, Better Auth on `drizzleAdapter` (diff schema so sessions survive) → migrations as deploy step + Neon preview branches → TanStack Query → delete local copies → CI from platform → run the `unslop` skill on its screens once they're on the new stack.

### design

A clean new version rather than a step-by-step move (decided 2026-12-18): old addresses, data and passkeys aren't kept.
Live since 2026-12-18.

- [x] zod for every route
- [x] `/api/v1/palettes`, `/api/v1/palettes.css` and `/api/v1/icons/<file>.svg` as a versioned, documented contract
- [x] Tailwind + `tokens` + shadcn components
- [x] Next → Vite + TanStack Router (page titles in the browser; the old site had no OG tags either)
- [x] Drizzle, shared auth: sign-in through ZITADEL with the role `editor`; a fresh database with the eight palettes
- [x] Template layout, CI workflow
- [x] `unslop` on the new screens (light and dark)
- [x] ZITADEL: project with the role `editor`, web app, settings in Vercel
- [x] Sign-in on the live site works (confirmed 2026-12-18)
- [x] New Neon database (`neon-design-v3`)
- [x] Delete the old databases `neon-design` and `neon-design-v2` (2026-12-20)
- [x] First Vercel deploy of the template's `.vercel/output` setup: worked unchanged, nothing to fix in app-template
- [x] Tasks, Collaborate, SourceCheck, jaeggisimon-ch and `tokens`' `scripts/pull.ts` use the v1 addresses

### timeline

- [x] v1 (here and in app-template): the token check runs behind CORS, so browsers of other apps can ask and read a 401
      (both pushed)
- [x] Merge timeline-frontend and timeline-backend into one repo (history of both): `~/temp/timeline`, branch `rebuild`
- [x] Hono app serves API and pages; React Router pages → TanStack Router; routes with request and response schemas
- [x] Drop CORS / cross-site cookie / proxy setup
- [x] Google sign-in → shared auth (ZITADEL in production); groups with owners, editors, viewers and one-time codes
- [x] Template layout, CI file, 54 tests, docs
- [x] Run `unslop` on the migrated screens (light and dark), before the app's migration counts as done
- [x] GitHub repo, CI green (pull request #1, `rebuild` → `main`)
- [x] Merged to `main` (pull request #1, 2026-12-20); Vercel project `timeline` created, deploys `main`, domain
      `timeline.jaeggisimon.ch` added, `OIDC_ISSUER` set
- [x] You: Neon database through Vercel's integration, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET`, `API_AUDIENCE`,
      `BETTER_AUTH_SECRET`, and the DNS record at Hostpoint; the first deployment failed for lack of a database
- [x] Redeployed 2026-12-20: live on `timeline.jaeggisimon.ch`, migrations run, ZITADEL accepts sign-in and sign-out
- [ ] You: sign in there once
- [x] Previews share the live `DATABASE_URL`: let only `main` deploy (`vercel.json`, as in Collaborate)
- [x] Own icon from Design ("tl", wine), live; on jaeggisimon.ch's app list in navy like the others
- [x] Groups failed to load on Neon (no right to switch to `app_rls`): fixed with `0002_rls_role_set`, pull request #2
- [x] Archive timeline-backend on GitHub (its branch `trusted-sources-client-ip` is obsolete: no proxy any more)

### Tasks

Live app with real data, so addresses, sessions, encryption, calendar links and installed phones carry on. Rebuilt on the
live since 2026-12-20 (v0.17.0, PR #1).

- [x] Vercel has one project for the repo, `tasks`; the old single-user one is gone
- [x] Remove `MULTI_USER_PROJECT` / `ignoreCommand` from the code
- [x] Drizzle with existing RLS (`withUser()` from `db`); the first migration only adds what's missing, so it fits the live
      database and an empty one
- [x] Schemas for every route, typed client
- [x] Next → Vite + TanStack Router; Serwist → `vite-plugin-pwa` (a file at the old address moves installed phones over);
      `proxy.ts` → Hono middleware
- [x] Template layout, CI file, 102 tests
- [x] `unslop` on the migrated screens (light and dark), checked in the browser and offline
- [x] Migration tried on a Neon copy of the live database (every row the same, a second run changes nothing), and the new
      server on it
- [x] Pushed, CI green, merged and live; live tasks unchanged after the migration, ZITADEL accepts the sign-in request
- [x] Tried live by the user: everything works (2026-12-20)
- [ ] Previews are off (`vercel.json`: only `main` deploys) because Preview shares the live `DATABASE_URL`: give Preview
      its own (Neon branch `preview` exists) plus `OIDC_*` and `BETTER_AUTH_SECRET`, then allow them again
- [x] Delete the Neon branch `backup-before-rebuild` (2026-12-20)

### Collaborate

Live since 2026-12-20 (pull request #1). Rollback: the deployment of `bbce953`; data as of before: Neon branch
`backup-before-rebuild`.

- [x] Raw SQL → Drizzle, Hono with schemas (38 routes), v1 spec generated; 109 tests, among them the old app's migrations
      as the live schema
- [x] Vercel's Preview shares the live `DATABASE_URL`, so `vercel.json` lets only `main` deploy
- [x] Home-made cache → TanStack Query; Next pages → TanStack Router; `@layer legacy` CSS gone
- [x] Template layout, CI file
- [x] `unslop` on the migrated screens (light and dark)
- [x] Neon: backup branch and a copy; try the migration on the copy
- [x] You: `VITE_DROPBOX_APP_KEY` in Vercel (same value as `NEXT_PUBLIC_DROPBOX_APP_KEY`), or Dropbox folders stop showing
- [x] Push, pull request, CI green, merge to `main` (deploys and migrates the live database)
- [x] Tried live by the user (2026-12-20)

### SourceCheck

Live since 2026-12-20. No database and no accounts, so previews are safe.

- [x] `tokens`, `config`, api-kit schemas; `api/` functions → one Hono app; typed client; template layout, CI file
- [x] Tests: the old scripts on Vitest, new ones for scoring (87)
- [x] `unslop` on the migrated screens (light and dark); lookup and one assessment tried in the browser
- [x] Tried on the built server: tour, text and BibTeX input, all examples, add and edit details, AI assessments, Compare,
      every Advanced view, exports, a test run, Combine, search, themes, phone width
- [x] Pull request #3 merged, live; back: deployment `dpl_9xbjMjxYaSfd9WGHGVjxGVDYNgFr`

## Phase 4 — contracts between apps

- [x] Every app with a v1 commits `openapi/v1.json`: app-template, design, timeline, Collaborate (Tasks and SourceCheck
      have no public API)
- [x] CI fails on an outdated spec and, on pull requests, on breaking changes (oasdiff); Collaborate's is live
- [x] Collaborate's rebuilt v1 compared with the live one: same addresses, fields and error codes
- [x] Tasks calls Collaborate's v1 through `openapi-fetch`, typed by its spec (`pnpm api:collaborate`), 110 tests
- [x] Merged and live (pull request #2); the types match Collaborate's published spec
- [-] The same for Design's v1: apps get its palettes through `tokens`, so none of them calls it

## Phase 5 — clean up

- [x] Root `CLAUDE.md` in the template with the shared rules; per-app `CLAUDE.md` trimmed to what's specific (local
      commits)
- [-] Retire `~/temp/cop-server-nestjs`: kept, as a starting point for a possible later map app (2026-12-20)
- [x] Archive old GitHub repos that were merged (timeline-backend)

## Phase 6 — a skill for future projects

- [x] Written: `~/.claude/skills/new-web-app` (2026-12-20); tried on a small plant app: types, lint, 7 tests, build
- [x] That app tried in the browser: sign-in, add, water, remove, reload, dark, phone width
- [x] `db` 0.1.1 released with the role fix, template on it and pushed
- [ ] With the first real app: the `unslop` step and going live
- [x] Build a skill that describes the whole stack and the best practices gathered in this migration, so a new project
      starts right without rediscovering them:
  - the stack and why (STACK-DECISIONS.md), the app layout, starting from `app-template`, what each package is for
  - the rules: zod schemas on every route from day one, only `/api/v1` versioned, separate repos, shadcn copied per app
  - the recipes: sign-in (ZITADEL in production, emailed codes in development), Drizzle with RLS and migrations as a
    deploy step, Vercel and Neon setup (Preview never on the live database), PWA updates, tests on PGlite, CI
  - the pitfalls met on the way (a role made in a migration needs an explicit grant to switch to it on Postgres 16+, and
    superuser tests hide that; token check behind CORS, publishing a new package by hand first, …)
  - `unslop` on the first screens
  - tried out by creating a small app with it; details that change (versions, commands) link to the repos, not copied
  - icons and themes always come from Design; a theme may be reused, but an icon never repeats one a deployed app already
    has: check the existing apps first, then pick or add a different one in Design

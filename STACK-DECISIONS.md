# Stack decisions

How the shared stack was chosen. The metrics and their weights were fixed first, from the goals below. Every option
was then rated on each metric on its own, and the totals decide. Where two options end up close, the call is written down
under "Close calls" rather than hidden in the numbers.

The ratings are judgements (as of December 2026), not measurements. The point is that they're written down, made one
metric at a time, and can be argued with: change a rating in `scripts/score.mjs`, re-run it, and see whether the decision
changes.

## Goals the metrics come from

1. One architecture reused across all apps, that works and scales.
2. API contracts from day one: zod schemas check every request and response and generate the OpenAPI spec; only the
   public contract is versioned, under `/api/v1`.
3. Small, independent services in separate repos (collaborators get access per repo).
4. One developer, working with AI assistants, on apps for small groups (about 3–10 people per space). Currently on Vercel + Neon.

## Metrics

| Key | Metric                     | Weight | What a 5 means                                                                                                               | Derived from   |
| --- | -------------------------- | :----: | ---------------------------------------------------------------------------------------------------------------------------- | -------------- |
| C   | Contract fit               |   20   | zod schemas drive validation, types and the OpenAPI spec with no extra glue; the layer doesn't tempt you around the contract | goal 2         |
| M   | Maturity & stability       |   15   | Proven in production, rare breaking changes, maintainers you can rely on                                                     | goals 1, 4     |
| S   | Simplicity                 |   15   | Few concepts, little config; one person can hold the whole thing in their head                                               | goal 4         |
| P   | Portability                |   10   | Runs anywhere (Vercel, Docker, another host); no lock-in                                                                     | goals 1, 3     |
| E   | Ecosystem & AI familiarity |   10   | Many libraries, good docs, AI assistants write it correctly                                                                  | goal 4         |
| F   | Performance & scale        |   10   | Fast at runtime, good cold starts, grows without a rewrite                                                                   | goal 1         |
| D   | Developer experience       |   10   | Fast dev loop, good errors, tooling (watch, devtools, previews)                                                              | goal 4         |
| X   | Fit with existing code     |   5    | Already used in your apps; moving costs little                                                                               | migration cost |
| $   | Cost                       |   5    | Free or nearly so for small apps, also with collaborators                                                                    | goal 4         |

Weights add up to 100. "Fit with existing code" is weighted low on purpose: you're migrating anyway, so it should decide
only between near-equal options.

**Scale:** 1 poor · 2 weak · 3 adequate · 4 good · 5 excellent. A metric that doesn't tell the options of a layer apart (for
example contract fit for test runners) gets 3 for every option, so it has no effect.

**Score** = Σ(weight × rating) / 5, from 20 (all 1s) to 100 (all 5s).

## Results

| Layer                               | Winner                         | Score | Runner-up            | Score | Margin |
| ----------------------------------- | ------------------------------ | :---: | -------------------- | :---: | :----: |
| Runtime                             | **Node 26 LTS**                |  81   | Bun                  |  80   |   1    |
| API framework                       | **Hono**                       |  92   | Fastify              |  78   |   14   |
| API contract style                  | **REST + zod-openapi**         |  88   | oRPC                 |  82   |   6    |
| Frontend framework                  | **Vite SPA + TanStack Router** |  89   | React Router 7       |  80   |   9    |
| Database access                     | **Drizzle**                    |  89   | Prisma 7             |  83   |   6    |
| Validation                          | **zod 4**                      |  98   | Valibot              |  76   |   22   |
| Auth library                        | **Better Auth**                |  88   | Clerk                |  75   |   13   |
| Identity provider (SSO)             | **ZITADEL**                    |  83   | Keycloak             |  81   |   2    |
| UI components                       | **shadcn/ui (Radix)**          |  95   | Mantine              |  84   |   11   |
| Styling                             | **Tailwind 4**                 |  97   | CSS Modules          |  87   |   10   |
| Client data                         | **TanStack Query**             |  97   | SWR                  |  84   |   13   |
| Tests                               | **Vitest**                     |  89   | Jest                 |  73   |   16   |
| Lint & format                       | **Biome**                      |  83   | oxlint + oxfmt       |  74   |   9    |
| Package manager                     | **pnpm**                       |  84   | npm                  |  82   |   2    |
| Build orchestration (platform repo) | **Turborepo**                  |  85   | pnpm workspaces only |  78   |   7    |
| App hosting                         | **Vercel**                     |  86   | Cloudflare Workers   |  72   |   14   |
| Database hosting                    | **Neon**                       |  87   | Supabase             |  78   |   9    |

## Close calls

A margin under 5 points is within the noise of the ratings. These were decided by judgement, stated here:

- **Runtime: Node over Bun (81 vs 80).** A tie. Bun is faster and simpler as a tool, Node is the safer production runtime:
  Vercel's default, no compatibility gaps, LTS releases. Without "fit with existing code" Bun would win, which says the gap is
  migration risk, not quality. Decision: Node in production. Node 26 runs TypeScript directly (type stripping), which covers
  most of what made Bun attractive for scripts. Revisit at the next LTS.
- **Identity provider: ZITADEL over Keycloak (83 vs 81).** Keycloak is more mature and better known, but needs a server you
  run and maintain; ZITADEL is already set up for Collaborate and Tasks. Without the fit metric Keycloak would win. Decision:
  keep ZITADEL. Your apps speak plain OIDC, so switching later only changes settings.
- **Package manager: pnpm over npm (84 vs 82).** npm is what every app uses today; pnpm is faster, has catalogs and
  workspaces for the platform repo, and blocks dependency install scripts by default (a real supply-chain protection).
  Decision: pnpm.

Clear winners, for the record: zod (22 points ahead), Vitest (16), Hono (14), Vercel (14), Better Auth, TanStack Query (13 each).

## What changes compared with today

| Layer           | Today                                                                                      | Decision                                            |
| --------------- | ------------------------------------------------------------------------------------------ | --------------------------------------------------- |
| Frontend        | Next 16 (Collaborate, Tasks, design, finance-genui), Vite (SourceCheck, timeline-frontend) | **Vite SPA + TanStack Router** everywhere           |
| API             | Next route handlers, Hono (timeline)                                                       | **Hono + `@hono/zod-openapi`**, serving the app too |
| Database access | Raw SQL with postgres.js + `pg`                                                            | **Drizzle** on `pg`                                 |
| Client data     | TanStack Query (Tasks, timeline-frontend), own cache (Collaborate)                         | **TanStack Query**                                  |
| Tests           | `node:test`, Vitest, Jest                                                                  | **Vitest**                                          |
| Lint & format   | Mostly none; ESLint, Prettier, oxlint here and there                                       | **Biome**                                           |
| Package manager | npm                                                                                        | **pnpm**                                            |
| Unchanged       | Node, zod 4, Better Auth, ZITADEL, shadcn, Tailwind 4, Vercel, Neon                        |                                                     |

## Not scored (defaults without a real contest)

- **Router:** TanStack Router comes with the frontend decision (typed routes and search params, loaders that work with TanStack Query).
- **Forms:** react-hook-form + `zodResolver`, using the same schemas as the API.
- **Icons:** lucide (what shadcn uses). **Charts:** shadcn charts (recharts 3).
- **PWA (Tasks):** `vite-plugin-pwa`.
- **Typed clients:** Hono `hc` inside an app; `openapi-typescript` + `openapi-fetch` for another app's v1.
- **TypeScript:** the current version (TS 7) wherever the tools support it.
- **Releases of the packages:** Changesets.

## Ratings per layer

Columns: C contract · M maturity · S simplicity · P portability · E ecosystem/AI · F performance · D developer experience · X fit · $ cost.

### Runtime

| Option      |  C  |  M  |  S  |  P  |  E  |  F  |  D  |  X  |  $  | **Score** |
| ----------- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-------: |
| Node 26 LTS |  3  |  5  |  4  |  5  |  5  |  3  |  3  |  5  |  5  |  **81**   |
| Bun         |  3  |  3  |  5  |  4  |  4  |  5  |  5  |  3  |  5  |  **80**   |
| Deno 2      |  3  |  4  |  4  |  3  |  3  |  4  |  4  |  2  |  5  |  **71**   |

### API framework

| Option              |  C  |  M  |  S  |  P  |  E  |  F  |  D  |  X  |  $  | **Score** |
| ------------------- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-------: |
| Hono                |  5  |  4  |  5  |  5  |  4  |  5  |  4  |  4  |  5  |  **92**   |
| Fastify             |  4  |  5  |  3  |  4  |  4  |  5  |  3  |  1  |  5  |  **78**   |
| Express 5           |  2  |  5  |  4  |  4  |  5  |  2  |  3  |  2  |  5  |  **70**   |
| Elysia              |  4  |  3  |  4  |  2  |  2  |  5  |  4  |  1  |  5  |  **69**   |
| NestJS              |  3  |  5  |  2  |  3  |  4  |  2  |  3  |  2  |  5  |  **64**   |
| Next route handlers |  2  |  4  |  3  |  2  |  4  |  3  |  3  |  4  |  5  |  **62**   |

### API contract style

| Option             |  C  |  M  |  S  |  P  |  E  |  F  |  D  |  X  |  $  | **Score** |
| ------------------ | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-------: |
| REST + zod-openapi |  5  |  4  |  4  |  5  |  4  |  4  |  4  |  5  |  5  |  **88**   |
| oRPC               |  5  |  3  |  4  |  5  |  3  |  4  |  5  |  2  |  5  |  **82**   |
| tRPC               |  2  |  5  |  5  |  3  |  5  |  4  |  5  |  1  |  5  |  **78**   |
| ts-rest            |  4  |  3  |  4  |  5  |  3  |  4  |  4  |  2  |  5  |  **76**   |
| GraphQL            |  2  |  5  |  2  |  4  |  5  |  3  |  3  |  1  |  5  |  **65**   |

### Frontend framework

| Option                     |  C  |  M  |  S  |  P  |  E  |  F  |  D  |  X  |  $  | **Score** |
| -------------------------- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-------: |
| Vite SPA + TanStack Router |  5  |  4  |  4  |  5  |  4  |  4  |  5  |  4  |  5  |  **89**   |
| React Router 7             |  4  |  4  |  4  |  4  |  4  |  4  |  4  |  3  |  5  |  **80**   |
| SvelteKit                  |  3  |  5  |  4  |  4  |  3  |  5  |  5  |  1  |  5  |  **79**   |
| Astro                      |  3  |  5  |  4  |  5  |  4  |  3  |  4  |  2  |  5  |  **78**   |
| TanStack Start             |  4  |  3  |  3  |  4  |  3  |  5  |  4  |  3  |  5  |  **74**   |
| Next 16                    |  3  |  4  |  2  |  3  |  5  |  4  |  3  |  4  |  4  |  **68**   |

### Database access

| Option                |  C  |  M  |  S  |  P  |  E  |  F  |  D  |  X  |  $  | **Score** |
| --------------------- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-------: |
| Drizzle               |  5  |  4  |  4  |  5  |  4  |  5  |  4  |  4  |  5  |  **89**   |
| Prisma 7              |  4  |  5  |  4  |  4  |  5  |  3  |  5  |  1  |  5  |  **83**   |
| Kysely                |  4  |  4  |  4  |  5  |  3  |  5  |  3  |  2  |  5  |  **79**   |
| Raw SQL (postgres.js) |  2  |  5  |  3  |  5  |  4  |  5  |  2  |  4  |  5  |  **73**   |

### Validation

| Option  |  C  |  M  |  S  |  P  |  E  |  F  |  D  |  X  |  $  | **Score** |
| ------- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-------: |
| zod 4   |  5  |  5  |  5  |  5  |  5  |  4  |  5  |  5  |  5  |  **98**   |
| Valibot |  3  |  4  |  4  |  5  |  3  |  5  |  4  |  1  |  5  |  **76**   |
| TypeBox |  4  |  4  |  3  |  5  |  3  |  5  |  3  |  1  |  5  |  **75**   |
| ArkType |  3  |  3  |  3  |  5  |  2  |  5  |  4  |  1  |  5  |  **68**   |

### Auth library

| Option                       |  C  |  M  |  S  |  P  |  E  |  F  |  D  |  X  |  $  | **Score** |
| ---------------------------- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-------: |
| Better Auth                  |  5  |  4  |  4  |  5  |  4  |  4  |  4  |  5  |  5  |  **88**   |
| Clerk                        |  3  |  5  |  5  |  2  |  4  |  4  |  5  |  1  |  2  |  **75**   |
| openid-client + own sessions |  4  |  4  |  2  |  5  |  3  |  4  |  2  |  2  |  5  |  **69**   |
| Auth.js                      |  3  |  3  |  3  |  4  |  4  |  4  |  3  |  1  |  5  |  **66**   |

### Identity provider (SSO)

| Option                  |  C  |  M  |  S  |  P  |  E  |  F  |  D  |  X  |  $  | **Score** |
| ----------------------- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-------: |
| ZITADEL                 |  5  |  4  |  4  |  4  |  3  |  4  |  4  |  5  |  4  |  **83**   |
| Keycloak                |  5  |  5  |  2  |  5  |  5  |  4  |  3  |  2  |  4  |  **81**   |
| None (Better Auth only) |  3  |  3  |  4  |  5  |  4  |  4  |  4  |  3  |  5  |  **75**   |
| Authentik               |  4  |  4  |  3  |  5  |  3  |  4  |  3  |  1  |  4  |  **72**   |

### UI components

| Option                |  C  |  M  |  S  |  P  |  E  |  F  |  D  |  X  |  $  | **Score** |
| --------------------- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-------: |
| shadcn/ui (Radix)     |  5  |  5  |  4  |  5  |  5  |  5  |  4  |  5  |  5  |  **95**   |
| Mantine               |  4  |  5  |  5  |  3  |  4  |  4  |  5  |  1  |  5  |  **84**   |
| HeroUI                |  4  |  3  |  4  |  3  |  3  |  4  |  4  |  1  |  5  |  **71**   |
| React Aria Components |  4  |  5  |  2  |  4  |  3  |  4  |  3  |  1  |  5  |  **71**   |
| Chakra UI             |  4  |  3  |  4  |  3  |  4  |  3  |  4  |  1  |  5  |  **71**   |
| MUI                   |  3  |  5  |  3  |  2  |  5  |  3  |  4  |  1  |  4  |  **69**   |

### Styling

| Option          |  C  |  M  |  S  |  P  |  E  |  F  |  D  |  X  |  $  | **Score** |
| --------------- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-------: |
| Tailwind 4      |  5  |  5  |  4  |  5  |  5  |  5  |  5  |  5  |  5  |  **97**   |
| CSS Modules     |  4  |  5  |  5  |  5  |  4  |  5  |  3  |  2  |  5  |  **87**   |
| Panda CSS       |  5  |  3  |  3  |  4  |  2  |  5  |  4  |  1  |  5  |  **74**   |
| vanilla-extract |  4  |  4  |  3  |  4  |  3  |  5  |  3  |  1  |  5  |  **73**   |

### Client data

| Option         |  C  |  M  |  S  |  P  |  E  |  F  |  D  |  X  |  $  | **Score** |
| -------------- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-------: |
| TanStack Query |  5  |  5  |  4  |  5  |  5  |  5  |  5  |  5  |  5  |  **97**   |
| SWR            |  4  |  5  |  5  |  5  |  4  |  4  |  3  |  1  |  5  |  **84**   |
| RTK Query      |  3  |  5  |  2  |  4  |  4  |  4  |  3  |  1  |  5  |  **69**   |
| Own cache      |  2  |  2  |  3  |  5  |  1  |  3  |  2  |  3  |  5  |  **53**   |

### Tests

| Option    |  C  |  M  |  S  |  P  |  E  |  F  |  D  |  X  |  $  | **Score** |
| --------- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-------: |
| Vitest    |  3  |  5  |  5  |  5  |  5  |  4  |  5  |  4  |  5  |  **89**   |
| Jest      |  3  |  5  |  3  |  5  |  5  |  2  |  3  |  2  |  5  |  **73**   |
| node:test |  3  |  4  |  4  |  4  |  3  |  4  |  3  |  4  |  5  |  **73**   |
| bun test  |  3  |  3  |  5  |  2  |  3  |  5  |  4  |  1  |  5  |  **70**   |

### Lint & format

| Option            |  C  |  M  |  S  |  P  |  E  |  F  |  D  |  X  |  $  | **Score** |
| ----------------- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-------: |
| Biome             |  3  |  4  |  5  |  5  |  4  |  5  |  5  |  1  |  5  |  **83**   |
| oxlint + oxfmt    |  3  |  3  |  4  |  5  |  3  |  5  |  4  |  2  |  5  |  **74**   |
| ESLint + Prettier |  3  |  5  |  2  |  5  |  5  |  2  |  4  |  3  |  5  |  **73**   |

### Package manager

| Option      |  C  |  M  |  S  |  P  |  E  |  F  |  D  |  X  |  $  | **Score** |
| ----------- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-------: |
| pnpm        |  3  |  5  |  4  |  5  |  5  |  4  |  5  |  2  |  5  |  **84**   |
| npm         |  3  |  5  |  5  |  5  |  5  |  2  |  3  |  5  |  5  |  **82**   |
| bun install |  3  |  4  |  4  |  4  |  4  |  5  |  4  |  1  |  5  |  **76**   |
| Yarn 4      |  3  |  4  |  3  |  4  |  3  |  4  |  4  |  1  |  5  |  **69**   |

### Build orchestration (platform repo)

| Option               |  C  |  M  |  S  |  P  |  E  |  F  |  D  |  X  |  $  | **Score** |
| -------------------- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-------: |
| Turborepo            |  3  |  5  |  4  |  4  |  5  |  5  |  5  |  3  |  5  |  **85**   |
| pnpm workspaces only |  3  |  5  |  5  |  5  |  4  |  2  |  3  |  3  |  5  |  **78**   |
| Nx                   |  3  |  5  |  2  |  4  |  4  |  5  |  4  |  3  |  5  |  **75**   |

### App hosting

| Option             |  C  |  M  |  S  |  P  |  E  |  F  |  D  |  X  |  $  | **Score** |
| ------------------ | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-------: |
| Vercel             |  3  |  5  |  5  |  3  |  5  |  5  |  5  |  5  |  3  |  **86**   |
| Cloudflare Workers |  3  |  5  |  3  |  2  |  4  |  5  |  4  |  1  |  5  |  **72**   |
| Fly.io / Railway   |  3  |  4  |  3  |  4  |  3  |  4  |  3  |  1  |  4  |  **66**   |
| Self-hosted Docker |  3  |  4  |  2  |  5  |  4  |  2  |  2  |  2  |  5  |  **63**   |

### Database hosting

| Option               |  C  |  M  |  S  |  P  |  E  |  F  |  D  |  X  |  $  | **Score** |
| -------------------- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-------: |
| Neon                 |  3  |  4  |  5  |  5  |  5  |  4  |  5  |  5  |  5  |  **87**   |
| Supabase             |  3  |  5  |  4  |  4  |  5  |  4  |  4  |  1  |  4  |  **78**   |
| PlanetScale Postgres |  3  |  3  |  4  |  5  |  3  |  5  |  4  |  1  |  3  |  **71**   |
| Self-hosted Postgres |  3  |  4  |  2  |  5  |  4  |  3  |  2  |  2  |  5  |  **65**   |

## Why some ratings are what they are

- **Next 16, simplicity 2:** server/client boundaries, caching rules and server actions are a lot of concepts, and your apps
  barely use them (Collaborate's and Tasks' pages are all client-rendered; only design's two public pages render on the server).
  **Contract fit 3:** server actions are a second API that bypasses the zod/OpenAPI contract.
- **NestJS, simplicity 2, performance 2:** decorators, modules and dependency injection are a lot of structure for small
  apps, and cold starts on serverless are slow. It's a good fit for large teams (which is why `cop` uses it), not here.
- **tRPC, contract fit 2:** no OpenAPI output, so it can't serve the public v1 contract. oRPC can (82, second); it's younger, which is the gap.
- **Elysia, portability 2:** built for Bun first.
- **Drizzle, maturity 4:** stable in practice, but its 1.0 took a long time. **Prisma, fit 1:** nothing of yours uses it.
- **Raw SQL, contract fit 2:** result types are claims you write by hand, nothing checks them.
- **Clerk, portability 2, cost 2:** your users live in their service, and pricing grows with users and collaborators.
- **Vercel, portability 3, cost 3:** Hono + Vite run anywhere, which keeps the lock-in mild; collaborators with dashboard access need paid seats.
- **Self-hosted (Docker, Postgres), simplicity 2:** you become the operator (updates, backups, uptime).

## Re-running

`node scripts/score.mjs` prints the summary, the sensitivity check (does a winner change without "fit with existing code"?)
and these tables. Change a rating or a weight there, not in this file, and paste the output back in.

# platform

Shared packages for all jaeggisimon apps, published publicly on npm as `@jaeggisimon/*`.

| Package                | What it is                                                          |
| ---------------------- | ------------------------------------------------------------------- |
| `@jaeggisimon/config`  | TypeScript and Biome settings                                       |
| `@jaeggisimon/ui`      | shadcn components, app shell, token mapping _(planned)_             |
| `@jaeggisimon/tokens`  | Design's palettes as CSS _(planned)_                                |
| `@jaeggisimon/auth`    | Better Auth + ZITADEL _(planned)_                                   |
| `@jaeggisimon/api-kit` | Hono + zod-openapi app, errors, common schemas, v1 docs _(planned)_ |
| `@jaeggisimon/db`      | Drizzle client, row-level security helper _(planned)_               |

Also here: the reusable app CI (`.github/workflows/app.yml`), the shared Renovate preset (`default.json`), how the
stack was chosen (`STACK-DECISIONS.md`) and the migration checklist (`MIGRATION.md`).

## Using the config in an app

```jsonc
// tsconfig.json (server code: tsconfig.node.json; a published package: tsconfig.library.json)
{ "extends": "@jaeggisimon/config/tsconfig.vite.json", "include": ["src"] }
```

```jsonc
// biome.json
{ "extends": ["@jaeggisimon/config/biome"] }
```

## Working here

Node 26 and pnpm (`packageManager` in package.json).

```bash
pnpm install
pnpm check        # lint, typecheck, test, build
pnpm changeset    # describe a change to a package before merging it
```

To try a package in an app before publishing: `pnpm link ../platform/packages/<name>` in the app.

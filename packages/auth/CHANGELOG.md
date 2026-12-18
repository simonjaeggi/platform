# @bottomstearablesesameremover/auth

## 0.1.1

### Patch Changes

- 04f3408: `session()`, `requireUser()` and `bearer()` accept the app's own Hono env type, so they can be called from inside an app's middleware (`requireUser<AppEnv>()`).

## 0.1.0

### Minor Changes

- First release: `createAuth` (Better Auth on Drizzle, single sign-on through an OpenID Connect provider such as ZITADEL, optional required role, sign-out at the provider, emailed codes in development only, telemetry off), `authSchema` with Better Auth's tables, Hono middleware (`authRoutes`, `session`, `requireUser`, `bearer` for the public API).

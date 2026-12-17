# @bottomstearablesesameremover/auth

Sign-in for every app: Better Auth on the app's Drizzle database, single sign-on through an OpenID Connect provider
(ZITADEL), emailed codes in local development, and Hono middleware for sessions and for bearer tokens on the public API.

```bash
pnpm add @bottomstearablesesameremover/auth better-auth drizzle-orm hono zod
```

## Set up

```ts
// db/schema.ts: Better Auth's tables join the app's schema, so drizzle-kit writes their migrations
export * from "@bottomstearablesesameremover/auth/schema";

// server
import { authRoutes, bearer, createAuth, requireUser, session } from "@bottomstearablesesameremover/auth";

const auth = createAuth({ db }); // reads OIDC_*, BETTER_AUTH_URL, BETTER_AUTH_SECRET, VERCEL_* from process.env

app
  .route("/api/auth", authRoutes(auth)) // Better Auth's endpoints
  .use("/api/*", session(auth)) // c.var.user: the signed-in user or null
  .use("/api/notes/*", requireUser()) // 401 { error } when signed out
  .use("/api/v1/*", bearer({ db })); // c.var.caller: { subject, userId } from an access token
```

In the browser, Better Auth's client: `signIn.social({ provider: "zitadel", callbackURL: "/" })` for single sign-on,
`emailOtp.sendVerificationOtp` + `signIn.emailOtp` for codes, `signOut()` (follow the `url` it answers with: that ends
the provider's session too).

## Settings

| Variable                                              |                                                                                 |
| ----------------------------------------------------- | ------------------------------------------------------------------------------- |
| `OIDC_ISSUER`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET` | The provider. All three, or no single sign-on                                   |
| `OIDC_NAME`                                           | Its name on the login page (default "ZITADEL")                                  |
| `OIDC_ROLE`                                           | Only people with this role get in (or `createAuth({ requiredRole })`)           |
| `OIDC_ROLES_CLAIM`, `OIDC_SCOPES`                     | Where roles are listed (ZITADEL's claim by default), extra scopes               |
| `BETTER_AUTH_SECRET`                                  | Signs cookies and encrypts the provider's tokens. Required in production        |
| `BETTER_AUTH_URL`                                     | This deployment's address, if not on Vercel or localhost                        |
| `API_AUDIENCE`                                        | For `bearer()`: the audience tokens must be meant for (ZITADEL: the project id) |

In ZITADEL: a web app with auth method "Code" (client secret over Basic), redirect URI
`<site>/api/auth/callback/zitadel`, post-logout URI `<site>/`.

Without a provider, development signs in with a 6-digit code printed in the server's console (or sent with
`createAuth({ sendCode })`). Production never offers codes: there, single sign-on is the only way in.

Sessions last 90 days, renewed daily, and are kept in a signed cookie for 5 minutes. Accounts are linked by email only
when the provider has verified it. The provider's tokens are stored encrypted. Better Auth's telemetry is off.

## Exports

| Export                                                                                                             | What                                            |
| ------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------- |
| `createAuth`, `currentUser`, `Auth`, `User`                                                                        | Better Auth set up for the app                  |
| `authRoutes`, `session`, `requireUser`, `bearer`, `AuthVariables`, `Caller`                                        | Hono                                            |
| `authSchema` (also `./schema`)                                                                                     | Better Auth's tables, with its own column names |
| `oidcSettings`, `signInMethods`, `signInBaseURL`, `hasRole`, `profileToUser`, `introspectedSubject`, `discover`, … | The parts underneath                            |

import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError } from "better-auth/api";
import { emailOTP, type GenericOAuthUserInfo, genericOAuth } from "better-auth/plugins";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { discover } from "./discovery.ts";
import { authSchema } from "./schema.ts";
import {
  type Env,
  hasRole,
  type OidcSettings,
  oidcSettings,
  PROVIDER_ID,
  profileToUser,
  signInBaseURL,
  signInMethods,
  trustedOrigins,
} from "./settings.ts";

export interface CreateAuthOptions {
  // biome-ignore lint/suspicious/noExplicitAny: any app schema; it must include authSchema's tables
  db: PgDatabase<PgQueryResultHKT, any>;
  /** Where settings come from (OIDC_*, BETTER_AUTH_URL, BETTER_AUTH_SECRET, VERCEL_*). Default: process.env. */
  env?: Env;
  /** Only people with this role get in (OIDC_ROLE overrides it). */
  requiredRole?: string;
  /** The app's sign-in page, where emailed-code links point. Default "/login". */
  loginPath?: string;
  /** Development without a provider: how a code reaches the person. Default: printed in the server's console. */
  sendCode?: (email: string, code: string, link: string) => Promise<void> | void;
}

const DAY = 60 * 60 * 24;

const provider = (o: OidcSettings) =>
  genericOAuth({
    config: [
      {
        providerId: PROVIDER_ID,
        name: o.name,
        // authorization, token, userinfo, keys and logout addresses all come from here
        discoveryUrl: `${o.issuer}/.well-known/openid-configuration`,
        // only ID tokens whose signature checks out against the provider's published keys
        requireIdTokenVerification: true,
        clientId: o.clientId,
        clientSecret: o.clientSecret,
        authentication: "basic", // client secret over Basic (ZITADEL: auth method "Code")
        pkce: true,
        scopes: o.scopes,
        // linking to an existing account by email needs an address the provider has verified
        requireEmailVerification: true,
        // with a required role, the userinfo answer must grant it; without, there's no user and sign-in ends with an error
        ...(o.role ? { getUserInfo: roleCheckedUserInfo(o, o.role) } : {}),
        mapProfileToUser: (p) => profileToUser(p),
        // name, email and picture from the provider on every sign-in, not only the first
        overrideUserInfo: true,
        // signing out also ends the provider's session (sign-out answers with its logout URL), then comes back here
        postLogoutRedirectURI: "/",
      },
    ],
  });

const roleCheckedUserInfo =
  (o: OidcSettings, role: { name: string; claim: string }) =>
  async (tokens: { accessToken?: string | undefined }): Promise<GenericOAuthUserInfo | null> => {
    const d = await discover(o.issuer);
    if (!tokens.accessToken || !d) return null;
    const r = await fetch(d.userinfo_endpoint, {
      headers: { authorization: `Bearer ${tokens.accessToken}` },
      signal: AbortSignal.timeout(10_000),
    });
    if (!r.ok) return null;
    const info = (await r.json()) as GenericOAuthUserInfo;
    return hasRole(info, role.name, role.claim) ? info : null;
  };

const emailCodes = (baseURL: string, loginPath: string, env: Env, send: CreateAuthOptions["sendCode"]) =>
  emailOTP({
    otpLength: 6,
    expiresIn: 10 * 60,
    allowedAttempts: 5,
    storeOTP: "hashed",
    async sendVerificationOTP({ email, otp, type }) {
      if (type !== "sign-in") return;
      if (env.NODE_ENV === "production") throw new APIError("FORBIDDEN", { message: "Sign in with single sign-on." });
      // in the fragment, so the code never reaches a server log
      const link = `${baseURL}${loginPath}#${new URLSearchParams({ email, code: otp })}`;
      if (send) await send(email, otp, link);
      else console.log(`[dev] sign-in code for ${email}: ${otp}  ${link}`);
    },
  });

/**
 * Better Auth for an app: single sign-on through the provider (OIDC_*), or emailed codes in development without one.
 * Sessions last 90 days (renewed daily) and are kept in a signed cookie for 5 minutes, so most requests don't ask the
 * database. The provider's tokens are stored encrypted (BETTER_AUTH_SECRET). Handles /api/auth/*.
 */
export function createAuth({ db, env = process.env, requiredRole, loginPath = "/login", sendCode }: CreateAuthOptions) {
  const oidc = oidcSettings(env, requiredRole ? { requiredRole } : {});
  const methods = signInMethods(env);
  const baseURL = signInBaseURL(env);
  const auth = betterAuth({
    database: drizzleAdapter(db, { provider: "pg", schema: authSchema }),
    baseURL,
    basePath: "/api/auth",
    ...(env.BETTER_AUTH_SECRET ? { secret: env.BETTER_AUTH_SECRET } : {}),
    trustedOrigins: trustedOrigins(env),
    session: { expiresIn: 90 * DAY, updateAge: DAY, cookieCache: { enabled: true, maxAge: 5 * 60 } },
    // an older account is linked to single sign-on only when both sides verified the same address
    account: { accountLinking: { enabled: true }, encryptOAuthTokens: true },
    telemetry: { enabled: false },
    plugins: [
      ...(oidc ? [provider(oidc)] : []),
      ...(methods.emailCode ? [emailCodes(baseURL, loginPath, env, sendCode)] : []),
    ],
  });
  return Object.assign(auth, { methods });
}

export type Auth = ReturnType<typeof createAuth>;

/** The signed-in person, as the app sees them. */
export interface User {
  id: string;
  email: string;
  name: string;
  emailVerified: boolean;
  image: string | null;
}

/** The signed-in user for these request headers, or null. */
export async function currentUser(auth: Auth, headers: Headers): Promise<User | null> {
  const s = await auth.api.getSession({ headers });
  if (!s) return null;
  const { id, email, name, emailVerified, image } = s.user;
  return { id, email, name: name ?? "", emailVerified: !!emailVerified, image: image ?? null };
}

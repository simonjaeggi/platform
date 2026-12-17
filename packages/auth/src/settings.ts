// How people sign in, from the environment. Pure; tested in test/settings.test.ts.
//
//  - Single sign-on through an OpenID Connect provider (ZITADEL today) is the way in. Nothing is tied to ZITADEL:
//    its addresses come from the discovery document, everything else is a setting (OIDC_*). Code flow with PKCE,
//    client secret over Basic.
//  - Emailed 6-digit codes only exist in development without a provider. Production never offers them.

export type Env = Record<string, string | undefined>;

/**
 * Better Auth's id for the provider. It's in the redirect URI (<site>/api/auth/callback/zitadel), the sign-in call
 * (`signIn.social({ provider: "zitadel" })`) and every account row, so it stays "zitadel" whatever the provider.
 */
export const PROVIDER_ID = "zitadel";

/** ZITADEL lists a project's roles here (role → orgs that granted it), when the scope of the same name is asked for. */
export const ZITADEL_ROLES_CLAIM = "urn:zitadel:iam:org:project:roles";

export interface OidcSettings {
  issuer: string;
  clientId: string;
  clientSecret: string;
  /** Shown where the provider is named. */
  name: string;
  scopes: string[];
  /** Only people with this role get in. */
  role?: { name: string; claim: string };
}

/** "https://x.zitadel.cloud/" → "https://x.zitadel.cloud" */
export const issuerUrl = (issuer: string): string => issuer.trim().replace(/\/+$/, "");

/**
 * The provider: OIDC_ISSUER, OIDC_CLIENT_ID, OIDC_CLIENT_SECRET (all three, or null: none set up), OIDC_NAME. A required
 * role: OIDC_ROLE, or `requiredRole` from the app; OIDC_ROLES_CLAIM says where the provider lists roles (ZITADEL's by
 * default). OIDC_SCOPES: extra scopes (default: the roles claim when a role is required, which makes ZITADEL send roles).
 */
export function oidcSettings(env: Env, { requiredRole }: { requiredRole?: string } = {}): OidcSettings | null {
  const { OIDC_ISSUER: issuer, OIDC_CLIENT_ID: clientId, OIDC_CLIENT_SECRET: clientSecret } = env;
  if (!issuer || !clientId || !clientSecret) return null;
  const roleName = env.OIDC_ROLE || requiredRole;
  const role = roleName ? { name: roleName, claim: env.OIDC_ROLES_CLAIM || ZITADEL_ROLES_CLAIM } : undefined;
  const extra = env.OIDC_SCOPES !== undefined ? env.OIDC_SCOPES.split(/\s+/).filter(Boolean) : role ? [role.claim] : [];
  return {
    issuer: issuerUrl(issuer),
    clientId,
    clientSecret,
    name: env.OIDC_NAME || "ZITADEL",
    scopes: [...new Set(["openid", "profile", "email", ...extra])],
    ...(role ? { role } : {}),
  };
}

export interface SignInMethods {
  /** Single sign-on through the provider. */
  sso: boolean;
  /** Emailed codes: development without a provider only. */
  emailCode: boolean;
}

export function signInMethods(env: Env): SignInMethods {
  const sso = oidcSettings(env) != null;
  return { sso, emailCode: !sso && env.NODE_ENV !== "production" };
}

/**
 * The address this deployment is reached at: BETTER_AUTH_URL if set; on Vercel production the production domain, on a
 * preview its own URL (sign-in must return to the same deployment); locally http://localhost:<PORT or 3000>.
 */
export function signInBaseURL(env: Env): string {
  if (env.BETTER_AUTH_URL) return env.BETTER_AUTH_URL.replace(/\/+$/, "");
  if (env.VERCEL_ENV === "production" && env.VERCEL_PROJECT_PRODUCTION_URL)
    return `https://${env.VERCEL_PROJECT_PRODUCTION_URL}`;
  const host = env.VERCEL_BRANCH_URL || env.VERCEL_URL;
  if (host) return `https://${host}`;
  return `http://localhost:${env.PORT || 3000}`;
}

/** Origins allowed to call the sign-in endpoints besides the base URL: this deployment's Vercel addresses. */
export const trustedOrigins = (env: Env): string[] =>
  [env.VERCEL_URL, env.VERCEL_BRANCH_URL, env.VERCEL_PROJECT_PRODUCTION_URL]
    .filter((h): h is string => !!h)
    .map((h) => `https://${h}`);

/**
 * The provider's profile → our user. The email counts as verified only when the provider says so explicitly: linking
 * to an existing account by email relies on it.
 */
export function profileToUser(p: Record<string, unknown>) {
  const s = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const name = s(p.name) || [s(p.given_name), s(p.family_name)].filter(Boolean).join(" ") || s(p.preferred_username);
  return {
    name,
    email: s(p.email).toLowerCase() || null,
    emailVerified: p.email_verified === true || p.email_verified === "true",
    image: s(p.picture) || undefined,
  };
}

/** Whether the claims grant the role. The claim may be a map keyed by role (ZITADEL), a list of names, or one name. */
export function hasRole(claims: Record<string, unknown>, role: string, claim: string): boolean {
  const roles = claims[claim];
  if (typeof roles === "string") return roles === role;
  if (Array.isArray(roles)) return roles.includes(role);
  return !!roles && typeof roles === "object" && Object.hasOwn(roles, role);
}

/**
 * The provider's answer about a bearer token (introspection, RFC 7662) → whose token it is (the provider's subject), or
 * null. The token must be active, not expired, and meant for this API: its audience contains `audience`.
 */
export function introspectedSubject(r: unknown, audience: string, now = Date.now()): string | null {
  if (!r || typeof r !== "object") return null;
  const t = r as { active?: unknown; sub?: unknown; aud?: unknown; exp?: unknown };
  if (t.active !== true || typeof t.sub !== "string" || !t.sub) return null;
  if (typeof t.exp === "number" && t.exp * 1000 < now) return null;
  const aud = Array.isArray(t.aud) ? t.aud : typeof t.aud === "string" ? [t.aud] : [];
  return aud.includes(audience) ? t.sub : null;
}

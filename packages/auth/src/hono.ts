import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { Hono, type MiddlewareHandler } from "hono";
import { type Auth, currentUser, type User } from "./auth.ts";
import { discover } from "./discovery.ts";
import { account } from "./schema.ts";
import { type Env, introspectedSubject, oidcSettings, PROVIDER_ID } from "./settings.ts";

/** What the middleware put on the context. */
export type AuthVariables = {
  /** session(): the signed-in user, or null. requireUser() makes it non-null for the routes after it. */
  user: User | null;
  /** bearer(): who's calling the public API. */
  caller: Caller;
};

/** Better Auth's endpoints: `app.route("/api/auth", authRoutes(auth))`. */
export const authRoutes = (auth: Auth) => new Hono().on(["GET", "POST"], "/*", (c) => auth.handler(c.req.raw));

/** Sets `c.var.user` from the session cookie (null when signed out). */
export const session =
  <E extends { Variables: Pick<AuthVariables, "user"> }>(auth: Auth): MiddlewareHandler<E> =>
  async (c, next) => {
    c.set("user", await currentUser(auth, c.req.raw.headers));
    await next();
  };

/** 401 `{ error }` unless session() found a user. */
export const requireUser =
  <E extends { Variables: Pick<AuthVariables, "user"> }>(): MiddlewareHandler<E> =>
  async (c, next) => {
    if (!c.get("user")) return c.json({ error: "Sign in first." }, 401);
    await next();
  };

export interface Caller {
  /** The provider's id for the token's owner. */
  subject: string;
  /** Their user here, or null: they never signed in to this app. */
  userId: string | null;
}

export interface BearerOptions {
  /** To find the token owner's user here (Better Auth's account table). */
  // biome-ignore lint/suspicious/noExplicitAny: any app schema including authSchema
  db: PgDatabase<PgQueryResultHKT, any>;
  /**
   * The audience tokens must carry to be meant for this API (API_AUDIENCE; ZITADEL: the project id, which callers
   * request with the scope urn:zitadel:iam:org:project:id:<project id>:aud).
   */
  audience?: string | undefined;
  env?: Env;
  /** How long an answer about a token is reused, in ms. Default 60 s. */
  cacheMs?: number;
}

const unauthorized = (error: string) =>
  Response.json({ error }, { status: 401, headers: { "www-authenticate": "Bearer" } });

/**
 * For the public API (/api/v1): `Authorization: Bearer <access token>`, no cookies. The provider checks the token
 * (introspection, RFC 7662, with this app's client id and secret); it must be active and meant for this API. Sets
 * `c.var.caller`. Answers are cached per token (by its hash).
 */
export function bearer<E extends { Variables: Pick<AuthVariables, "caller"> }>({
  db,
  audience = process.env.API_AUDIENCE,
  env = process.env,
  cacheMs = 60_000,
}: BearerOptions): MiddlewareHandler<E> {
  const cache = new Map<string, { subject: string | null; until: number }>();
  return async (c, next) => {
    const o = oidcSettings(env);
    const aud = audience?.trim();
    if (!o || !aud) return c.json({ error: "The API isn't set up on this server." }, 503);
    const token = /^Bearer\s+(\S+)$/i.exec(c.req.header("authorization") ?? "")?.[1];
    if (!token) return unauthorized("Missing bearer token.");

    const key = createHash("sha256").update(token).digest("hex");
    const now = Date.now();
    let hit = cache.get(key);
    if (!hit || hit.until < now) {
      const url = (await discover(o.issuer))?.introspection_endpoint;
      const basic = Buffer.from(`${encodeURIComponent(o.clientId)}:${encodeURIComponent(o.clientSecret)}`).toString(
        "base64",
      );
      const r = url
        ? await fetch(url, {
            method: "POST",
            headers: { authorization: `Basic ${basic}`, "content-type": "application/x-www-form-urlencoded" },
            body: new URLSearchParams({ token }),
            signal: AbortSignal.timeout(10_000),
          }).catch(() => null)
        : null;
      if (!r?.ok) return c.json({ error: "Couldn't check the token." }, 502);
      hit = { subject: introspectedSubject(await r.json().catch(() => null), aud, now), until: now + cacheMs };
      if (cache.size > 1000) cache.clear();
      cache.set(key, hit);
    }
    if (!hit.subject) return unauthorized("Invalid or inactive token, or not meant for this API.");
    const [row] = await db
      .select({ userId: account.userId })
      .from(account)
      .where(and(eq(account.providerId, PROVIDER_ID), eq(account.accountId, hit.subject)))
      .limit(1);
    c.set("caller", { subject: hit.subject, userId: row?.userId ?? null });
    await next();
  };
}

import { PGlite } from "@electric-sql/pglite";
import { generateDrizzleJson, generateMigration } from "drizzle-kit/api";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { Hono } from "hono";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import {
  type AuthVariables,
  authRoutes,
  authSchema,
  bearer,
  createAuth,
  PROVIDER_ID,
  requireUser,
  session,
} from "../src/index.ts";

const BASE = "http://localhost:3000";
const env = { NODE_ENV: "test", BETTER_AUTH_URL: BASE, BETTER_AUTH_SECRET: "test-secret-test-secret-test-secret-1234" };
const provider = { OIDC_ISSUER: "https://id.example.com", OIDC_CLIENT_ID: "app", OIDC_CLIENT_SECRET: "s3cret" };

async function freshDb() {
  const db = drizzle(new PGlite(), { schema: authSchema });
  const empty = generateDrizzleJson({});
  for (const s of await generateMigration(empty, generateDrizzleJson(authSchema, empty.id)))
    await db.execute(sql.raw(s));
  return db;
}

const post = (app: Hono<never>, path: string, body: unknown, headers: Record<string, string> = {}) =>
  app.request(path, {
    method: "POST",
    headers: { "content-type": "application/json", origin: BASE, ...headers },
    body: JSON.stringify(body),
  });

afterEach(() => vi.unstubAllGlobals());

describe("emailed codes (development)", () => {
  let app: Hono<never>;
  const codes = new Map<string, string>();

  beforeAll(async () => {
    const db = await freshDb();
    const auth = createAuth({ db, env, sendCode: (email, code) => void codes.set(email, code) });
    const api = new Hono<{ Variables: Pick<AuthVariables, "user"> }>()
      .use(session(auth))
      .get("/whoami", (c) => c.json({ user: c.get("user") }))
      .get("/private", requireUser(), (c) => c.json({ email: c.get("user")?.email }));
    app = new Hono().route("/api/auth", authRoutes(auth)).route("/api", api) as unknown as Hono<never>;
  });

  it("signs in with a code and keeps the session in a cookie", async () => {
    expect(
      (await post(app, "/api/auth/email-otp/send-verification-otp", { email: "Ann@x.ch", type: "sign-in" })).status,
    ).toBe(200);
    const code = codes.get("ann@x.ch");
    expect(code).toMatch(/^\d{6}$/);

    const wrong = await post(app, "/api/auth/sign-in/email-otp", { email: "ann@x.ch", otp: "000000" });
    expect(wrong.status).toBe(400);

    const signedIn = await post(app, "/api/auth/sign-in/email-otp", { email: "ann@x.ch", otp: code });
    expect(signedIn.status).toBe(200);
    const cookie = signedIn.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; ");
    expect(cookie).toContain("better-auth.session_token=");

    const me = (await (await app.request("/api/whoami", { headers: { cookie } })).json()) as { user: unknown };
    expect(me.user).toMatchObject({ email: "ann@x.ch", emailVerified: true });
    expect((await app.request("/api/private", { headers: { cookie } })).status).toBe(200);
  });

  it("answers 401 without a session", async () => {
    expect(await (await app.request("/api/whoami")).json()).toEqual({ user: null });
    const r = await app.request("/api/private");
    expect(r.status).toBe(401);
    expect(await r.json()).toEqual({ error: "Sign in first." });
  });
});

describe("production", () => {
  it("offers no emailed codes", async () => {
    const auth = createAuth({ db: await freshDb(), env: { ...env, NODE_ENV: "production" } });
    expect(auth.methods).toEqual({ sso: false, emailCode: false });
    const app = new Hono().route("/api/auth", authRoutes(auth)) as unknown as Hono<never>;
    expect(
      (await post(app, "/api/auth/email-otp/send-verification-otp", { email: "a@x.ch", type: "sign-in" })).status,
    ).toBe(404);
  });
});

const discovery = {
  issuer: provider.OIDC_ISSUER,
  authorization_endpoint: `${provider.OIDC_ISSUER}/oauth/v2/authorize`,
  token_endpoint: `${provider.OIDC_ISSUER}/oauth/v2/token`,
  userinfo_endpoint: `${provider.OIDC_ISSUER}/oidc/v1/userinfo`,
  introspection_endpoint: `${provider.OIDC_ISSUER}/oauth/v2/introspect`,
  end_session_endpoint: `${provider.OIDC_ISSUER}/oidc/v1/end_session`,
  jwks_uri: `${provider.OIDC_ISSUER}/oauth/v2/keys`,
};

describe("single sign-on", () => {
  it("sends people to the provider with PKCE, and offers no codes", async () => {
    vi.stubGlobal("fetch", async (url: string | URL | Request) =>
      String(url instanceof Request ? url.url : url).endsWith("/.well-known/openid-configuration")
        ? Response.json(discovery)
        : new Response("unexpected", { status: 500 }),
    );
    const auth = createAuth({ db: await freshDb(), env: { ...env, ...provider }, requiredRole: "tasks" });
    expect(auth.methods).toEqual({ sso: true, emailCode: false });
    const app = new Hono().route("/api/auth", authRoutes(auth)) as unknown as Hono<never>;
    const r = await post(app, "/api/auth/sign-in/social", { provider: PROVIDER_ID, callbackURL: "/" });
    expect(r.status).toBe(200);
    const url = new URL(((await r.json()) as { url: string }).url);
    expect(`${url.origin}${url.pathname}`).toBe(discovery.authorization_endpoint);
    expect(url.searchParams.get("client_id")).toBe("app");
    expect(url.searchParams.get("redirect_uri")).toBe(`${BASE}/api/auth/callback/${PROVIDER_ID}`);
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("scope")?.split(" ")).toContain("urn:zitadel:iam:org:project:roles");
  });
});

describe("bearer tokens (public API)", () => {
  it("lets only active tokens for this API through, and finds their user", async () => {
    const db = await freshDb();
    await db.insert(authSchema.user).values({ id: "u1", name: "Ann", email: "ann@x.ch" });
    await db
      .insert(authSchema.account)
      .values({ id: "a1", userId: "u1", providerId: PROVIDER_ID, accountId: "sub-ann" });
    let introspections = 0;
    vi.stubGlobal("fetch", async (url: string | URL | Request, init?: RequestInit) => {
      const u = String(url instanceof Request ? url.url : url);
      if (u.endsWith("/.well-known/openid-configuration")) return Response.json(discovery);
      if (u === discovery.introspection_endpoint) {
        introspections++;
        expect(new Headers(init?.headers).get("authorization")).toBe(`Basic ${btoa("app:s3cret")}`);
        const token = new URLSearchParams(String(init?.body)).get("token");
        if (token === "ann") return Response.json({ active: true, sub: "sub-ann", aud: ["proj"] });
        if (token === "stranger") return Response.json({ active: true, sub: "sub-bob", aud: ["proj"] });
        return Response.json({ active: false });
      }
      return new Response("unexpected", { status: 500 });
    });
    const app = new Hono<{ Variables: Pick<AuthVariables, "caller"> }>()
      .use(bearer({ db, audience: "proj", env: provider }))
      .get("/v1/me", (c) => c.json(c.get("caller")));
    const call = (token?: string) =>
      app.request("/v1/me", token ? { headers: { authorization: `Bearer ${token}` } } : {});

    expect(await (await call("ann")).json()).toEqual({ subject: "sub-ann", userId: "u1" });
    expect(await (await call("ann")).json()).toEqual({ subject: "sub-ann", userId: "u1" });
    expect(introspections).toBe(1); // cached
    expect(await (await call("stranger")).json()).toEqual({ subject: "sub-bob", userId: null });
    const missing = await call();
    expect(missing.status).toBe(401);
    expect(missing.headers.get("www-authenticate")).toBe("Bearer");
    expect((await call("revoked")).status).toBe(401);
  });

  it("answers 503 when the API isn't set up", async () => {
    const app = new Hono()
      .use(bearer({ db: await freshDb(), audience: undefined, env: provider }))
      .get("/", (c) => c.text("x"));
    expect((await app.request("/")).status).toBe(503);
  });
});

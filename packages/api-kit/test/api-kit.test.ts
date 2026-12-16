import { createRoute, z } from "@hono/zod-openapi";
import { HTTPException } from "hono/http-exception";
import { describe, expect, it } from "vitest";
import {
  clientIp,
  createApp,
  createFixedWindowLimiter,
  createPublicApi,
  createRouter,
  day,
  envVar,
  errorResponse,
  idParams,
  isDay,
  jsonBody,
  jsonContent,
  line,
  optDay,
  rateLimit,
  readEnv,
  requiredInProduction,
  text,
} from "../src/index.ts";

const Item = z.object({ id: z.number(), name: z.string() }).openapi("Item");
const ItemCreate = z.object({ name: line(40, "Give it a name.") });

const create = createRoute({
  method: "post",
  path: "/items",
  request: { body: jsonBody(ItemCreate) },
  responses: { 201: jsonContent(Item, "Created."), 400: errorResponse("Invalid.") },
});
const get = createRoute({
  method: "get",
  path: "/items/{id}",
  request: { params: idParams("id", "No such item.") },
  responses: { 200: jsonContent(Item, "The item."), 404: errorResponse("No such item.") },
});

const items = createRouter()
  .openapi(create, (c) => c.json({ id: 1, name: c.req.valid("json").name }, 201))
  .openapi(get, (c) => c.json({ id: c.req.valid("param").id, name: "One" }, 200));

const post = (
  app: { request: (p: string, i: RequestInit) => Response | Promise<Response> },
  path: string,
  body: unknown,
) => app.request(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

describe("createRouter", () => {
  it("answers invalid input with a 400 in the error shape", async () => {
    const res = await post(items, "/items", { name: "   " });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      error: "Give it a name.",
      issues: [{ path: ["name"], message: "Give it a name." }],
    });
  });

  it("parses valid input", async () => {
    const res = await post(items, "/items", { name: "  Two   words " });
    expect(await res.json()).toEqual({ id: 1, name: "Two words" });
    expect((await items.request("/items/7")).status).toBe(200);
    expect(await (await items.request("/items/x")).json()).toMatchObject({ error: "No such item." });
  });
});

describe("createApp", () => {
  const app = createApp({ onError: () => {} })
    .route("/api", items)
    .get("/api/boom", () => {
      throw new Error("boom");
    })
    .get("/api/teapot", () => {
      throw new HTTPException(409, { message: "Already there." });
    });

  it("adds a request id and secure headers", async () => {
    const res = await app.request("/api/items/1");
    expect(res.headers.get("x-request-id")).toBeTruthy();
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
  });

  it("answers unknown API paths with a JSON 404, others with text", async () => {
    const api = await app.request("/api/nope");
    expect(api.status).toBe(404);
    expect(await api.json()).toEqual({ error: "Not found." });
    const page = await app.request("/somewhere");
    expect(page.status).toBe(404);
    expect(page.headers.get("content-type")).toMatch(/^text\/plain/);
  });

  it("hides unexpected errors behind a 500 and keeps HTTPException's message", async () => {
    const boom = await app.request("/api/boom");
    expect(boom.status).toBe(500);
    expect(await boom.json()).toEqual({ error: "Something went wrong on our side." });
    const teapot = await app.request("/api/teapot");
    expect(teapot.status).toBe(409);
    expect(await teapot.json()).toEqual({ error: "Already there." });
  });

  it("reports errors with the request id", async () => {
    const seen: string[] = [];
    const logged = createApp({ onError: (_e, id) => seen.push(id) }).get("/api/boom", () => {
      throw new Error("boom");
    });
    const res = await logged.request("/api/boom");
    expect(seen).toEqual([res.headers.get("x-request-id")]);
  });
});

describe("createPublicApi", () => {
  const { router, spec } = createPublicApi({ info: { title: "Test API", version: "1.0.0" } });
  const v1 = router.route("/", items);
  const app = createApp().route("/api/v1", v1);

  it("serves the spec with every route, a relative server URL and the Error schema", async () => {
    const doc = (await (await app.request("/api/v1/openapi.json")).json()) as {
      servers: { url: string }[];
      paths: Record<string, unknown>;
      components: { schemas: Record<string, unknown> };
    };
    expect(doc.servers).toEqual([{ url: "/api/v1" }]);
    expect(Object.keys(doc.paths).sort()).toEqual(["/items", "/items/{id}"]);
    expect(Object.keys(doc.components.schemas)).toEqual(expect.arrayContaining(["Error", "Item"]));
    expect(spec()).toEqual(doc);
  });

  it("serves the docs page", async () => {
    const res = await app.request("/api/v1/docs");
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("/api/v1/openapi.json");
  });

  it("allows any origin without credentials, preflight included", async () => {
    const res = await app.request("/api/v1/items/1", { headers: { origin: "https://other.example" } });
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    expect(res.headers.get("access-control-allow-credentials")).toBeNull();
    const pre = await app.request("/api/v1/items", {
      method: "OPTIONS",
      headers: { origin: "https://other.example", "access-control-request-method": "POST" },
    });
    expect(pre.status).toBe(204);
    expect(pre.headers.get("access-control-allow-headers")).toContain("Authorization");
  });

  it("can leave out CORS and docs", async () => {
    const bare = createPublicApi({ info: { title: "T", version: "1" }, cors: false, docsPath: false }).router;
    const res = await createApp()
      .route("/api/v1", bare)
      .request("/api/v1/docs", { headers: { origin: "https://x.example" } });
    expect(res.status).toBe(404);
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
  });
});

describe("rate limits", () => {
  it("counts per key and resets after the window", () => {
    let t = 0;
    const limiter = createFixedWindowLimiter({ max: 2, windowMs: 10_000, now: () => t });
    expect(limiter.hit("a").allowed).toBe(true);
    expect(limiter.hit("a").allowed).toBe(true);
    expect(limiter.hit("a")).toEqual({ allowed: false, retryAfterSeconds: 10 });
    expect(limiter.hit("b").allowed).toBe(true);
    t = 10_000;
    expect(limiter.hit("a").allowed).toBe(true);
  });

  it("answers with a 429 and Retry-After", async () => {
    const app = createApp()
      .use("/api/*", rateLimit({ max: 1, windowMs: 60_000, key: () => "same" }))
      .get("/api/x", (c) => c.json({ ok: true }));
    expect((await app.request("/api/x")).status).toBe(200);
    const limited = await app.request("/api/x");
    expect(limited.status).toBe(429);
    expect(limited.headers.get("retry-after")).toBe("60");
    expect(await limited.json()).toEqual({ error: "Too many requests. Try again in 60 seconds." });
  });

  it("reads the client IP from trusted places only", async () => {
    const app = createRouter()
      .get("/plain", (c) => c.text(clientIp(c)))
      .get("/proxied", (c) => c.text(clientIp(c, { trustProxy: true })))
      .get("/header", (c) => c.text(clientIp(c, { header: "x-client-ip", trustProxy: true })));
    const headers = { "x-forwarded-for": "1.1.1.1, 10.0.0.1", "x-client-ip": "2.2.2.2" };
    expect(await (await app.request("/plain", { headers })).text()).toBe("unknown");
    expect(await (await app.request("/proxied", { headers })).text()).toBe("1.1.1.1");
    expect(await (await app.request("/header", { headers })).text()).toBe("2.2.2.2");
    const socket = { incoming: { socket: { remoteAddress: "3.3.3.3" } } };
    expect(await (await app.request("/plain", {}, socket)).text()).toBe("3.3.3.3");
  });
});

describe("readEnv", () => {
  const Env = z
    .object({
      NODE_ENV: envVar.nodeEnv(),
      PORT: envVar.port(),
      DEBUG: envVar.flag(),
      ORIGINS: envVar.origins("ORIGINS").optional(),
      DATABASE_URL: envVar.url("DATABASE_URL").optional(),
    })
    .superRefine(requiredInProduction("DATABASE_URL"));

  it("applies defaults and treats empty values as unset", () => {
    expect(readEnv(Env, { PORT: "", DEBUG: "yes", DATABASE_URL: "" })).toEqual({
      NODE_ENV: "development",
      PORT: 3000,
      DEBUG: true,
    });
  });

  it("normalises origins", () => {
    expect(readEnv(Env, { ORIGINS: "https://a.example/, https://b.example/path " }).ORIGINS).toEqual([
      "https://a.example",
      "https://b.example",
    ]);
  });

  it("lists every invalid variable", () => {
    expect(() => readEnv(Env, { PORT: "x", ORIGINS: "nope" })).toThrow(
      /Invalid environment:[\s\S]*PORT must be a port number[\s\S]*ORIGINS has something that isn't a URL: nope/,
    );
  });

  it("requires production-only variables", () => {
    expect(() => readEnv(Env, { NODE_ENV: "production" })).toThrow(/DATABASE_URL is required in production/);
    expect(readEnv(Env, { NODE_ENV: "production", DATABASE_URL: "postgres://db/app" }).NODE_ENV).toBe("production");
  });
});

describe("schemas", () => {
  it("accepts only real days", () => {
    expect(isDay("2028-02-29")).toBe(true);
    expect(isDay("2026-02-30")).toBe(false);
    expect(day().safeParse("2026-13-01").success).toBe(false);
    expect(optDay().parse("")).toBeNull();
    expect(optDay().parse("2026-12-01")).toBe("2026-12-01");
  });

  it("normalises text", () => {
    expect(line(10, "Empty.").safeParse("  ").error?.issues[0]?.message).toBe("Empty.");
    expect(line(5, "Empty.").safeParse("too long").error?.issues[0]?.message).toBe("Keep it under 5 characters.");
    expect(text(100).parse("a\r\nb  \n")).toBe("a\nb");
  });
});

import type { OpenAPIHono } from "@hono/zod-openapi";
import { Scalar } from "@scalar/hono-api-reference";
import type { Env } from "hono";
import { cors } from "hono/cors";
import { createRouter } from "./router.ts";

/** Hono exports the function, not its options type. */
type CorsOptions = NonNullable<Parameters<typeof cors>[0]>;

export interface PublicApiOptions {
  /** The spec's `info`: title, version (of the contract, e.g. "1.0.0") and description. */
  info: { title: string; version: string; description?: string };
  /** Where the router is mounted; the spec's server URL. Default `/api/v1`. Relative, so it works on every domain. */
  basePath?: string;
  /** Path of the spec inside the router. Default `/openapi.json`. */
  specPath?: string;
  /** Path of the Scalar docs page inside the router, or `false` for none. Default `/docs`. */
  docsPath?: string | false;
  /**
   * CORS for other apps' browsers: by default any origin and never credentials, since the public API authenticates
   * with bearer tokens, not cookies. Pass options to narrow it, or `false` for none.
   */
  cors?: CorsOptions | false;
}

export interface PublicApi<E extends Env> {
  /** Mount it at `basePath` and add the public routes to it: `router.route("/", notesV1)`. */
  router: OpenAPIHono<E>;
  /** The OpenAPI 3.1 document of every route added to `router` so far (also served at `specPath`). */
  spec: () => ReturnType<OpenAPIHono<E>["getOpenAPI31Document"]>;
}

/**
 * The router of a public, versioned contract: CORS, the OpenAPI spec and a docs page. Only routes in here are public;
 * a breaking change needs a new version (a second `createPublicApi` at `/api/v2`).
 */
export function createPublicApi<E extends Env = Env>(options: PublicApiOptions): PublicApi<E> {
  const basePath = options.basePath ?? "/api/v1";
  const specPath = options.specPath ?? "/openapi.json";
  const docsPath = options.docsPath ?? "/docs";
  const config = { openapi: "3.1.0", info: options.info, servers: [{ url: basePath }] };
  const router = createRouter<E>();

  if (options.cors !== false) {
    router.use(cors({ origin: "*", allowHeaders: ["Authorization", "Content-Type"], maxAge: 600, ...options.cors }));
  }
  router.doc31(specPath, config);
  if (docsPath !== false) {
    // showDeveloperTools: Scalar's own toolbar (deploy, share, SDK offers) would otherwise show on localhost.
    router.get(
      docsPath,
      Scalar({ url: `${basePath}${specPath}`, pageTitle: options.info.title, showDeveloperTools: "never" }),
    );
  }
  return { router, spec: () => router.getOpenAPI31Document(config) };
}

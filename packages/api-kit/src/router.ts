import { OpenAPIHono } from "@hono/zod-openapi";
import type { Env } from "hono";
import { HTTPException } from "hono/http-exception";
import { requestId } from "hono/request-id";
import { secureHeaders } from "hono/secure-headers";
import { validationError } from "./errors.ts";

/**
 * A router whose invalid input (params, query, headers, body) is answered with a 400 in the {@link ErrorSchema} shape.
 * Every feature's routes are one of these; `createApp` and `createPublicApi` build on it too.
 */
export const createRouter = <E extends Env = Env>() =>
  new OpenAPIHono<E>({
    defaultHook: (result, c) => {
      if (!result.success) return c.json(validationError(result.error), 400);
    },
  });

/** Hono exports the function, not its options type. */
type SecureHeadersOptions = NonNullable<Parameters<typeof secureHeaders>[0]>;

export interface AppOptions {
  /** Paths under this prefix answer unknown routes with a JSON 404. Default `/api`. */
  apiPrefix?: string;
  /** Options for Hono's `secureHeaders`, or `false` to leave them out. Default: its defaults, no CSP. */
  secureHeaders?: SecureHeadersOptions | false;
  /** Called with every unexpected error (default: `console.error`, with the request id). */
  onError?: (error: unknown, requestId: string) => void;
}

/**
 * The top-level app: request ids (`X-Request-Id`, `c.var.requestId`), secure headers, a JSON 404 for unknown paths
 * under `/api` (other paths are left to the static files and the SPA fallback), and a JSON 500 for errors.
 * An `HTTPException` answers with its own status and message.
 */
export function createApp<E extends Env = Env>(options: AppOptions = {}) {
  const prefix = options.apiPrefix ?? "/api";
  const log = options.onError ?? ((error: unknown, id: string) => console.error(`[${id}]`, error));
  const app = createRouter<E>();

  app.use(requestId());
  if (options.secureHeaders !== false) app.use(secureHeaders(options.secureHeaders ?? {}));

  app.notFound((c) =>
    c.req.path === prefix || c.req.path.startsWith(`${prefix}/`)
      ? c.json({ error: "Not found." }, 404)
      : c.text("Not found.", 404),
  );
  app.onError((error, c) => {
    if (error instanceof HTTPException && error.status < 500) {
      return c.json({ error: error.message || "Request failed." }, error.status);
    }
    log(error, c.get("requestId") ?? "-");
    return c.json({ error: "Something went wrong on our side." }, 500);
  });
  return app;
}

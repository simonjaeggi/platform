import type { Context, MiddlewareHandler } from "hono";
import type { ErrorBody } from "./errors.ts";

export interface ClientIpOptions {
  /**
   * A header a fronting proxy puts the real client IP in (e.g. `x-client-ip`), read first. Only set it when the server
   * can only be reached through that proxy, or clients can fake their IP.
   */
  header?: string;
  /**
   * Read `X-Forwarded-For`: only behind a proxy that overwrites it (Vercel does; so do Caddy and nginx when configured
   * to), otherwise anyone can fake their IP.
   */
  trustProxy?: boolean;
}

/** The client's IP: the proxy header, then `X-Forwarded-For` if trusted, then the socket's address. */
export function clientIp(c: Context, options: ClientIpOptions = {}): string {
  if (options.header) {
    const fromProxy = c.req.header(options.header)?.trim();
    if (fromProxy) return fromProxy;
  }
  if (options.trustProxy) {
    const forwarded = c.req.header("x-forwarded-for")?.split(",")[0]?.trim();
    if (forwarded) return forwarded;
  }
  // @hono/node-server (and the Vercel Node handler) put Node's request in c.env.incoming.
  const env = c.env as { incoming?: { socket?: { remoteAddress?: string } } } | undefined;
  return env?.incoming?.socket?.remoteAddress ?? "unknown";
}

type Bucket = { count: number; resetAt: number };

/**
 * A fixed-window counter in memory. Good enough for one server; on Vercel every function instance counts on its own,
 * so pair it with a Vercel Firewall rule for anything security relevant.
 */
export function createFixedWindowLimiter(options: { max: number; windowMs: number; now?: () => number }) {
  const buckets = new Map<string, Bucket>();
  const now = options.now ?? Date.now;
  return {
    /** Counts one hit: whether it's allowed, and the seconds until the window resets. */
    hit(key: string): { allowed: boolean; retryAfterSeconds: number } {
      const t = now();
      if (buckets.size > 10_000) {
        for (const [k, b] of buckets) if (b.resetAt <= t) buckets.delete(k);
      }
      let bucket = buckets.get(key);
      if (!bucket || bucket.resetAt <= t) {
        bucket = { count: 0, resetAt: t + options.windowMs };
        buckets.set(key, bucket);
      }
      bucket.count += 1;
      return { allowed: bucket.count <= options.max, retryAfterSeconds: Math.ceil((bucket.resetAt - t) / 1000) };
    },
    reset: () => buckets.clear(),
  };
}

export interface RateLimitOptions extends ClientIpOptions {
  /** Requests allowed per window. */
  max: number;
  windowMs: number;
  /** The bucket a request counts against. Default: the client IP ({@link clientIp} with the options above). */
  key?: (c: Context) => string;
  now?: () => number;
}

/** Answers with a 429 (`Retry-After`, {@link ErrorBody}) once a key has used up its requests for the window. */
export function rateLimit(options: RateLimitOptions): MiddlewareHandler & { reset: () => void } {
  const limiter = createFixedWindowLimiter(options);
  const keyOf = options.key ?? ((c: Context) => clientIp(c, options));
  const middleware: MiddlewareHandler = async (c, next) => {
    const { allowed, retryAfterSeconds } = limiter.hit(keyOf(c));
    if (!allowed) {
      c.header("Retry-After", String(retryAfterSeconds));
      const body: ErrorBody = { error: `Too many requests. Try again in ${retryAfterSeconds} seconds.` };
      return c.json(body, 429);
    }
    await next();
  };
  return Object.assign(middleware, { reset: limiter.reset });
}

import { z } from "zod";

/**
 * The environment parsed with the app's schema, once at startup. `KEY=` (empty, as in a copied .env.example) counts as
 * unset, so defaults and optional variables work. Throws a readable list of every problem.
 */
export function readEnv<S extends z.ZodType>(
  schema: S,
  source: Record<string, string | undefined> = process.env,
): z.output<S> {
  const defined = Object.fromEntries(Object.entries(source).filter(([, v]) => v !== undefined && v !== ""));
  const result = schema.safeParse(defined);
  if (!result.success) throw new Error(`Invalid environment:\n${z.prettifyError(result.error)}`);
  return result.data;
}

/** Schemas for the variables most apps have. */
export const envVar = {
  nodeEnv: () => z.enum(["development", "test", "production"]).default("development"),
  port: (fallback = 3000, name = "PORT") => {
    const message = `${name} must be a port number (1 to 65535).`;
    return z.coerce.number({ error: message }).int(message).min(1, message).max(65_535, message).default(fallback);
  },
  /** "true"/"false", "1"/"0", "yes"/"no", "on"/"off". */
  flag: (fallback = false) => z.stringbool().default(fallback),
  url: (name: string) => z.url({ error: `${name} must be a URL.` }),
  /**
   * A comma-separated list of origins ("https://a.example, https://b.example"), each normalised to its bare origin, the
   * way browsers send it (a trailing slash or a path would never match).
   */
  origins: (name: string) =>
    z.string().transform((value, ctx) => {
      const out: string[] = [];
      for (const raw of value
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)) {
        try {
          out.push(new URL(raw).origin);
        } catch {
          ctx.addIssue({ code: "custom", message: `${name} has something that isn't a URL: ${raw}` });
        }
      }
      return out;
    }),
};

/**
 * For `.superRefine()`: in production, each of these variables must be set. Like every zod refinement it runs once the
 * variables themselves are valid, so these come after the other problems are fixed.
 * `Env.superRefine(requiredInProduction("DATABASE_URL", "AUTH_SECRET"))`
 */
export const requiredInProduction =
  <K extends string>(...keys: K[]) =>
  (env: { NODE_ENV?: string } & { [P in K]?: unknown }, ctx: z.RefinementCtx) => {
    if (env.NODE_ENV !== "production") return;
    for (const key of keys) {
      if (env[key] === undefined || env[key] === "") {
        ctx.addIssue({ code: "custom", path: [key], message: `${key} is required in production.` });
      }
    }
  };

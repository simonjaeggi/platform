import { z } from "@hono/zod-openapi";

// Pieces for request schemas that many apps need. Messages are the ones people see (the first becomes `error`), so
// each piece takes its own.

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Is "YYYY-MM-DD" a real calendar day (not 2026-02-30)? */
export function isDay(s: string): boolean {
  if (!DAY.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/** A real calendar day, "YYYY-MM-DD". */
export const day = (message = "Dates look like 2026-12-01.") =>
  z.string({ error: message }).refine(isDay, message).openapi({ format: "date", example: "2026-12-01" });

/** A day, or none: "" and null both clear it (become null). */
export const optDay = (message = "Dates look like 2026-12-01.") =>
  z.union([day(message), z.literal(""), z.null()], { error: message }).transform((v) => v || null);

/** "HH:MM", 00:00–23:59. */
export const time = (message = "That time doesn't exist.") =>
  z
    .string({ error: message })
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, message)
    .openapi({ example: "09:30" });

/** One line of text: spaces collapsed, trimmed, 1 to max characters. */
export const line = (max: number, empty: string, tooLong = `Keep it under ${max} characters.`) =>
  z
    .string({ error: empty })
    .transform((s) => s.replace(/\s+/g, " ").trim())
    .pipe(z.string().min(1, empty).max(max, tooLong));

/** Longer text (notes, Markdown): line ends normalised, trailing space dropped, at most max characters. */
export const text = (max: number, tooLong = `Keep it under ${max} characters.`) =>
  z
    .string()
    .transform((s) => s.replace(/\r\n?/g, "\n").trimEnd())
    .pipe(z.string().max(max, tooLong));

/** A random token from a link (invite, personal link): base64url. */
export const token = (message = "This link doesn't work.", { min = 16, max = 128 } = {}) =>
  z.string({ error: message }).regex(new RegExp(`^[A-Za-z0-9_-]{${min},${max}}$`), message);

/** A database id from a path or query: a positive 32-bit integer ("12" becomes 12). */
export const positiveId = (message = "Not found.") =>
  z.coerce
    .number({ error: message })
    .int(message)
    .positive(message)
    .max(2 ** 31 - 1, message);

/** Path params with one id, e.g. `/notes/{id}`: `request: { params: idParams("id", "No such note.") }`. */
export const idParams = <K extends string = "id">(name: K = "id" as K, message = "Not found.") =>
  z.object({ [name]: positiveId(message).openapi({ param: { name, in: "path" }, example: 1 }) } as {
    [P in K]: ReturnType<typeof positiveId>;
  });

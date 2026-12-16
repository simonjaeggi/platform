import { z } from "@hono/zod-openapi";

/**
 * The one error shape of every route, internal and public: `error` is a sentence written for people (pages show it as
 * is), `issues` lists each problem with where it is, for forms that mark the field.
 */
export const ErrorSchema = z
  .object({
    error: z.string().openapi({ example: "Give the note a title." }),
    issues: z.array(z.object({ path: z.array(z.union([z.string(), z.number()])), message: z.string() })).optional(),
  })
  .openapi("Error");

export type ErrorBody = z.infer<typeof ErrorSchema>;

type Issue = { readonly path: readonly PropertyKey[]; readonly message: string };

/** A zod error as an {@link ErrorBody}: the first issue's message becomes `error`. */
export function validationError(error: { readonly issues: readonly Issue[] }): ErrorBody {
  const issues = error.issues.map((i) => ({
    path: i.path.map((p) => (typeof p === "number" ? p : String(p))),
    message: i.message,
  }));
  return { error: issues[0]?.message ?? "Invalid input.", issues };
}

/** A JSON response for `createRoute({ responses })`. */
export const jsonContent = <T>(schema: T, description: string) => ({
  description,
  content: { "application/json": { schema } },
});

/** An error response for `createRoute({ responses })`, always in the {@link ErrorSchema} shape. */
export const errorResponse = (description: string) => jsonContent(ErrorSchema, description);

/** A required JSON request body for `createRoute({ request: { body } })`. */
export const jsonBody = <T>(schema: T, description?: string) => ({
  required: true,
  ...(description === undefined ? {} : { description }),
  content: { "application/json": { schema } },
});

# @bottomstearablesesameremover/api-kit

Building blocks for a Hono + `@hono/zod-openapi` API: every route validated with zod, one error shape, a public
versioned contract with its OpenAPI spec and docs.

```bash
pnpm add @bottomstearablesesameremover/api-kit hono @hono/zod-openapi zod
```

`hono`, `@hono/zod-openapi` and `zod` are peer dependencies: the app's own copies are used. That matters: names given
with `.openapi("Note")` live on the zod instance, so with two copies the spec loses its named schemas.

## Use

```ts
import {
  createApp,
  createPublicApi,
  createRouter,
  errorResponse,
  idParams,
  jsonBody,
  jsonContent,
} from "@bottomstearablesesameremover/api-kit";

type AppEnv = { Variables: { db: Db } };

// A feature's routes: invalid input is a 400 { error, issues } without any code in the handler.
const notes = createRouter<AppEnv>().openapi(
  createRoute({
    method: "post",
    path: "/notes",
    request: { body: jsonBody(NoteCreate) },
    responses: { 201: jsonContent(Note, "The new note."), 400: errorResponse("Invalid note.") },
  }),
  async (c) => c.json(await createNote(c.var.db, c.req.valid("json")), 201),
);

// The public contract: CORS (any origin, no credentials), spec at /api/v1/openapi.json, docs at /api/v1/docs.
const publicApi = createPublicApi<AppEnv>({ info: { title: "App API", version: "1.0.0" } });
export const v1 = publicApi.router.route("/", notesV1);
export const v1Spec = publicApi.spec; // for exporting openapi/v1.json

// The app: request ids, secure headers, JSON 404 under /api, JSON 500 on errors.
export const app = createApp<AppEnv>().route("/api/v1", v1).route("/api", notes);
```

## What's in it

| Export                                                                              | What it does                                                                                                                            |
| ----------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `createRouter()`                                                                    | `OpenAPIHono` that answers invalid input with `400 { error, issues }`                                                                   |
| `createApp(options?)`                                                               | Top-level app: `requestId`, `secureHeaders`, JSON 404 for unknown `/api` paths, JSON 500 (`HTTPException` keeps its status and message) |
| `createPublicApi(options)`                                                          | `{ router, spec }` for `/api/v1`: CORS, OpenAPI 3.1 spec, Scalar docs                                                                   |
| `ErrorSchema`, `errorResponse`, `jsonContent`, `jsonBody`, `validationError`        | The error shape and helpers for `createRoute`                                                                                           |
| `rateLimit`, `createFixedWindowLimiter`, `clientIp`                                 | In-memory fixed-window limits (429 + `Retry-After`), client IP from trusted places only                                                 |
| `readEnv`, `envVar`, `requiredInProduction`                                         | Environment checked at startup: empty values count as unset, every problem listed                                                       |
| `day`, `optDay`, `time`, `line`, `text`, `token`, `positiveId`, `idParams`, `isDay` | Request schema pieces; each takes the message people see                                                                                |

Rate limits count per server instance: on Vercel, pair them with a Firewall rule for anything security relevant.

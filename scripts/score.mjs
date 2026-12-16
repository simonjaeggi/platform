// Weighted decision matrix. Ratings 1–5 per metric; score = Σ(weight × rating) / 5 → 0–100.
const METRICS = [
  ["C", "Contract fit", 20],
  ["M", "Maturity & stability", 15],
  ["S", "Simplicity", 15],
  ["P", "Portability", 10],
  ["E", "Ecosystem & AI familiarity", 10],
  ["F", "Performance & scale", 10],
  ["D", "Developer experience", 10],
  ["X", "Fit with existing code", 5],
  ["$", "Cost", 5],
];
//            C  M  S  P  E  F  D  X  $
const LAYERS = {
  Runtime: {
    "Node 26 LTS": [3, 5, 4, 5, 5, 3, 3, 5, 5],
    Bun: [3, 3, 5, 4, 4, 5, 5, 3, 5],
    "Deno 2": [3, 4, 4, 3, 3, 4, 4, 2, 5],
  },
  "API framework": {
    Hono: [5, 4, 5, 5, 4, 5, 4, 4, 5],
    "Express 5": [2, 5, 4, 4, 5, 2, 3, 2, 5],
    Fastify: [4, 5, 3, 4, 4, 5, 3, 1, 5],
    NestJS: [3, 5, 2, 3, 4, 2, 3, 2, 5],
    Elysia: [4, 3, 4, 2, 2, 5, 4, 1, 5],
    "Next route handlers": [2, 4, 3, 2, 4, 3, 3, 4, 5],
  },
  "API contract style": {
    "REST + zod-openapi": [5, 4, 4, 5, 4, 4, 4, 5, 5],
    tRPC: [2, 5, 5, 3, 5, 4, 5, 1, 5],
    oRPC: [5, 3, 4, 5, 3, 4, 5, 2, 5],
    "ts-rest": [4, 3, 4, 5, 3, 4, 4, 2, 5],
    GraphQL: [2, 5, 2, 4, 5, 3, 3, 1, 5],
  },
  "Frontend framework": {
    "Next 16": [3, 4, 2, 3, 5, 4, 3, 4, 4],
    "Vite SPA + TanStack Router": [5, 4, 4, 5, 4, 4, 5, 4, 5],
    "React Router 7": [4, 4, 4, 4, 4, 4, 4, 3, 5],
    "TanStack Start": [4, 3, 3, 4, 3, 5, 4, 3, 5],
    SvelteKit: [3, 5, 4, 4, 3, 5, 5, 1, 5],
    Astro: [3, 5, 4, 5, 4, 3, 4, 2, 5],
  },
  "Database access": {
    Drizzle: [5, 4, 4, 5, 4, 5, 4, 4, 5],
    "Prisma 7": [4, 5, 4, 4, 5, 3, 5, 1, 5],
    Kysely: [4, 4, 4, 5, 3, 5, 3, 2, 5],
    "Raw SQL (postgres.js)": [2, 5, 3, 5, 4, 5, 2, 4, 5],
  },
  Validation: {
    "zod 4": [5, 5, 5, 5, 5, 4, 5, 5, 5],
    Valibot: [3, 4, 4, 5, 3, 5, 4, 1, 5],
    ArkType: [3, 3, 3, 5, 2, 5, 4, 1, 5],
    TypeBox: [4, 4, 3, 5, 3, 5, 3, 1, 5],
  },
  "Auth library": {
    "Better Auth": [5, 4, 4, 5, 4, 4, 4, 5, 5],
    "Auth.js": [3, 3, 3, 4, 4, 4, 3, 1, 5],
    Clerk: [3, 5, 5, 2, 4, 4, 5, 1, 2],
    "openid-client + own sessions": [4, 4, 2, 5, 3, 4, 2, 2, 5],
  },
  "Identity provider (SSO)": {
    ZITADEL: [5, 4, 4, 4, 3, 4, 4, 5, 4],
    Keycloak: [5, 5, 2, 5, 5, 4, 3, 2, 4],
    Authentik: [4, 4, 3, 5, 3, 4, 3, 1, 4],
    "None (Better Auth only)": [3, 3, 4, 5, 4, 4, 4, 3, 5],
  },
  "UI components": {
    "shadcn/ui (Radix)": [5, 5, 4, 5, 5, 5, 4, 5, 5],
    Mantine: [4, 5, 5, 3, 4, 4, 5, 1, 5],
    MUI: [3, 5, 3, 2, 5, 3, 4, 1, 4],
    HeroUI: [4, 3, 4, 3, 3, 4, 4, 1, 5],
    "React Aria Components": [4, 5, 2, 4, 3, 4, 3, 1, 5],
    "Chakra UI": [4, 3, 4, 3, 4, 3, 4, 1, 5],
  },
  Styling: {
    "Tailwind 4": [5, 5, 4, 5, 5, 5, 5, 5, 5],
    "CSS Modules": [4, 5, 5, 5, 4, 5, 3, 2, 5],
    "Panda CSS": [5, 3, 3, 4, 2, 5, 4, 1, 5],
    "vanilla-extract": [4, 4, 3, 4, 3, 5, 3, 1, 5],
  },
  "Client data": {
    "TanStack Query": [5, 5, 4, 5, 5, 5, 5, 5, 5],
    SWR: [4, 5, 5, 5, 4, 4, 3, 1, 5],
    "RTK Query": [3, 5, 2, 4, 4, 4, 3, 1, 5],
    "Own cache": [2, 2, 3, 5, 1, 3, 2, 3, 5],
  },
  Tests: {
    Vitest: [3, 5, 5, 5, 5, 4, 5, 4, 5],
    Jest: [3, 5, 3, 5, 5, 2, 3, 2, 5],
    "node:test": [3, 4, 4, 4, 3, 4, 3, 4, 5],
    "bun test": [3, 3, 5, 2, 3, 5, 4, 1, 5],
  },
  "Lint & format": {
    Biome: [3, 4, 5, 5, 4, 5, 5, 1, 5],
    "ESLint + Prettier": [3, 5, 2, 5, 5, 2, 4, 3, 5],
    "oxlint + oxfmt": [3, 3, 4, 5, 3, 5, 4, 2, 5],
  },
  "Package manager": {
    pnpm: [3, 5, 4, 5, 5, 4, 5, 2, 5],
    npm: [3, 5, 5, 5, 5, 2, 3, 5, 5],
    "bun install": [3, 4, 4, 4, 4, 5, 4, 1, 5],
    "Yarn 4": [3, 4, 3, 4, 3, 4, 4, 1, 5],
  },
  "Build orchestration (platform repo)": {
    "pnpm workspaces only": [3, 5, 5, 5, 4, 2, 3, 3, 5],
    Turborepo: [3, 5, 4, 4, 5, 5, 5, 3, 5],
    Nx: [3, 5, 2, 4, 4, 5, 4, 3, 5],
  },
  "App hosting": {
    Vercel: [3, 5, 5, 3, 5, 5, 5, 5, 3],
    "Cloudflare Workers": [3, 5, 3, 2, 4, 5, 4, 1, 5],
    "Fly.io / Railway": [3, 4, 3, 4, 3, 4, 3, 1, 4],
    "Self-hosted Docker": [3, 4, 2, 5, 4, 2, 2, 2, 5],
  },
  "Database hosting": {
    Neon: [3, 4, 5, 5, 5, 4, 5, 5, 5],
    Supabase: [3, 5, 4, 4, 5, 4, 4, 1, 4],
    "PlanetScale Postgres": [3, 3, 4, 5, 3, 5, 4, 1, 3],
    "Self-hosted Postgres": [3, 4, 2, 5, 4, 3, 2, 2, 5],
  },
};

const score = (r) => r.reduce((s, v, i) => s + METRICS[i][2] * v, 0) / 5;
let md = "";
const summary = [];
for (const [layer, opts] of Object.entries(LAYERS)) {
  const rows = Object.entries(opts)
    .map(([n, r]) => ({ n, r, s: score(r) }))
    .sort((a, b) => b.s - a.s);
  md += `### ${layer}\n\n| Option | ${METRICS.map((m) => m[0]).join(" | ")} | **Score** |\n|---|${METRICS.map(() => ":-:").join("|")}|:-:|\n`;
  for (const { n, r, s } of rows) md += `| ${n} | ${r.join(" | ")} | **${s.toFixed(0)}** |\n`;
  md += "\n";
  summary.push({ layer, win: rows[0].n, ws: rows[0].s, second: rows[1].n, ss: rows[1].s });
}
let sum = "| Layer | Winner | Score | Runner-up | Score | Margin |\n|---|---|:-:|---|:-:|:-:|\n";
for (const x of summary)
  sum += `| ${x.layer} | **${x.win}** | ${x.ws.toFixed(0)} | ${x.second} | ${x.ss.toFixed(0)} | ${(x.ws - x.ss).toFixed(0)} |\n`;

// Sensitivity: does the winner change when "Fit with existing code" is dropped (weight 0, renormalised)?
let sens = "";
for (const [layer, opts] of Object.entries(LAYERS)) {
  const s2 = (r) => r.reduce((s, v, i) => s + (i === 7 ? 0 : METRICS[i][2] * v), 0) / 5 / 0.95;
  const a = Object.entries(opts).sort((x, y) => score(y[1]) - score(x[1]))[0][0];
  const b = Object.entries(opts).sort((x, y) => s2(y[1]) - s2(x[1]))[0][0];
  if (a !== b) sens += `- ${layer}: ${a} → ${b}\n`;
}
console.log(`@@SUMMARY\n${sum}\n@@SENS\n${sens || "none\n"}\n@@TABLES\n${md}`);

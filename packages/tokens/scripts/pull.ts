// Pulls the palettes from Design and rewrites src/palettes.ts and palettes.css. Run from the repo root:
// `pnpm tokens:pull`, then add a changeset for the tokens package and commit.
import { writeFileSync } from "node:fs";
import { z } from "zod";
import { paletteCss } from "../src/css.ts";
import { type Palette, TOKENS } from "../src/types.ts";

const DESIGN = process.env.DESIGN_URL ?? "https://design.jaeggisimon.ch";
const hex = z.string().regex(/^#[0-9a-f]{6}$/i, "a colour like #1f1d26");
const TokensSchema = z.object(
  Object.fromEntries(TOKENS.map((t) => [t, hex])) as Record<(typeof TOKENS)[number], typeof hex>,
);
const PaletteSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]{1,40}$/),
  name: z.string().min(1),
  note: z.string(),
  version: z.number().int().positive(),
  light: TokensSchema,
  dark: TokensSchema,
});
const ListSchema = z.object({ palettes: z.array(PaletteSchema).min(1) });

const res = await fetch(`${DESIGN}/api/v1/palettes`);
if (!res.ok) throw new Error(`Design answered ${res.status}.`);
const parsed = ListSchema.safeParse(await res.json());
if (!parsed.success) throw new Error(`Design's palettes are invalid:\n${z.prettifyError(parsed.error)}`);
const palettes: Palette[] = parsed.data.palettes;

const root = new URL("..", import.meta.url);
writeFileSync(
  new URL("src/palettes.ts", root),
  `// Generated from Design by \`pnpm tokens:pull\`. Don't edit: change the palette in Design, then pull.
import type { Palette } from "./types.ts";

export const palettes: readonly Palette[] = ${JSON.stringify(palettes, null, 2)};
`,
);
writeFileSync(new URL("palettes.css", root), paletteCss(palettes));
console.log(`Pulled ${palettes.length} palettes: ${palettes.map((p) => `${p.id} v${p.version}`).join(", ")}.`);

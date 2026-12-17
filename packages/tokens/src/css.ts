import { cssVar, DEFAULT_PALETTE, type Mode, type Palette, TOKENS, type Tokens } from "./types.ts";

const declarations = (tokens: Tokens, mode: Mode) =>
  `${TOKENS.map((t) => `${cssVar(t)}:${tokens[t]};`).join("")}color-scheme:${mode};`;

/**
 * The stylesheet: one rule per palette and mode, selected by `data-palette` and `data-mode` on <html> (the same rules
 * Design serves). Without those attributes the default palette applies, following the system's light or dark setting.
 */
export function paletteCss(palettes: readonly Palette[], defaultPalette = DEFAULT_PALETTE): string {
  const fallback = palettes.find((p) => p.id === defaultPalette);
  if (!fallback) throw new Error(`No palette "${defaultPalette}".`);
  return [
    "/* Generated from Design by `pnpm tokens:pull`. Don't edit: change the palette in Design, then pull. */",
    "/* Set data-palette and data-mode (light|dark) on <html>; without them: the default palette, following the system. */",
    `:root{${declarations(fallback.light, "light")}}`,
    `@media (prefers-color-scheme: dark){:root:not([data-mode="light"]){${declarations(fallback.dark, "dark")}}}`,
    `:root[data-mode="dark"]{${declarations(fallback.dark, "dark")}}`,
    ...palettes.flatMap((p) =>
      (["light", "dark"] as const).map(
        (mode) => `:root[data-palette="${p.id}"][data-mode="${mode}"]{${declarations(p[mode], mode)}}`,
      ),
    ),
    "",
  ].join("\n");
}

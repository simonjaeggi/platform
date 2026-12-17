import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { cssVar, DEFAULT_PALETTE, paletteCss, palettes, TOKENS, themeScript } from "../src/index.ts";

describe("palettes", () => {
  it("has the default palette and every token in both modes", () => {
    expect(palettes.map((p) => p.id)).toContain(DEFAULT_PALETTE);
    for (const p of palettes)
      for (const mode of ["light", "dark"] as const) expect(Object.keys(p[mode]).sort()).toEqual([...TOKENS].sort());
  });

  it("names CSS variables like Design", () => {
    expect(cssVar("bg")).toBe("--bg");
    expect(cssVar("onPurple")).toBe("--on-purple");
  });

  it("ships the stylesheet the data generates (run `pnpm tokens:pull` to refresh both)", () => {
    expect(readFileSync(new URL("../palettes.css", import.meta.url), "utf8")).toBe(paletteCss(palettes));
  });

  it("has a Tailwind colour for every token", () => {
    const tailwind = readFileSync(new URL("../tailwind.css", import.meta.url), "utf8");
    for (const t of TOKENS) expect(tailwind).toContain(`--color-${cssVar(t).slice(2)}: var(${cssVar(t)});`);
  });

  it("defines the font stacks and the radius scale", () => {
    const tailwind = readFileSync(new URL("../tailwind.css", import.meta.url), "utf8");
    expect(tailwind).toMatch(/--font-sans:[^;]*sans-serif/);
    expect(tailwind).toMatch(/--font-mono:[^;]*monospace;/);
    expect(tailwind).toContain("--radius: 0.625rem;");
    for (const size of ["sm", "md", "lg", "xl"]) expect(tailwind).toContain(`--radius-${size}:`);
  });

  it("maps every shadcn colour onto a palette variable", () => {
    const shadcn = readFileSync(new URL("../shadcn.css", import.meta.url), "utf8");
    const palette = new Set<string>(TOKENS.map((t) => cssVar(t)));
    const own = new Set([...shadcn.matchAll(/^\s+(--[a-z0-9-]+):/gm)].map((m) => m[1]));
    for (const [, name, value] of shadcn.matchAll(/^\s+(--[a-z0-9-]+): var\((--[a-z0-9-]+)\);$/gm))
      expect(palette.has(value as string) || own.has(value as string), `${name} → ${value}`).toBe(true);
    for (const name of ["--background", "--foreground", "--primary", "--destructive", "--border", "--ring"])
      expect(own.has(name)).toBe(true);
  });

  it("writes a rule per palette and mode, and the default without attributes", () => {
    const css = paletteCss(palettes);
    const tasks = palettes.find((p) => p.id === "tasks");
    expect(css).toContain(`:root{--bg:${tasks?.light.bg};`);
    expect(css).toContain(`:root[data-mode="dark"]{--bg:${tasks?.dark.bg};`);
    expect(css).toContain('@media (prefers-color-scheme: dark){:root:not([data-mode="light"])');
    for (const p of palettes) {
      expect(css).toContain(`:root[data-palette="${p.id}"][data-mode="light"]{--bg:${p.light.bg};`);
      expect(css).toContain(`:root[data-palette="${p.id}"][data-mode="dark"]{--bg:${p.dark.bg};`);
    }
    expect(() => paletteCss(palettes, "nope")).toThrow('No palette "nope".');
  });
});

/** Runs the theme script against a minimal fake browser. */
function runTheme(stored: string | null, systemDark: boolean, storageKey = "app-theme") {
  const attrs: Record<string, string> = {};
  const store = new Map(stored === null ? [] : [[storageKey, stored]]);
  const meta = { content: "" };
  const window: Record<string, unknown> = {
    matchMedia: () => ({ matches: systemDark, addEventListener() {} }),
    addEventListener() {},
  };
  runInNewContext(themeScript({ storageKey }), {
    window,
    document: {
      documentElement: { setAttribute: (k: string, v: string) => (attrs[k] = v) },
      querySelector: () => meta,
      head: { appendChild() {} },
    },
    localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) },
    getComputedStyle: () => ({ getPropertyValue: () => " #faf9f7 " }),
  });
  return { attrs, store, meta, window: window as { __setTheme(n: object): void } };
}

describe("themeScript", () => {
  it("follows the system with the default palette when nothing is saved", () => {
    expect(runTheme(null, true).attrs).toEqual({ "data-mode": "dark", "data-palette": DEFAULT_PALETTE });
    expect(runTheme(null, false).attrs["data-mode"]).toBe("light");
  });

  it("applies and saves the choice, and sets the theme colour", () => {
    const t = runTheme(JSON.stringify({ mode: "light", palette: "nord" }), true);
    expect(t.attrs).toEqual({ "data-mode": "light", "data-palette": "nord" });
    expect(t.meta.content).toBe("#faf9f7");
    t.window.__setTheme({ mode: "dark", palette: "gruvbox" });
    expect(t.attrs).toEqual({ "data-mode": "dark", "data-palette": "gruvbox" });
    expect(JSON.parse(t.store.get("app-theme") ?? "")).toEqual({ mode: "dark", palette: "gruvbox" });
  });

  it("ignores broken or hostile saved values", () => {
    expect(runTheme("{nope", false).attrs["data-palette"]).toBe(DEFAULT_PALETTE);
    expect(runTheme(JSON.stringify({ palette: '"><script>' }), false).attrs["data-palette"]).toBe(DEFAULT_PALETTE);
  });

  it("can't be broken out of its <script> element", () => {
    expect(themeScript({ storageKey: "</script><script>alert(1)" })).not.toContain("</script>");
  });
});

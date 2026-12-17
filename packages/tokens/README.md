# @bottomstearablesesameremover/tokens

The shared colour palettes, from Design, for every app: CSS variables in light and dark, Tailwind classes for them, the
values as data, and a script that applies the user's choice before the first paint.

```bash
pnpm add -D @bottomstearablesesameremover/tokens
```

## Use

```css
@import "tailwindcss";
@import "@bottomstearablesesameremover/tokens/palettes.css";
@import "@bottomstearablesesameremover/tokens/tailwind.css";
```

Then use `bg-bg`, `text-ink`, `text-muted`, `text-faint`, `border-line`, `bg-hover`, `bg-field`, `text-red`,
`bg-purple`, `text-on-purple`, `text-green`, `bg-amber`, `text-on-amber`, … never hex colours. Amber means "coming up
soon", red "now or late".

`tailwind.css` also sets the shared type and shape: system font stacks for `font-sans` and `font-mono` (nothing to
download) and the radius scale (`rounded-sm` … `rounded-xl`) from one `--radius` (0.625rem). Override them after the
import for an app with its own look: `@theme { --font-sans: "Geist Variable", sans-serif; }`, `:root { --radius: 0.75rem; }`.

`<html data-palette="navy" data-mode="dark">` picks a palette and mode. Without the attributes the default palette
(`tasks`) applies, following the system's light or dark setting. To remember the user's choice, put the theme script
first in `<head>`, e.g. with Vite:

```ts
import { themeScript } from "@bottomstearablesesameremover/tokens";

const theme = (): Plugin => ({
  name: "theme-script",
  transformIndexHtml: () => [
    { tag: "script", children: themeScript({ storageKey: "my-app-theme" }), injectTo: "head-prepend" },
  ],
});
```

A settings page calls `window.__setTheme({ mode: "system" | "light" | "dark", palette })` and lists `palettes`
(`id`, `name`, `note`, `light`, `dark`) for its swatches. The choice stays in that browser.

## With shadcn/ui

shadcn components stay copied in each app (`pnpm dlx shadcn@latest add button`). `shadcn.css` gives them the palette:

```css
@import "tailwindcss";
@import "tw-animate-css";
@import "@bottomstearablesesameremover/tokens/palettes.css";
@import "@bottomstearablesesameremover/tokens/tailwind.css";
@import "@bottomstearablesesameremover/tokens/shadcn.css";
```

Ink is the primary colour; another look overrides shadcn's names after the import
(`:root { --primary: var(--purple); --primary-foreground: var(--on-purple); --ring: var(--purple); }`). With this file
`muted` is shadcn's muted background, so grey text is `text-muted-foreground`. `dark:` follows `data-mode`.

## Changing colours

Colours are edited in Design (with its contrast checks), not here. This package holds a committed copy, so apps don't
depend on Design being up and a change arrives as a reviewed release:

```bash
pnpm tokens:pull   # in the platform repo: rewrites src/palettes.ts and palettes.css from Design
```

Then add a changeset for this package and commit; the release reaches apps through Renovate.

## Exports

| Export                                                       | What                                         |
| ------------------------------------------------------------ | -------------------------------------------- |
| `palettes.css`, `tailwind.css`                               | The stylesheet and its Tailwind classes      |
| `palettes`, `Palette`, `Tokens`, `TOKENS`, `DEFAULT_PALETTE` | The values as data                           |
| `themeScript`, `ThemeWindow`                                 | The saved choice, applied before first paint |
| `paletteCss`, `cssVar`                                       | The generator underneath                     |

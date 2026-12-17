/** The tokens every palette defines, in Design's order. */
export const TOKENS = [
  "bg",
  "ink",
  "muted",
  "faint",
  "line",
  "hover",
  "field",
  "red",
  "purple",
  "green",
  "amber",
  "onRed",
  "onPurple",
  "onAmber",
] as const;

export type Token = (typeof TOKENS)[number];
export type Tokens = Record<Token, string>;
export type Mode = "light" | "dark";

export interface Palette {
  id: string;
  name: string;
  note: string;
  /** Design's version of this palette when it was pulled. */
  version: number;
  light: Tokens;
  dark: Tokens;
}

/** The palette an app gets before the user picks one. */
export const DEFAULT_PALETTE = "tasks";

/** The CSS variable for a token: onRed → --on-red. */
export const cssVar = (token: Token): `--${string}` => `--${token.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`;

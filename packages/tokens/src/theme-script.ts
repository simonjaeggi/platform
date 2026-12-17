import { DEFAULT_PALETTE } from "./types.ts";

export interface ThemeScriptOptions {
  /** localStorage key for this app's choice, e.g. "tasks-theme". */
  storageKey: string;
  defaultPalette?: string;
}

/** JSON that is also safe inside a <script> element. */
const literal = (value: string) => JSON.stringify(value).replace(/</g, "\\u003c");

/**
 * A script for <head>, before the stylesheet's first paint: applies the saved palette and mode (no flash of the wrong
 * theme), follows the system while the mode is "system", keeps <meta name="theme-color"> on --bg, and exposes
 * `window.__getTheme()` and `window.__setTheme({ mode?, palette? })` for a settings page. The choice stays in this
 * browser only.
 */
export function themeScript({ storageKey, defaultPalette = DEFAULT_PALETTE }: ThemeScriptOptions): string {
  return `(function(){
var K=${literal(storageKey)},d=document.documentElement,s={};
try{s=JSON.parse(localStorage.getItem(K)||"{}")||{}}catch(e){}
var mode=["system","light","dark"].indexOf(s.mode)>=0?s.mode:"system";
var ok=function(p){return typeof p==="string"&&/^[a-z0-9-]{1,40}$/.test(p)};
var pal=ok(s.palette)?s.palette:${literal(defaultPalette)};
var mq=window.matchMedia("(prefers-color-scheme: dark)");
function tint(){var m=document.querySelector('meta[name="theme-color"]');if(!m){m=document.createElement("meta");m.name="theme-color";document.head.appendChild(m)}
var bg=getComputedStyle(d).getPropertyValue("--bg").trim();if(bg)m.content=bg;}
function apply(){var dark=mode==="dark"||(mode==="system"&&mq.matches);
d.setAttribute("data-mode",dark?"dark":"light");d.setAttribute("data-palette",pal);tint();}
apply();
window.addEventListener("load",tint);
mq.addEventListener("change",function(){if(mode==="system")apply()});
window.__getTheme=function(){return{mode:mode,palette:pal}};
window.__setTheme=function(n){if(n.mode)mode=n.mode;if(ok(n.palette))pal=n.palette;
try{localStorage.setItem(K,JSON.stringify({mode:mode,palette:pal}))}catch(e){}apply()};
})();`;
}

/** What the theme script adds to window, for TypeScript in a settings page. */
export interface ThemeWindow {
  __getTheme?: () => { mode: "system" | "light" | "dark"; palette: string };
  __setTheme?: (next: { mode?: "system" | "light" | "dark"; palette?: string }) => void;
}

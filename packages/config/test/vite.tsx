// Type-checked with tsconfig.vite.json: DOM types, JSX, bundler resolution.
import { half } from "./util.ts";

export const width = (el: HTMLElement): number => half(el.clientWidth);

declare global {
  namespace JSX {
    interface IntrinsicElements {
      div: { children?: unknown };
    }
  }
}
export const box = () => <div>{width(document.body)}</div>;

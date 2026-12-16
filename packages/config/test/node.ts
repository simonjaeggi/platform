// Type-checked with tsconfig.node.json: proves the settings parse under the pinned TypeScript and catch what they should.
import { readFileSync } from "node:fs";
import { half } from "./util.ts";

const list: number[] = [1, 2, 3];
// noUncheckedIndexedAccess: an index read may be undefined
const first: number | undefined = list[0];
// @ts-expect-error: without a check, it isn't a number
const unchecked: number = list[1];

export const out = { first, unchecked, half: half(4), size: readFileSync.length };

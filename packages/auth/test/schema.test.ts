import { getSchema } from "better-auth/db";
import { emailOTP, genericOAuth } from "better-auth/plugins";
import { getTableConfig } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import { authSchema } from "../src/index.ts";

describe("authSchema", () => {
  it("has exactly Better Auth's tables and columns for our plugins", () => {
    const expected = getSchema({
      plugins: [
        emailOTP({ sendVerificationOTP: async () => {} }),
        genericOAuth({
          config: [{ providerId: "zitadel", clientId: "a", clientSecret: "b", discoveryUrl: "http://x" }],
        }),
      ],
    });
    for (const [table, def] of Object.entries(expected)) {
      const ours = getTableConfig(authSchema[table as keyof typeof authSchema]);
      const columns = Object.fromEntries(ours.columns.map((c) => [c.name, c]));
      const fields = Object.entries(def.fields).map(([key, f]) => [f.fieldName ?? key, f] as const);
      expect(Object.keys(columns).sort(), table).toEqual(["id", ...fields.map(([n]) => n)].sort());
      for (const [name, f] of fields) {
        expect(columns[name]?.notNull, `${table}.${name} required`).toBe(!!f.required);
        expect(columns[name]?.isUnique, `${table}.${name} unique`).toBe(!!f.unique);
      }
    }
  });
});

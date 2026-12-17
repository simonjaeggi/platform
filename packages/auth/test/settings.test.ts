import { describe, expect, it } from "vitest";
import {
  hasRole,
  introspectedSubject,
  oidcSettings,
  profileToUser,
  signInBaseURL,
  signInMethods,
  trustedOrigins,
  ZITADEL_ROLES_CLAIM,
} from "../src/index.ts";

const provider = { OIDC_ISSUER: "https://id.example.com/", OIDC_CLIENT_ID: "app", OIDC_CLIENT_SECRET: "s3cret" };

describe("settings", () => {
  it("needs issuer, client id and secret for single sign-on", () => {
    expect(oidcSettings({})).toBeNull();
    expect(oidcSettings({ ...provider, OIDC_CLIENT_SECRET: "" })).toBeNull();
    expect(oidcSettings(provider)).toEqual({
      issuer: "https://id.example.com",
      clientId: "app",
      clientSecret: "s3cret",
      name: "ZITADEL",
      scopes: ["openid", "profile", "email"],
    });
  });

  it("asks for the roles when a role is required", () => {
    expect(oidcSettings(provider, { requiredRole: "tasks" })).toMatchObject({
      role: { name: "tasks", claim: ZITADEL_ROLES_CLAIM },
      scopes: ["openid", "profile", "email", ZITADEL_ROLES_CLAIM],
    });
    expect(oidcSettings({ ...provider, OIDC_ROLE: "x", OIDC_ROLES_CLAIM: "groups", OIDC_SCOPES: "" })).toMatchObject({
      role: { name: "x", claim: "groups" },
      scopes: ["openid", "profile", "email"],
    });
  });

  it("offers emailed codes only in development without a provider", () => {
    expect(signInMethods({})).toEqual({ sso: false, emailCode: true });
    expect(signInMethods({ NODE_ENV: "production" })).toEqual({ sso: false, emailCode: false });
    expect(signInMethods(provider)).toEqual({ sso: true, emailCode: false });
  });

  it("finds this deployment's address", () => {
    expect(signInBaseURL({ BETTER_AUTH_URL: "https://app.example.com/" })).toBe("https://app.example.com");
    expect(
      signInBaseURL({ VERCEL_ENV: "production", VERCEL_PROJECT_PRODUCTION_URL: "app.ch", VERCEL_URL: "x.vercel.app" }),
    ).toBe("https://app.ch");
    expect(
      signInBaseURL({ VERCEL_ENV: "preview", VERCEL_BRANCH_URL: "b.vercel.app", VERCEL_URL: "x.vercel.app" }),
    ).toBe("https://b.vercel.app");
    expect(signInBaseURL({ PORT: "4000" })).toBe("http://localhost:4000");
    expect(trustedOrigins({ VERCEL_URL: "x.vercel.app" })).toEqual(["https://x.vercel.app"]);
  });
});

describe("profiles and roles", () => {
  it("maps the provider's profile; email verified only when said so", () => {
    expect(
      profileToUser({ given_name: "Ann", family_name: "Lee", email: " Ann@X.ch ", email_verified: "true" }),
    ).toEqual({
      name: "Ann Lee",
      email: "ann@x.ch",
      emailVerified: true,
      image: undefined,
    });
    expect(profileToUser({ preferred_username: "ann", email: "a@x.ch" }).emailVerified).toBe(false);
  });

  it("reads roles as a map, a list or one name", () => {
    expect(hasRole({ r: { tasks: { org: "x" } } }, "tasks", "r")).toBe(true);
    expect(hasRole({ r: ["a", "tasks"] }, "tasks", "r")).toBe(true);
    expect(hasRole({ r: "tasks" }, "tasks", "r")).toBe(true);
    expect(hasRole({ r: { other: {} } }, "tasks", "r")).toBe(false);
    expect(hasRole({}, "tasks", "r")).toBe(false);
  });

  it("accepts only active tokens for this audience", () => {
    const now = 1_000_000_000_000;
    const ok = { active: true, sub: "u1", aud: ["123", "app"], exp: now / 1000 + 60 };
    expect(introspectedSubject(ok, "123", now)).toBe("u1");
    expect(introspectedSubject({ ...ok, aud: "123" }, "123", now)).toBe("u1");
    expect(introspectedSubject({ ...ok, aud: ["other"] }, "123", now)).toBeNull();
    expect(introspectedSubject({ ...ok, active: false }, "123", now)).toBeNull();
    expect(introspectedSubject({ ...ok, exp: now / 1000 - 1 }, "123", now)).toBeNull();
    expect(introspectedSubject(null, "123", now)).toBeNull();
  });
});

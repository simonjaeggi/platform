import { z } from "zod";
import { issuerUrl } from "./settings.ts";

// The provider's addresses, from its discovery document (OpenID Connect Discovery). Fetched once per issuer and
// instance; a failure is tried again next time.

const DiscoverySchema = z.object({
  userinfo_endpoint: z.url(),
  introspection_endpoint: z.url().optional(),
  end_session_endpoint: z.url().optional(),
});
export type Discovery = z.infer<typeof DiscoverySchema>;

const cache = new Map<string, Promise<Discovery | null>>();

export function discover(issuer: string): Promise<Discovery | null> {
  const url = issuerUrl(issuer);
  let hit = cache.get(url);
  if (!hit) {
    hit = fetch(`${url}/.well-known/openid-configuration`, { signal: AbortSignal.timeout(10_000) })
      .then((r) => r.json())
      .then((d) => DiscoverySchema.parse(d))
      .catch(() => {
        cache.delete(url);
        return null;
      });
    cache.set(url, hit);
  }
  return hit;
}

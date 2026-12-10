/**
 * Limite de débit en mémoire, par adresse IP. Elle ne vit que dans une
 * instance de fonction : c'est un garde-fou d'appoint. La vraie limite est la
 * règle Vercel Firewall décrite dans docs/ASSISTANT.md, appliquée avant même
 * que la fonction ne démarre.
 */
export type RateLimiter = (
  key: string,
  now?: number,
) => {
  allowed: boolean;
  retryAfterSeconds: number;
};

export function createRateLimiter({
  limit,
  windowMs,
  maxKeys = 5000,
}: {
  limit: number;
  windowMs: number;
  maxKeys?: number;
}): RateLimiter {
  const hits = new Map<string, number[]>();

  return (key, now = Date.now()) => {
    const since = now - windowMs;
    const recent = (hits.get(key) ?? []).filter((time) => time > since);
    if (recent.length >= limit) {
      hits.set(key, recent);
      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil((recent[0] - since) / 1000)),
      };
    }
    recent.push(now);
    hits.delete(key);
    hits.set(key, recent);
    // Les clés sont rangées par dernier passage : on oublie les plus anciennes.
    while (hits.size > maxKeys) {
      const oldest = hits.keys().next().value;
      if (oldest === undefined) break;
      hits.delete(oldest);
    }
    return { allowed: true, retryAfterSeconds: 0 };
  };
}

/** L'adresse du visiteur, telle que la transmet le proxy de Vercel. */
export function clientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || headers.get("x-real-ip")?.trim() || "unknown";
}

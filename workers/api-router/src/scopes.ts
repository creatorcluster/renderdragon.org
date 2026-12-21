const PARTNER_READ_PREFIXES = ["/all", "/categories", "/category", "/mcicons", "/fonts", "/music_moods"];
const SUPPORTED_SCOPES = new Set(["assets:read"]);

const isPartnerReadPath = (pathname: string): boolean =>
  PARTNER_READ_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));

export type ScopeDecision = { ok: true } | { ok: false; reason: string };

const stringScopes = (value: unknown[]): string[] => {
  const scopes = value.filter((scope: unknown): scope is string => typeof scope === "string");
  return scopes.length === value.length ? scopes : [];
};

/** Preserve legacy NULL as internal-only; every other invalid value becomes an empty scope set. */
export function normalizeScopes(value: unknown): string[] | null {
  if (value === null) return null;
  if (Array.isArray(value)) return stringScopes(value);
  if (typeof value !== "string" || value.length === 0) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? stringScopes(parsed) : [];
  } catch {
    return [];
  }
}

export function authorizeScopes(scopes: string[] | null, method: string, pathname: string): ScopeDecision {
  // NULL is reserved for legacy internal rows created before scopes existed.
  // Explicitly empty, missing, or malformed scopes fail closed.
  if (scopes === null || scopes.includes("*")) return { ok: true };
  if (scopes.length === 0) return { ok: false, reason: "no_scopes" };
  if (scopes.some((scope) => !SUPPORTED_SCOPES.has(scope))) {
    return { ok: false, reason: "unknown_scope" };
  }
  if (method !== "GET" && method !== "HEAD") {
    return { ok: false, reason: "read_only_scope" };
  }
  if (!isPartnerReadPath(pathname)) {
    return { ok: false, reason: "path_not_allowed" };
  }
  return { ok: true };
}

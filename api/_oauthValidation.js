// Pure validation helpers for the server-controlled OAuth consent flow.

export const KNOWN_PERMISSIONS = ['profile', 'email', 'favourites:read'];

const SCOPE_REQUIRED_PERMISSION = {
  openid: null,
  profile: 'profile',
  email: 'email',
};

export function asRecord(value) {
  return typeof value === 'object' && value !== null ? value : {};
}

export function pickString(record, ...keys) {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.length > 0) return value;
  }
  return null;
}

export function normalizeAuthorization(authorizationId, data) {
  const root = asRecord(data);
  const client = asRecord(root.client ?? root.oauth_client);
  const scope = pickString(root, 'scope', 'scopes');
  const user = asRecord(root.user);
  return {
    authorizationId,
    responseAuthorizationId: pickString(root, 'authorization_id'),
    clientId: pickString(client, 'client_id', 'clientId', 'id') ?? pickString(root, 'client_id'),
    clientName: pickString(client, 'name', 'client_name') ?? 'A partner application',
    clientLogoUrl: pickString(client, 'logo_uri', 'logo_url', 'logo'),
    redirectUri: pickString(client, 'redirect_uri', 'redirectUri') ?? pickString(root, 'redirect_uri'),
    redirectUrl: pickString(root, 'redirect_url', 'redirectUrl'),
    scopes: scope ? scope.split(/\s+/).filter(Boolean) : [],
    userId: pickString(user, 'id') ?? pickString(root, 'user_id'),
  };
}

export function pickRedirectUrl(data) {
  return pickString(asRecord(data), 'redirect_url', 'redirectUrl', 'url', 'redirect_to');
}

/** Canonical origin+pathname for an HTTP(S) redirect, or null when unsafe. */
export function normalizeRedirectBase(rawUrl) {
  if (typeof rawUrl !== 'string' || rawUrl.length === 0 || rawUrl.length > 2048) return null;
  // Reject parser-repaired malformed URLs, controls and backslash confusion.
  if (/[\\\u0000-\u0020\u007f]/.test(rawUrl) || !/^https?:\/\/[^\s/\\?#]/i.test(rawUrl)) {
    return null;
  }
  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    return null;
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || !url.hostname || url.hash) {
    return null;
  }
  return url.origin + url.pathname;
}

function normalizeRegisteredRedirect(rawUrl) {
  const base = normalizeRedirectBase(rawUrl);
  if (!base) return null;
  try {
    const parsed = new URL(rawUrl);
    // Fixed query strings are not silently discarded during allowlist matching.
    if (parsed.search || parsed.hash) return null;
  } catch {
    return null;
  }
  return base;
}

/** Exact registered origin+pathname; Supabase may append code/state query params. */
export function isRedirectAllowed(candidate, allowlist) {
  const base = normalizeRedirectBase(candidate);
  if (!base || !Array.isArray(allowlist)) return false;
  return allowlist.some((registered) => normalizeRegisteredRedirect(registered) === base);
}

export function scopesAllowedByPermissions(scopes, permissions) {
  const granted = new Set(Array.isArray(permissions) ? permissions : []);
  for (const scope of Array.isArray(scopes) ? scopes : []) {
    if (!Object.prototype.hasOwnProperty.call(SCOPE_REQUIRED_PERMISSION, scope)) {
      return { ok: false, reason: `Unsupported scope "${scope}".` };
    }
    const required = SCOPE_REQUIRED_PERMISSION[scope];
    if (required && !granted.has(required)) {
      return {
        ok: false,
        reason: `Scope "${scope}" requires the "${required}" permission, which this app is not registered for.`,
      };
    }
  }
  return { ok: true };
}

export function sanitizeGrantedPermissions(permissions) {
  const granted = [];
  for (const permission of Array.isArray(permissions) ? permissions : []) {
    if (KNOWN_PERMISSIONS.includes(permission) && !granted.includes(permission)) granted.push(permission);
  }
  if (!granted.includes('profile')) granted.unshift('profile');
  return granted;
}

export function getHeader(req, name) {
  const headers = req?.headers;
  if (!headers) return undefined;
  if (typeof headers.get === 'function') return headers.get(name) ?? undefined;
  const lower = name.toLowerCase();
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() === lower) return headers[key];
  }
  return undefined;
}

export async function readJsonBody(req) {
  if (!req) return {};
  const body = req.body;
  if (body && typeof body === 'object' && typeof body.getReader !== 'function') return body;
  if (typeof req.json === 'function') {
    try {
      return (await req.json()) ?? {};
    } catch {
      return {};
    }
  }
  if (typeof body === 'string') {
    try {
      return JSON.parse(body);
    } catch {
      return {};
    }
  }
  return {};
}

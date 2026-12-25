import dns from 'node:dns/promises';
import net from 'node:net';
import { isAllowedOrigin } from '../lib/cors.js';

// ---------------------------------------------------------------------------
// Minecraft server status lookup for the UI generator's server-list scene.
//
// The browser can't speak the Minecraft status protocol directly, so this
// handler resolves an address through mcstatus.io (with mcsrvstat.us as a
// fallback), measures latency to the game server, and returns one normalized
// payload: icon, MOTD lines, player counts, version and ping bars.
// ---------------------------------------------------------------------------

const UPSTREAM_TIMEOUT_MS = 6_000;
const FALLBACK_TIMEOUT_MS = 5_000;
const PING_TIMEOUT_MS = 2_500;
const CACHE_MS = 15_000;
const MAX_CACHE_ENTRIES = 100;
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 30;
const USER_AGENT = 'renderdragon-ui-generator/1.0';

const cache = new Map();
const rateLimitBuckets = new Map();

function getHeader(request, name) {
  const headers = request.headers;
  if (!headers) return null;
  if (typeof headers.get === 'function') return headers.get(name);
  const lower = name.toLowerCase();
  return headers[lower] ?? headers[name] ?? null;
}

function corsHeaders(request) {
  const origin = getHeader(request, 'origin');
  const headers = {
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    Vary: 'Origin',
  };
  if (origin && isAllowedOrigin(origin)) headers['Access-Control-Allow-Origin'] = origin;
  return headers;
}

function json(data, status, headers) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...headers, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

/**
 * Accepts plain addresses (play.example.com, play.example.com:25565) and
 * pasted URLs (minecraft://..., https://...). Returns a normalized address or
 * null when it isn't a plausible host[:port].
 */
export function normalizeAddress(raw) {
  if (typeof raw !== 'string') return null;
  let value = raw.trim();
  if (!value || value.length > 255) return null;
  value = value.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '');
  value = value.split(/[/?#]/)[0];
  if (!value || /\s/.test(value)) return null;

  const ipv6 = value.match(/^\[([0-9a-fA-F:]+)\](?::(\d{1,5}))?$/);
  if (ipv6) {
    if (net.isIP(ipv6[1]) !== 6) return null;
    const port = ipv6[2] === undefined ? 25565 : Number(ipv6[2]);
    if (!Number.isInteger(port) || port < 1 || port > 65535) return null;
    return value.toLowerCase();
  }

  if (!/^[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?(?::\d{1,5})?$/.test(value)) return null;
  const portMatch = value.match(/:(\d{1,5})$/);
  if (portMatch) {
    const port = Number(portMatch[1]);
    if (!Number.isInteger(port) || port < 1 || port > 65535) return null;
  }
  return value.toLowerCase();
}

function splitAddress(address) {
  const ipv6 = address.match(/^\[([0-9a-fA-F:]+)\](?::(\d{1,5}))?$/);
  if (ipv6) {
    return { host: ipv6[1], port: ipv6[2] === undefined ? 25565 : Number(ipv6[2]), hasPort: ipv6[2] !== undefined };
  }
  const index = address.lastIndexOf(':');
  if (index > 0) {
    const port = Number(address.slice(index + 1));
    if (Number.isInteger(port) && port > 0 && port <= 65535) {
      return { host: address.slice(0, index), port, hasPort: true };
    }
  }
  return { host: address, port: 25565, hasPort: false };
}

function encodeVarInt(value) {
  let remaining = value >>> 0;
  const bytes = [];
  do {
    let byte = remaining & 0x7f;
    remaining >>>= 7;
    if (remaining !== 0) byte |= 0x80;
    bytes.push(byte);
  } while (remaining !== 0);
  return Buffer.from(bytes);
}

function encodeString(value) {
  const payload = Buffer.from(value, 'utf8');
  return Buffer.concat([encodeVarInt(payload.length), payload]);
}

function parseIPv4(address) {
  if (typeof address !== 'string') return null;
  const parts = address.split('.');
  if (parts.length !== 4) return null;
  const octets = [];
  for (const part of parts) {
    if (!/^(?:0|[1-9]\d{0,2})$/.test(part)) return null;
    const value = Number(part);
    if (value > 255) return null;
    octets.push(value);
  }
  return octets;
}

function parseIPv6(address) {
  if (typeof address !== 'string') return null;
  let value = address.toLowerCase();
  const zoneIndex = value.indexOf('%');
  if (zoneIndex !== -1) value = value.slice(0, zoneIndex);
  if (!value.includes(':')) return null;

  // Fold an embedded IPv4 tail into the last two hextets.
  const lastColon = value.lastIndexOf(':');
  const tail = value.slice(lastColon + 1);
  if (tail.includes('.')) {
    const ipv4 = parseIPv4(tail);
    if (!ipv4) return null;
    const hi = ((ipv4[0] << 8) | ipv4[1]).toString(16);
    const lo = ((ipv4[2] << 8) | ipv4[3]).toString(16);
    value = `${value.slice(0, lastColon + 1)}${hi}:${lo}`;
  }

  const halves = value.split('::');
  if (halves.length > 2) return null;
  let groups;
  if (halves.length === 2) {
    const left = halves[0] ? halves[0].split(':') : [];
    const right = halves[1] ? halves[1].split(':') : [];
    if (left.length + right.length > 7) return null;
    groups = [...left, ...Array(8 - left.length - right.length).fill('0'), ...right];
  } else {
    groups = value.split(':');
    if (groups.length !== 8) return null;
  }

  const hextets = [];
  for (const group of groups) {
    if (!/^[0-9a-f]{1,4}$/.test(group)) return null;
    hextets.push(parseInt(group, 16));
  }
  return hextets;
}

function isPrivateIPv4([a, b, c]) {
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 0 && (c === 0 || c === 2)) ||
    (a === 192 && b === 88 && c === 99) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19)) ||
    (a === 198 && b === 51 && c === 100) ||
    (a === 203 && b === 0 && c === 113) ||
    a >= 224
  );
}

function ipv4FromHextets(hi, lo) {
  return [hi >> 8, hi & 0xff, lo >> 8, lo & 0xff];
}

function isPrivateIPv6(hextets) {
  const [g0, g1, g2, g3, g4, g5, g6, g7] = hextets;
  const zeroPrefix5 = g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0;

  // Unspecified (::), loopback (::1), and deprecated IPv4-compatible (::/96).
  if (zeroPrefix5 && g5 === 0) return true;
  // IPv4-mapped (::ffff:0:0/96).
  if (zeroPrefix5 && g5 === 0xffff) return isPrivateIPv4(ipv4FromHextets(g6, g7));
  // IPv4-translated (::ffff:0:0:0/96).
  if (g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0xffff && g5 === 0) {
    return isPrivateIPv4(ipv4FromHextets(g6, g7));
  }
  // NAT64 well-known prefix (64:ff9b::/96) can translate to private IPv4.
  if (g0 === 0x0064 && g1 === 0xff9b && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0) {
    return isPrivateIPv4(ipv4FromHextets(g6, g7));
  }
  // 6to4 (2002::/16) and Teredo (2001::/32) can tunnel to internal IPv4.
  if (g0 === 0x2002) return true;
  if (g0 === 0x2001 && g1 === 0x0000) return true;
  // Documentation (2001:db8::/32), benchmarking (2001:2::/48), ORCHID(v2).
  if (g0 === 0x2001 && (g1 === 0x0db8 || g1 === 0x0002 || (g1 & 0xfff0) === 0x0010 || (g1 & 0xfff0) === 0x0020)) {
    return true;
  }
  // Discard prefix (100::/64).
  if (g0 === 0x0100 && g1 === 0 && g2 === 0 && g3 === 0) return true;
  // Unique local (fc00::/7), link-local (fe80::/10), site-local (fec0::/10).
  if ((g0 & 0xfe00) === 0xfc00) return true;
  if ((g0 & 0xffc0) === 0xfe80 || (g0 & 0xffc0) === 0xfec0) return true;
  // Multicast (ff00::/8).
  if ((g0 & 0xff00) === 0xff00) return true;
  // Only global unicast (2000::/3) is allowed.
  return (g0 & 0xe000) !== 0x2000;
}

export function isPrivateAddress(address) {
  const version = net.isIP(address);
  if (version === 4) {
    const octets = parseIPv4(address);
    return octets ? isPrivateIPv4(octets) : true;
  }
  if (version === 6) {
    const hextets = parseIPv6(address);
    return hextets ? isPrivateIPv6(hextets) : true;
  }
  return false;
}

function isLocalHostname(host) {
  const lower = host.toLowerCase().replace(/\.$/, '');
  return (
    lower === 'localhost' ||
    lower.endsWith('.localhost') ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal') ||
    lower.endsWith('.home.arpa')
  );
}

function buildStatusRequest(host, port) {
  const handshake = Buffer.concat([
    encodeVarInt(0),
    encodeVarInt(769),
    encodeString(host),
    Buffer.from([(port >> 8) & 0xff, port & 0xff]),
    encodeVarInt(1),
  ]);
  return Buffer.concat([
    encodeVarInt(handshake.length),
    handshake,
    encodeVarInt(1),
    encodeVarInt(0),
  ]);
}

async function resolvePublicAddress(host) {
  if (net.isIP(host)) {
    return isPrivateAddress(host) ? null : host;
  }
  try {
    const resolved = await dns.lookup(host, { all: true, verbatim: true });
    if (resolved.length === 0) return null;
    // Reject the hostname if any answer points at a non-public range.
    if (resolved.some((entry) => isPrivateAddress(entry.address))) return null;
    const chosen = resolved.find((entry) => entry.family === 4) ?? resolved[0];
    if (!chosen || isPrivateAddress(chosen.address)) return null;
    return chosen.address;
  } catch {
    return null;
  }
}

function getClientIp(request) {
  const forwarded = getHeader(request, 'x-forwarded-for');
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  const realIp = getHeader(request, 'x-real-ip');
  if (typeof realIp === 'string' && realIp.trim()) return realIp.trim();
  return 'unknown';
}

function checkRateLimit(request, now) {
  const key = getClientIp(request);
  const bucket = rateLimitBuckets.get(key);
  if (!bucket || now - bucket.resetAt >= RATE_LIMIT_WINDOW_MS) {
    if (rateLimitBuckets.size >= 1000) {
      for (const [bucketKey, entry] of rateLimitBuckets) {
        if (now - entry.resetAt >= RATE_LIMIT_WINDOW_MS) rateLimitBuckets.delete(bucketKey);
      }
    }
    rateLimitBuckets.set(key, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return true;
  }
  if (bucket.count >= RATE_LIMIT_MAX_REQUESTS) return false;
  bucket.count += 1;
  return true;
}

/**
 * Measures a lightweight status-ping round trip straight to the game server.
 * Resolves SRV records when no explicit port was entered. Returns milliseconds
 * or null when the server can't be reached over TCP.
 */
async function measurePing(address) {
  const { host, port, hasPort } = splitAddress(address);
  let targetHost = host;
  let targetPort = port;

  if (!hasPort && !net.isIP(host)) {
    try {
      const records = await dns.resolveSrv(`_minecraft._tcp.${host}`);
      if (records.length > 0) {
        const best = records.slice().sort((a, b) => a.priority - b.priority || b.weight - a.weight)[0];
        if (best && typeof best.name === 'string' && best.name) {
          targetHost = best.name;
          targetPort = best.port;
        }
      }
    } catch {
      // No SRV record — fall back to the default port.
    }
  }

  if (!Number.isInteger(targetPort) || targetPort < 1 || targetPort > 65535) return null;
  if (!net.isIP(targetHost) && isLocalHostname(targetHost)) return null;

  // Resolve once, validate every answer, and connect to the validated IP so
  // DNS cannot change between the check and the TCP connection.
  const targetIp = await resolvePublicAddress(targetHost);
  if (!targetIp) return null;

  return new Promise((resolve) => {
    let settled = false;
    const started = performance.now();
    const socket = net.createConnection({ host: targetIp, port: targetPort });

    const finish = (value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.destroy();
      resolve(value);
    };

    const timer = setTimeout(() => finish(null), PING_TIMEOUT_MS);
    socket.once('error', () => finish(null));
    socket.once('connect', () => {
      try {
        socket.write(buildStatusRequest(host, port));
      } catch {
        finish(null);
      }
    });
    socket.once('data', () => {
      finish(Math.max(1, Math.round(performance.now() - started)));
    });
  });
}

function toInt(value) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) return 0;
  return Math.trunc(number);
}

function normalizeIcon(value) {
  return typeof value === 'string' && value.startsWith('data:image/') ? value : null;
}

function stripFormatting(value) {
  return String(value ?? '')
    .replace(/§./g, '')
    .trim();
}

function normalizeMotd(raw, clean) {
  const text = typeof raw === 'string' && raw.length > 0 ? raw : typeof clean === 'string' ? clean : '';
  const lines = text.split(/\r?\n/).map((line) => line.replace(/\r$/, ''));
  return [lines[0] ?? '', lines[1] ?? ''];
}

function normalizeVersion(value) {
  return stripFormatting(value).slice(0, 24);
}

function barsForPing(pingMs) {
  if (pingMs === null || pingMs === undefined) return 3;
  if (pingMs <= 150) return 5;
  if (pingMs <= 300) return 4;
  if (pingMs <= 600) return 3;
  if (pingMs <= 1000) return 2;
  return 1;
}

async function fetchMcstatus(address) {
  const response = await fetch(
    `https://api.mcstatus.io/v2/status/java/${encodeURIComponent(address)}`,
    {
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      headers: { accept: 'application/json', 'user-agent': USER_AGENT },
    },
  );
  if (!response.ok) throw new Error(`mcstatus.io responded ${response.status}`);
  const data = await response.json();
  if (!data || typeof data !== 'object') throw new Error('mcstatus.io returned an invalid payload');

  const online = Boolean(data.online);
  const motd = normalizeMotd(data.motd?.raw, data.motd?.clean);
  return {
    online,
    host: typeof data.host === 'string' ? data.host : address,
    icon: online ? normalizeIcon(data.icon) : null,
    motd: online ? motd : ['', ''],
    players: {
      online: online ? toInt(data.players?.online) : 0,
      max: online ? toInt(data.players?.max) : 0,
    },
    version: online
      ? normalizeVersion(data.version?.name_clean ?? data.version?.name_raw ?? '')
      : '',
  };
}

async function fetchMcsrvstat(address) {
  const response = await fetch(
    `https://api.mcsrvstat.us/3/${encodeURIComponent(address)}`,
    {
      signal: AbortSignal.timeout(FALLBACK_TIMEOUT_MS),
      headers: { accept: 'application/json', 'user-agent': USER_AGENT },
    },
  );
  if (!response.ok) throw new Error(`mcsrvstat.us responded ${response.status}`);
  const data = await response.json();
  if (!data || typeof data !== 'object') throw new Error('mcsrvstat.us returned an invalid payload');

  const online = Boolean(data.online);
  const rawLines = Array.isArray(data.motd?.raw)
    ? data.motd.raw
    : typeof data.motd?.raw === 'string'
      ? data.motd.raw.split(/\r?\n/)
      : [];
  const cleanLines = Array.isArray(data.motd?.clean) ? data.motd.clean : [];
  const motd = [
    typeof rawLines[0] === 'string' ? rawLines[0] : typeof cleanLines[0] === 'string' ? cleanLines[0] : '',
    typeof rawLines[1] === 'string' ? rawLines[1] : typeof cleanLines[1] === 'string' ? cleanLines[1] : '',
  ];
  return {
    online,
    host: typeof data.hostname === 'string' ? data.hostname : address,
    icon: online ? normalizeIcon(data.icon) : null,
    motd: online ? motd : ['', ''],
    players: {
      online: online ? toInt(data.players?.online) : 0,
      max: online ? toInt(data.players?.max) : 0,
    },
    version: online ? normalizeVersion(data.version ?? '') : '',
  };
}

async function fetchStatus(address) {
  let primary = null;
  let primaryError = null;
  try {
    primary = await fetchMcstatus(address);
    if (primary.online) return primary;
  } catch (error) {
    primaryError = error;
  }

  // mcstatus.io occasionally answers online:false for healthy servers, so an
  // offline primary verdict must be confirmed by the fallback upstream too.
  try {
    const fallback = await fetchMcsrvstat(address);
    if (fallback.online) return fallback;
    return primary ?? fallback;
  } catch (error) {
    if (primary) return primary;
    throw error ?? primaryError;
  }
}

export async function handler(request) {
  const headers = corsHeaders(request);
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (request.method !== 'GET') return json({ error: 'Method not allowed.' }, 405, headers);

  const now = Date.now();
  if (!checkRateLimit(request, now)) {
    return json({ error: 'Too many server lookups. Try again shortly.' }, 429, {
      ...headers,
      'Retry-After': String(Math.ceil(RATE_LIMIT_WINDOW_MS / 1000)),
    });
  }

  let url;
  try {
    url = new URL(request.url, `http://${getHeader(request, 'host') || 'localhost'}`);
  } catch {
    return json({ error: 'Invalid request URL.' }, 400, headers);
  }

  const address = normalizeAddress(url.searchParams.get('address') || url.searchParams.get('url') || '');
  if (!address) {
    return json(
      {
        error:
          'Enter a valid Minecraft server address, like play.example.com or play.example.com:25565.',
      },
      400,
      headers,
    );
  }

  const { host: addressHost } = splitAddress(address);
  if (
    isLocalHostname(addressHost) ||
    (net.isIP(addressHost) !== 0 && isPrivateAddress(addressHost))
  ) {
    return json({ error: 'Enter a public Minecraft server address.' }, 400, headers);
  }

  const cached = cache.get(address);
  if (cached && now - cached.at < CACHE_MS) {
    return json({ ...cached.payload, cached: true }, 200, headers);
  }

  const started = performance.now();
  try {
    const status = await fetchStatus(address);
    const rawPing = status.online ? await measurePing(address) : null;
    const pingMs = rawPing ?? Math.max(1, Math.round(performance.now() - started));

    const payload = {
      online: status.online,
      address,
      host: status.host,
      icon: status.icon,
      motd: status.motd,
      players: status.players,
      version: status.version,
      pingMs,
      pingBars: barsForPing(pingMs),
    };

    // Don't cache offline verdicts: a transient upstream miss shouldn't lock
    // the server out of retries for the next 15 seconds.
    if (status.online) {
      if (cache.size >= MAX_CACHE_ENTRIES) {
        const oldest = cache.keys().next().value;
        if (oldest !== undefined) cache.delete(oldest);
      }
      cache.set(address, { at: now, payload });
    }

    return json(payload, 200, headers);
  } catch (error) {
    console.error('Server status lookup failed:', error);
    return json(
      {
        error: `Could not reach “${address}”. Check the address and try again.`,
      },
      502,
      headers,
    );
  }
}

// Vercel's Node.js runtime ignores a Response returned from a default-exported
// function, so expose the Web `fetch` handler it recognizes instead.
export default { fetch: handler };

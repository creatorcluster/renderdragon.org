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
const USER_AGENT = 'renderdragon-ui-generator/1.0';

const cache = new Map();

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

function isPrivateAddress(address) {
  const version = net.isIP(address);
  if (version === 4) {
    const [a, b] = address.split('.').map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      a >= 224
    );
  }
  if (version === 6) {
    const lower = address.toLowerCase();
    if (lower === '::' || lower === '::1') return true;
    const mapped = lower.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/);
    if (mapped) return isPrivateAddress(mapped[1]);
    const compact = lower.replace(/^0+/, '');
    if (compact.startsWith('fc') || compact.startsWith('fd')) return true;
    if (/^fe[89ab]/.test(compact) || compact.startsWith('ff')) return true;
    return false;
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

/**
 * Measures a lightweight status-ping round trip straight to the game server.
 * Resolves SRV records when no explicit port was entered. Returns milliseconds
 * or null when the server can't be reached over TCP.
 */
async function measurePing(address) {
  const { host, port, hasPort } = splitAddress(address);
  let targetHost = host;
  let targetPort = port;

  if (!hasPort && !/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host) && !host.includes(':')) {
    try {
      const records = await dns.resolveSrv(`_minecraft._tcp.${host}`);
      if (records.length > 0) {
        const best = records.slice().sort((a, b) => a.priority - b.priority || b.weight - a.weight)[0];
        targetHost = best.name;
        targetPort = best.port;
      }
    } catch {
      // No SRV record — fall back to the default port.
    }
  }

  if (!net.isIP(targetHost)) {
    try {
      const resolved = await dns.lookup(targetHost, { all: true, verbatim: true });
      if (resolved.length === 0 || resolved.some((entry) => isPrivateAddress(entry.address))) {
        return null;
      }
    } catch {
      return null;
    }
  } else if (isPrivateAddress(targetHost)) {
    return null;
  }

  return new Promise((resolve) => {
    let settled = false;
    const started = performance.now();
    const socket = net.createConnection({ host: targetHost, port: targetPort });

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
  try {
    return await fetchMcstatus(address);
  } catch {
    return fetchMcsrvstat(address);
  }
}

export async function handler(request) {
  const headers = corsHeaders(request);
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (request.method !== 'GET') return json({ error: 'Method not allowed.' }, 405, headers);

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
    (addressHost.includes(':') && (addressHost === '::' || addressHost === '::1')) ||
    isPrivateAddress(addressHost)
  ) {
    return json({ error: 'Enter a public Minecraft server address.' }, 400, headers);
  }

  const now = Date.now();
  const cached = cache.get(address);
  if (cached && now - cached.at < CACHE_MS) {
    return json({ ...cached.payload, cached: true }, 200, headers);
  }

  const started = performance.now();
  try {
    const [status, rawPing] = await Promise.all([fetchStatus(address), measurePing(address)]);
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

    if (cache.size >= MAX_CACHE_ENTRIES) {
      const oldest = cache.keys().next().value;
      if (oldest !== undefined) cache.delete(oldest);
    }
    cache.set(address, { at: now, payload });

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

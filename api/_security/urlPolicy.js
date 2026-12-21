import { isIP } from 'node:net';

const DEFAULT_LOONEY_HOSTS = new Set(['utfs.io', 'hamburger.codersoft.xyz']);
const LOCAL_HOSTNAMES = new Set(['localhost', 'metadata', 'metadata.google.internal']);

function extraLooneyHosts(env = process.env) {
  return String(env.LOONEY_FILE_URL_EXTRA_HOSTS || '')
    .split(',')
    .map((host) => host.trim().toLowerCase())
    .filter(Boolean);
}

/** Validate the small set of file origins used by the existing upload/catalog flow. */
export function normalizeLooneyFileUrl(input, env = process.env) {
  if (typeof input !== 'string' || input.length === 0 || input.length > 4096) return null;
  let url;
  try {
    url = new URL(input);
  } catch {
    return null;
  }

  const hostname = url.hostname.toLowerCase();
  const allowedHost = DEFAULT_LOONEY_HOSTS.has(hostname) ||
    hostname.endsWith('.ufs.sh') ||
    extraLooneyHosts(env).includes(hostname);
  if (url.protocol !== 'https:' || !allowedHost) return null;
  if (url.username || url.password || url.port || url.search || url.hash) return null;
  if (isIP(hostname.replace(/^\[|\]$/g, '')) || LOCAL_HOSTNAMES.has(hostname)) return null;
  if (hostname.endsWith('.localhost') || hostname.endsWith('.local') || hostname.endsWith('.internal')) return null;
  if (!url.pathname || url.pathname.length > 2048) return null;

  // UploadThing's public file URLs use /f/<key>. Legacy utfs.io uses the same
  // path. Hamburger serves the catalog's explicit file tree, not a redirect API.
  if ((hostname === 'utfs.io' || hostname.endsWith('.ufs.sh')) && !url.pathname.startsWith('/f/')) {
    return null;
  }
  if (hostname === 'hamburger.codersoft.xyz' &&
    (url.pathname.startsWith('/__') || !/\.(?:mp3|wav|ogg|oga|m4a|flac|aac|opus|weba)$/i.test(url.pathname))) {
    return null;
  }

  return url.toString();
}

/** Return a canonical public YouTube watch URL, never an arbitrary fetch target. */
export function normalizeYoutubeUrl(input) {
  if (typeof input !== 'string' || input.length === 0 || input.length > 2048) return null;
  let url;
  try {
    url = new URL(input);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;

  const hostname = url.hostname.toLowerCase();
  let videoId = null;
  if (hostname === 'youtu.be' || hostname === 'www.youtu.be') {
    const match = url.pathname.match(/^\/([A-Za-z0-9_-]{11})\/?$/);
    videoId = match?.[1] ?? null;
  } else if (['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com'].includes(hostname)) {
    if (url.pathname === '/watch') {
      const candidate = url.searchParams.get('v');
      if (candidate && /^[A-Za-z0-9_-]{11}$/.test(candidate)) videoId = candidate;
    } else {
      const match = url.pathname.match(/^\/(?:shorts|live|embed)\/([A-Za-z0-9_-]{11})\/?$/);
      videoId = match?.[1] ?? null;
    }
  }

  return videoId ? `https://www.youtube.com/watch?v=${videoId}` : null;
}

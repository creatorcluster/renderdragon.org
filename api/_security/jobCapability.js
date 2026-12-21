import { createHmac, timingSafeEqual } from 'node:crypto';

const VERSION = 'v1';
const DEFAULT_TTL_SECONDS = 24 * 60 * 60;

export function getJobCapabilitySecret(env = process.env) {
  const secret = env.LOONEY_JOB_CAPABILITY_SECRET ||
    env.SUPABASE_SECRET_KEY ||
    env.SUPABASE_SERVICE_ROLE_KEY ||
    env.SUPABASE_SERVICE_ROLE_SECRET ||
    '';
  if (secret.length < 16) throw new Error('Looney job capability secret is not configured');
  return secret;
}

function signature(payload, secret) {
  return createHmac('sha256', secret).update(`${VERSION}.${payload}`).digest('base64url');
}

export function mintJobCapability(jobId, options = {}) {
  if (!/^[A-Za-z0-9_-]{1,200}$/.test(jobId || '')) throw new Error('Invalid job ID');
  const secret = options.secret || getJobCapabilitySecret(options.env);
  const now = options.now ?? Date.now();
  const ttl = options.ttlSeconds ?? DEFAULT_TTL_SECONDS;
  const payload = Buffer.from(JSON.stringify({
    job_id: jobId,
    exp: Math.floor(now / 1000) + ttl,
  })).toString('base64url');
  return `${VERSION}.${payload}.${signature(payload, secret)}`;
}

export function verifyJobCapability(token, jobId, options = {}) {
  try {
    const secret = options.secret || getJobCapabilitySecret(options.env);
    const parts = typeof token === 'string' ? token.split('.') : [];
    if (parts.length !== 3 || parts[0] !== VERSION) return { ok: false, reason: 'invalid' };
    const payload = parts[1];
    const expected = Buffer.from(signature(payload, secret));
    const actual = Buffer.from(parts[2]);
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
      return { ok: false, reason: 'invalid' };
    }

    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    const now = options.now ?? Date.now();
    if (data.job_id !== jobId || !Number.isFinite(data.exp) || data.exp <= Math.floor(now / 1000)) {
      return { ok: false, reason: 'expired' };
    }
    return { ok: true };
  } catch {
    return { ok: false, reason: 'invalid' };
  }
}

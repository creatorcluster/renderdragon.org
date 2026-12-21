const windows = new Map();
const MAX_WINDOWS = 10000;

// A per-instance fast limit complements the durable account/capability quotas.
// It is deliberately not the only control because serverless instances do not
// share memory.
export function checkMemoryRateLimit(key, limit, windowMs = 60000, now = Date.now()) {
  if (!key || !Number.isInteger(limit) || limit < 1) {
    return { allowed: false, retryAfter: Math.ceil(windowMs / 1000) };
  }

  if (windows.size >= MAX_WINDOWS) {
    for (const [storedKey, value] of windows) {
      if (value.resetAt <= now) windows.delete(storedKey);
    }
    if (windows.size >= MAX_WINDOWS) {
      const oldestKey = windows.keys().next().value;
      if (oldestKey) windows.delete(oldestKey);
    }
  }

  const current = windows.get(key);
  if (!current || current.resetAt <= now) {
    const resetAt = now + windowMs;
    windows.set(key, { count: 1, resetAt });
    return { allowed: true, retryAfter: Math.ceil(windowMs / 1000) };
  }

  current.count += 1;
  const retryAfter = Math.max(1, Math.ceil((current.resetAt - now) / 1000));
  return { allowed: current.count <= limit, retryAfter };
}

export function clearMemoryRateLimits() {
  windows.clear();
}

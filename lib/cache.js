// Optional answer cache. With REDIS_URL set, finished answers are stored in Redis so repeat
// questions skip both Gemini calls and survive restarts. Without it (or if Redis is down),
// every call is a quiet miss and the app answers normally. The cache must never break /api/ask.
import crypto from 'node:crypto';
import { createClient } from 'redis';

const OP_TIMEOUT_MS = 300;

const withTimeout = (p) =>
  Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('cache timeout')), OP_TIMEOUT_MS))]);

/** Cache key: changes whenever the KB, the model or the threshold changes, so stale answers are never served. */
export function cacheKey(question, { kbHash = '', model = '', minSim = '' } = {}) {
  const norm = question.toLowerCase().replace(/\s+/g, ' ').trim();
  const q = crypto.createHash('sha256').update(norm).digest('hex').slice(0, 32);
  return `sdfaq:v1:${String(kbHash).slice(0, 12)}:${model}:${minSim}:${q}`;
}

/** No-op cache used when REDIS_URL is not set. */
export const noCache = { enabled: false, async get() { return null; }, async set() {} };

/** In-memory cache with the same interface (tests, local runs). */
export function memoryCache() {
  const m = new Map();
  return {
    enabled: true,
    async get(k) { return m.has(k) ? m.get(k) : null; },
    async set(k, v) { m.set(k, v); },
    size: () => m.size,
  };
}

/** Redis-backed cache. Connects in the background; until ready, gets/sets are skipped. */
export function redisCache(url, ttlSeconds = Number(process.env.CACHE_TTL_SECONDS || 7 * 24 * 3600)) {
  let ready = false;
  let warned = false;
  const client = createClient({
    url,
    disableOfflineQueue: true, // fail fast while disconnected instead of queueing
    socket: { connectTimeout: 5000, reconnectStrategy: (n) => Math.min(500 * (n + 1), 10_000) },
  });
  client.on('ready', () => { ready = true; warned = false; console.log('[cache] Redis connected'); });
  client.on('end', () => { ready = false; });
  client.on('error', (e) => {
    ready = false;
    if (!warned) { warned = true; console.warn('[cache] Redis unavailable, answering without cache:', e.message); }
  });
  client.connect().catch(() => {}); // errors are reported by the 'error' handler above

  return {
    enabled: true,
    async get(k) {
      if (!ready) return null;
      try {
        const v = await withTimeout(client.get(k));
        return v ? JSON.parse(v) : null;
      } catch { return null; }
    },
    async set(k, v) {
      if (!ready) return;
      try { await withTimeout(client.set(k, JSON.stringify(v), { EX: ttlSeconds })); } catch { /* ignore */ }
    },
    client,
  };
}

/** Picks Redis when REDIS_URL is set, otherwise no cache. */
export function cacheFromEnv() {
  const url = process.env.REDIS_URL?.trim();
  return url ? redisCache(url) : noCache;
}

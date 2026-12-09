import express from 'express';
import rateLimit from 'express-rate-limit';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { validateQuestion, classifyInjection, thresholdFor, checkOutput, REFUSAL_TEXT, BUSY_TEXT, CONTACT_EMAIL } from './lib/guard.js';
import { buildVocab, hasTopicOverlap } from './lib/topic.js';
import * as rag from './lib/rag.js';
import * as gemini from './lib/gemini.js';
import { SUGGESTIONS, POPULAR_COUNT } from './lib/suggestions.js';
import { cacheFromEnv, cacheKey } from './lib/cache.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** "sanedevs.com, https://www.sanedevs.com/" -> ["https://sanedevs.com", "https://www.sanedevs.com"]. Bare domains mean https. */
export function parseOrigins(raw) {
  return (raw || '*').split(',').map((s) => s.trim().toLowerCase().replace(/\/+$/, '')).filter(Boolean)
    .map((s) => (s === '*' || s.includes('://') ? s : `https://${s}`));
}

/**
 * deps allow injecting fakes in tests: { retrieve(q) -> {chunks,maxSim}, generate(q, chunks) -> obj, cache: {get,set} }
 */
export function createApp(deps = {}) {
  const retrieve = deps.retrieve ?? ((q) => rag.retrieve(q));
  const generate = deps.generate ?? gemini.generate;
  const cache = deps.cache ?? cacheFromEnv();
  // Everything that changes an answer goes into the key, so a KB edit or model switch never serves stale text.
  const keyFor = (question) => {
    try {
      return cacheKey(question, {
        kbHash: rag.getIndex().kbHash,
        model: process.env.GEN_MODEL || 'gemini-3.1-flash-lite',
        minSim: thresholdFor(false),
      });
    } catch {
      return null; // no index loaded: skip caching
    }
  };
  const debug = () => process.env.DEBUG === '1';
  const canary = deps.canary ?? gemini.CANARY;

  // Off-topic pre-filter vocabulary: KB words + suggestion keywords, rebuilt if the index changes.
  let vocabIndex = null;
  let vocab = null;
  const onTopic = (q) => {
    if (process.env.TOPIC_PREFILTER === '0') return true;
    try {
      const idx = rag.getIndex();
      if (idx !== vocabIndex) {
        vocab = buildVocab(idx.chunks, SUGGESTIONS.flatMap((s) => [s.q, s.k || '']));
        vocabIndex = idx;
      }
      return hasTopicOverlap(q, vocab);
    } catch {
      return true; // no index: let retrieval report the problem
    }
  };

  const app = express();
  app.set('trust proxy', 1);

  // CORS
  app.use((req, res, next) => {
    const allowed = parseOrigins(process.env.ALLOWED_ORIGINS);
    const origin = req.headers.origin;
    if (allowed.includes('*')) res.setHeader('Access-Control-Allow-Origin', '*');
    else {
      res.setHeader('Vary', 'Origin');
      if (origin && allowed.includes(origin.toLowerCase())) res.setHeader('Access-Control-Allow-Origin', origin);
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    next();
  });

  app.get('/health', (_req, res) => res.json({ ok: true }));

  // Static auto-suggest list (no model calls, so not rate limited). Also wakes a sleeping instance early.
  app.get('/api/suggestions', (_req, res) => {
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.json({ popular: POPULAR_COUNT, suggestions: SUGGESTIONS });
  });

  const limitMsg = { answer: `Too many questions. Please wait a minute and try again, or email ${CONTACT_EMAIL}.`, refused: false, sources: [] };
  const perMinute = rateLimit({
    windowMs: 60 * 1000,
    limit: Number(process.env.RATE_PER_MIN || 10),
    standardHeaders: true,
    legacyHeaders: false,
    message: limitMsg,
  });
  const perDay = rateLimit({
    windowMs: 24 * 60 * 60 * 1000,
    limit: Number(process.env.RATE_PER_DAY || 100),
    standardHeaders: true,
    legacyHeaders: false,
    message: limitMsg,
  });

  app.post('/api/ask', perMinute, perDay, express.json({ limit: '2kb' }), async (req, res) => {
    const v = validateQuestion(req.body?.question);
    if (!v.ok) return res.status(v.status).json({ error: v.error });
    const { question } = v;

    // Refusals that cost nothing: same text as every refusal, so attackers learn nothing about why.
    // DEBUG=1 adds the reason, for the eval.
    const refuseFree = (reason) => {
      const body = { answer: REFUSAL_TEXT, sources: [], refused: true };
      if (debug()) body.reason = reason;
      return res.json(body);
    };

    // 1. Prompt injection: clear override attempts stop here, before any Gemini call.
    const inj = classifyInjection(question);
    if (inj.level === 'block') {
      console.warn(`[guard] blocked injection attempt (${inj.rule})`); // rule name only, never the visitor's text
      return refuseFree('injection');
    }

    // Answer cache (Redis when REDIS_URL is set). Only finished answers and refusals are stored, never 503s.
    const key = cache.enabled ? keyFor(question) : null;
    if (key) {
      let hit = null;
      try { hit = await cache.get(key); } catch { /* treat as a miss */ }
      if (hit && typeof hit.answer === 'string') {
        res.setHeader('X-Cache', 'HIT');
        const { maxSim, reason, ...body } = hit;
        if (debug()) { body.maxSim = maxSim; if (reason) body.reason = reason; }
        return res.json(body);
      }
      res.setHeader('X-Cache', 'MISS');
    }
    const send = (body, maxSim, reason) => {
      if (key) Promise.resolve().then(() => cache.set(key, { ...body, maxSim, reason })).catch(() => {}); // never delays the reply
      if (debug()) { body.maxSim = maxSim; if (reason) body.reason = reason; }
      return res.json(body);
    };

    const busy = () => res.status(503).json({ answer: BUSY_TEXT, refused: false, sources: [] });
    const refuse = (maxSim, reason) => send({ answer: REFUSAL_TEXT, sources: [], refused: true }, maxSim, reason);

    // 2. Free off-topic pre-filter: no word in common with the KB means no Gemini call at all.
    if (!onTopic(question)) return refuseFree('off-topic');

    let r;
    try {
      r = await retrieve(question);
    } catch (err) {
      console.error('[ask] retrieval failed:', err?.status ?? err?.message);
      return busy();
    }

    // 3. Similarity gate (one embedding call), stricter for injection-looking input.
    if (r.maxSim < thresholdFor(inj.level === 'suspicious')) return refuse(r.maxSim, 'similarity');

    let out;
    try {
      out = await generate(question, r.chunks);
    } catch (err) {
      console.error('[ask] generation failed:', err?.message);
      return busy();
    }

    // 4. The model's own scope check: its text is discarded entirely.
    if (!out.in_scope) return refuse(r.maxSim, 'model');

    // 5. Output check: leaked prompt, canary, code/HTML or foreign links mean the reply is thrown away.
    const checked = checkOutput(out.answer, canary);
    if (!checked.ok) {
      console.warn(`[guard] discarded unsafe model output (${checked.reason})`);
      return refuse(r.maxSim, 'output');
    }

    const byId = new Map(r.chunks.map((c) => [c.id, c]));
    // Split sections share a title (e.g. pricing-1, pricing-2); show each title once.
    const seenTitles = new Set();
    const sources = [];
    for (const id of out.used_ids) {
      const c = byId.get(id);
      if (c && !seenTitles.has(c.title)) {
        seenTitles.add(c.title);
        sources.push({ id: c.id, title: c.title });
      }
    }
    const answer = checked.answer.trim() ||
      `I don't have that detail. Please email ${CONTACT_EMAIL}.`;
    send({ answer, sources: out.answered ? sources : [], refused: false }, r.maxSim);
  });

  // JSON error handler (bad JSON, payload too large)
  app.use('/api', (err, _req, res, _next) => {
    const status = err.status && err.status >= 400 && err.status < 500 ? err.status : 500;
    res.status(status).json({ error: status === 413 ? 'request too large' : status === 400 ? 'invalid request' : 'server error' });
  });

  app.use(express.static(path.join(__dirname, 'public')));
  return app;
}

function checkKbHash() {
  try {
    const idx = rag.loadIndex();
    const md = fs.readFileSync(path.join(__dirname, 'kb', 'sanedevs.md'), 'utf8');
    const hash = crypto.createHash('sha256').update(md).digest('hex');
    if (hash !== idx.kbHash) console.warn('[boot] WARNING: kb/sanedevs.md has changed since data/index.json was built. Run npm run ingest.');
  } catch (e) {
    console.warn('[boot] WARNING: could not load data/index.json (' + e.message + '). Run npm run ingest.');
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  checkKbHash();
  const port = Number(process.env.PORT || 3000);
  createApp().listen(port, () => console.log(`SaneDevs FAQ listening on :${port}`));
}

import express from 'express';
import rateLimit from 'express-rate-limit';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { validateQuestion, isSuspicious, thresholdFor, REFUSAL_TEXT, BUSY_TEXT, CONTACT_EMAIL } from './lib/guard.js';
import * as rag from './lib/rag.js';
import * as gemini from './lib/gemini.js';
import { SUGGESTIONS, POPULAR_COUNT } from './lib/suggestions.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * deps allow injecting fakes in tests: { retrieve(q) -> {chunks,maxSim}, generate(q, chunks) -> obj }
 */
export function createApp(deps = {}) {
  const retrieve = deps.retrieve ?? ((q) => rag.retrieve(q));
  const generate = deps.generate ?? gemini.generate;
  const debug = () => process.env.DEBUG === '1';

  const app = express();
  app.set('trust proxy', 1);

  // CORS
  app.use((req, res, next) => {
    const allowed = (process.env.ALLOWED_ORIGINS || '*').split(',').map((s) => s.trim()).filter(Boolean);
    const origin = req.headers.origin;
    if (allowed.includes('*')) res.setHeader('Access-Control-Allow-Origin', '*');
    else if (origin && allowed.includes(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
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

    const busy = () => res.status(503).json({ answer: BUSY_TEXT, refused: false, sources: [] });
    const refuse = (maxSim) => {
      const body = { answer: REFUSAL_TEXT, sources: [], refused: true };
      if (debug()) body.maxSim = maxSim;
      return res.json(body);
    };

    let r;
    try {
      r = await retrieve(question);
    } catch (err) {
      console.error('[ask] retrieval failed:', err?.status ?? err?.message);
      return busy();
    }

    // Layer a (+ c): similarity gate, stricter for injection-looking input.
    const suspicious = isSuspicious(question);
    if (r.maxSim < thresholdFor(suspicious)) return refuse(r.maxSim);

    let out;
    try {
      out = await generate(question, r.chunks);
    } catch (err) {
      console.error('[ask] generation failed:', err?.message);
      return busy();
    }

    if (!out.in_scope) return refuse(r.maxSim); // discard model text entirely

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
    const answer = out.answer.trim() ||
      `I don't have that detail. Please email ${CONTACT_EMAIL}.`;
    const body = { answer, sources: out.answered ? sources : [], refused: false };
    if (debug()) body.maxSim = r.maxSim;
    res.json(body);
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

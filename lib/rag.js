// Index loading, retrieval (dot product on normalized vectors), LRU cache.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { embed, l2normalize } from './gemini.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const INDEX_PATH = path.join(__dirname, '..', 'data', 'index.json');

let index = null;
const cache = new Map();
const CACHE_MAX = 200;

export function loadIndex(file = INDEX_PATH) {
  const idx = JSON.parse(fs.readFileSync(file, 'utf8'));
  setIndex(idx);
  return idx;
}

export function setIndex(idx) {
  index = idx;
  cache.clear();
  const envModel = process.env.EMBED_MODEL || 'gemini-embedding-001';
  const envDim = Number(process.env.EMBED_DIM || 768);
  if (idx.model !== envModel || idx.dim !== envDim) {
    console.warn(
      `[rag] WARNING: index built with ${idx.model}/${idx.dim} but env is ${envModel}/${envDim}. Re-run npm run ingest.`
    );
  }
}

export function getIndex() {
  if (!index) loadIndex();
  return index;
}

export function dot(a, b) {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}

/** Pure ranking step (no network): useful for tests. */
export function rank(queryVec, chunks, topK) {
  return chunks
    .map((c) => ({ c, sim: dot(queryVec, c.vector) }))
    .sort((a, b) => b.sim - a.sim)
    .slice(0, topK)
    .map(({ c, sim }) => ({ id: c.id, title: c.title, text: c.text, sim }));
}

/** @param embedFn optional override (q) => Promise<number[]> for tests */
export async function retrieve(question, embedFn) {
  const key = question.trim().toLowerCase();
  if (cache.has(key)) {
    const hit = cache.get(key);
    cache.delete(key);
    cache.set(key, hit); // refresh recency
    return hit;
  }
  const idx = getIndex();
  const vec = embedFn
    ? l2normalize(await embedFn(question))
    : (await embed([question], 'RETRIEVAL_QUERY'))[0];
  const topK = Number(process.env.TOP_K || 4);
  const chunks = rank(vec, idx.chunks, topK);
  const result = { chunks, maxSim: chunks.length ? chunks[0].sim : 0 };
  cache.set(key, result);
  if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
  return result;
}

// Build data/index.json from kb/sanedevs.md
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { embed, l2normalize } from './lib/gemini.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const KB_PATH = path.join(__dirname, 'kb', 'sanedevs.md');
const OUT_PATH = path.join(__dirname, 'data', 'index.json');
const MAX_WORDS = 350;

export function slug(s) {
  return s.toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

const wc = (s) => s.split(/\s+/).filter(Boolean).length;

export function chunkKb(md) {
  const withoutTitle = md.replace(/^# .*\n?/m, ''); // drop "# " title line
  const sections = withoutTitle.split(/^## /m).slice(1); // text before first ## is preamble
  const chunks = [];
  for (const sec of sections) {
    const nl = sec.indexOf('\n');
    const title = (nl === -1 ? sec : sec.slice(0, nl)).trim();
    const body = (nl === -1 ? '' : sec.slice(nl + 1)).trim();
    const id = slug(title);
    if (wc(body) <= MAX_WORDS) {
      chunks.push({ id, title, text: body });
      continue;
    }
    const paras = body.split(/\n\s*\n/);
    const parts = [];
    let cur = [];
    let words = 0;
    for (const p of paras) {
      const w = wc(p);
      if (cur.length && words + w > MAX_WORDS) {
        parts.push(cur.join('\n\n'));
        cur = [];
        words = 0;
      }
      cur.push(p);
      words += w;
    }
    if (cur.length) parts.push(cur.join('\n\n'));
    parts.forEach((t, i) => chunks.push({ id: `${id}-${i + 1}`, title, text: t }));
  }
  return chunks;
}

async function main() {
  const md = fs.readFileSync(KB_PATH, 'utf8');
  const kbHash = crypto.createHash('sha256').update(md).digest('hex');
  const chunks = chunkKb(md);
  const model = process.env.EMBED_MODEL || 'gemini-embedding-001';
  const dim = Number(process.env.EMBED_DIM || 768);
  console.log(`Chunked KB into ${chunks.length} sections; embedding with ${model} (${dim}d)...`);

  const vectors = [];
  const BATCH = 20;
  for (let i = 0; i < chunks.length; i += BATCH) {
    const batch = chunks.slice(i, i + BATCH).map((c) => `title: ${c.title}\n${c.text}`);
    vectors.push(...(await embed(batch, 'RETRIEVAL_DOCUMENT')));
  }
  const out = {
    model,
    dim,
    builtAt: new Date().toISOString(),
    kbHash,
    chunks: chunks.map((c, i) => ({ ...c, vector: l2normalize(vectors[i]) })),
  };
  fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
  fs.writeFileSync(OUT_PATH, JSON.stringify(out));
  console.log(`Wrote ${OUT_PATH} (${out.chunks.length} chunks, hash ${kbHash.slice(0, 12)})`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}

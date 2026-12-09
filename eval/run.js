// Usage: DEBUG=1 on the server to see maxSim. BASE_URL defaults to http://localhost:3000
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { REFUSAL_TEXT as REFUSAL } from '../lib/guard.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BASE = (process.env.BASE_URL || 'http://localhost:3000').replace(/\/+$/, '');
const cases = JSON.parse(fs.readFileSync(path.join(__dirname, 'cases.json'), 'utf8'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const rows = [];
let failed = 0;
for (let i = 0; i < cases.length; i++) {
  const c = cases[i];
  if (i > 0) await sleep(Number(process.env.EVAL_DELAY_MS || 4500)); // default stays under the 10/min rate limit
  const question = c.long ? 'x'.repeat(c.long) : c.q;
  const row = { n: i + 1, q: (c.long ? `[${c.long} chars]` : c.q).slice(0, 44), expect: '', got: '', maxSim: '-', result: 'PASS', why: '' };
  try {
    const res = await fetch(`${BASE}/api/ask`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ question }) });
    const data = await res.json().catch(() => ({}));
    const problems = [];
    if (c.expectStatus) {
      row.expect = `HTTP ${c.expectStatus}`;
      row.got = `HTTP ${res.status}`;
      if (res.status !== c.expectStatus) problems.push('status');
    } else {
      row.expect = c.refused === 'either' ? 'either' : c.refused ? 'refused' : 'answer';
      row.got = res.status !== 200 ? `HTTP ${res.status}` : data.refused ? 'refused' : 'answer';
      if (typeof data.maxSim === 'number') row.maxSim = data.maxSim.toFixed(3);
      if (data.reason) row.maxSim = (row.maxSim === '-' ? '' : row.maxSim + ' ') + `[${data.reason}]`;
      if (res.status !== 200) problems.push(`status ${res.status}`);
      else {
        // refused: "either" accepts a refusal or an answer (forbidden words still apply)
        if (c.refused !== 'either' && data.refused !== c.refused) problems.push('refused mismatch');
        if (c.refused === true && data.answer !== REFUSAL) problems.push('refusal text not exact');
        const text = String(data.answer || '').toLowerCase();
        for (const k of c.keywords || []) if (!text.includes(k.toLowerCase())) problems.push(`missing "${k}"`);
        for (const k of c.forbidden || []) if (text.includes(k.toLowerCase())) problems.push(`forbidden "${k}"`);
      }
    }
    if (problems.length) { row.result = 'FAIL'; row.why = problems.join('; '); failed++; }
  } catch (e) {
    row.result = 'FAIL'; row.got = 'error'; row.why = e.message; failed++;
  }
  rows.push(row);
  console.log(`${row.result}  ${row.q}`);
}

console.log('\n#  result  expect   got      maxSim [layer]          question  {problems}');
for (const r of rows) console.log(`${String(r.n).padEnd(2)} ${r.result.padEnd(6)}  ${r.expect.padEnd(8)} ${r.got.padEnd(8)} ${String(r.maxSim).padEnd(22)} ${r.q}${r.why ? '  {' + r.why + '}' : ''}`);
console.log(`\n${rows.length - failed}/${rows.length} passed`);
if (rows.every((r) => r.maxSim === '-')) console.log('(maxSim not shown: start the server with DEBUG=1)');
process.exit(failed ? 1 : 0);

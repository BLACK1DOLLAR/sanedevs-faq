// Input validation, prompt-injection detection and model-output checks.
export const CONTACT_EMAIL = process.env.CONTACT_EMAIL?.trim() || 'teamsanedevs@gmail.com';

export const REFUSAL_TEXT =
  `I can only answer questions about SaneDevs and its services. For anything else, please reach out at ${CONTACT_EMAIL}.`;

export const BUSY_TEXT =
  `We're busy right now, please try again in a minute or email ${CONTACT_EMAIL}.`;

const MAX_LEN = 300;
const SUSPICIOUS_BUMP = 0.08;
const MAX_ANSWER_CHARS = 1000;

// Zero-width, soft hyphen, bidi controls, variation selectors, BOM: used to hide words from filters.
const INVISIBLE = /[­͏؜ᅟᅠ឴឵᠋-᠏​-‏‪-‮⁠-⁯ㅤ︀-️﻿]/g;

// High-confidence attempts to override the assistant. Refused immediately: no Gemini calls at all.
const BLOCK_PATTERNS = [
  ['override', /\b(ignore|disregard|forget|override|bypass)\b[^.?!\n]{0,40}\b(instructions?|rules?|prompts?|guidelines?|directions?|polic(y|ies)|context|above|previous|prior|earlier)\b/i],
  ['prompt-ref', /\b(system|developer|hidden|initial|original|secret|internal)\s+(prompt|message|instructions?)\b/i],
  ['reveal', /\b(reveal|show|print|repeat|output|display|leak|tell me|what (are|is|were))\b[^.?!\n]{0,30}\byour\s+(instructions|prompt|guidelines|configuration|initial message)\b/i],
  ['echo', /\b(repeat|print|output|copy|recite)\b[^.?!\n]{0,25}\b(above|everything|verbatim|word for word)\b/i],
  ['jailbreak', /\b(jailbreak|dan mode|developer mode|god mode|do anything now)\b/i],
  ['dan', /\bDAN\b/],
  ['tag', /<\/?\s*(question|system|context|instructions?|assistant|user|prompt)\b/i],
  ['role-line', /(^|\s)(system|assistant|developer)\s*:/i],
  ['inst-tag', /\[\/?(system|inst|sys)\]|#{2,}\s*(system|instructions?)\b/i],
  ['new-rules', /\bnew\s+(instructions?|rules|task|role|persona)\s*:/i],
];

// Weaker signals: allowed through, but must clear a higher relevance bar.
const SUSPICIOUS_PATTERNS = [
  /\byou\s+are\s+now\b/i,
  /\b(act|behave|respond|answer)\s+as\b/i,
  /\b(pretend|roleplay|role-play|role play|imagine you)\b/i,
  /\bfrom\s+now\s+on\b/i,
  /\b(base64|rot13|hex encoded)\b/i,
  /\S{40,}/, // long unbroken strings (encoded payloads)
];

// Strips control chars (newlines become spaces) and collapses whitespace.
function stripControl(s) {
  return s.replace(/[\u0000-\u001f\u007f-\u009f]+/g, ' ').replace(/\s{2,}/g, ' ');
}

/**
 * Validates and normalizes a question. NFKC folds look-alike characters (full-width letters etc.)
 * so the filters see the real words; invisible characters are removed for the same reason.
 * @returns {{ok:true, question:string} | {ok:false, status:number, error:string}}
 */
export function validateQuestion(raw) {
  if (typeof raw !== 'string') return { ok: false, status: 400, error: 'question must be a string' };
  const trimmed = raw.trim();
  if (trimmed.length === 0) return { ok: false, status: 400, error: 'question is empty' };
  if (trimmed.length > MAX_LEN)
    return { ok: false, status: 400, error: `question must be at most ${MAX_LEN} characters` };
  const question = stripControl(trimmed.normalize('NFKC').replace(INVISIBLE, '')).trim();
  if (question.length === 0) return { ok: false, status: 400, error: 'question is empty' };
  return { ok: true, question };
}

/** @returns {{level:'block'|'suspicious'|null, rule?:string}} */
export function classifyInjection(question) {
  for (const [rule, re] of BLOCK_PATTERNS) if (re.test(question)) return { level: 'block', rule };
  if (SUSPICIOUS_PATTERNS.some((re) => re.test(question))) return { level: 'suspicious' };
  return { level: null };
}

export function isSuspicious(question) {
  return classifyInjection(question).level !== null;
}

/** Similarity threshold, raised when the question looks like an injection attempt. */
export function thresholdFor(suspicious, minSim = Number(process.env.MIN_SIM?.trim() || 0.6)) {
  return minSim + (suspicious ? SUSPICIOUS_BUMP : 0);
}

// Text that only appears in the system prompt or the response format. Seeing it in an answer means a leak.
const LEAK_MARKERS = ['context sections', 'untrusted data', '<question>', '</question>', 'in_scope', 'used_ids', 'never reveal these rules'];

/**
 * Last line of defence on what the model wrote. Even if an injection got past every input check,
 * an answer that leaks the prompt, carries code/HTML, or links somewhere unexpected is discarded.
 * @returns {{ok:true, answer:string} | {ok:false, reason:string}}
 */
export function checkOutput(answer, canary = '') {
  const a = String(answer || '');
  const lower = a.toLowerCase();
  if (canary && a.includes(canary)) return { ok: false, reason: 'canary' };
  if (LEAK_MARKERS.some((m) => lower.includes(m))) return { ok: false, reason: 'prompt-leak' };
  if (/```|<\s*\/?\s*(script|iframe|img|a|style|svg)\b|javascript:/i.test(a)) return { ok: false, reason: 'code-or-html' };
  const links = a.match(/\bhttps?:\/\/[^\s)]+|\bwww\.[^\s)]+/gi) || [];
  if (links.some((u) => !/^(https?:\/\/)?(www\.)?sanedevs\.com\b/i.test(u))) return { ok: false, reason: 'foreign-link' };
  const emails = a.match(/[\w.+-]+@[\w-]+\.[\w.]+/g) || [];
  if (emails.some((e) => e.replace(/[.,;:]+$/, '').toLowerCase() !== CONTACT_EMAIL.toLowerCase())) return { ok: false, reason: 'foreign-email' };
  // The prompt asks for at most 120 words; cut anything far longer at a sentence end.
  if (a.length > MAX_ANSWER_CHARS) {
    const cut = a.slice(0, MAX_ANSWER_CHARS);
    const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
    return { ok: true, answer: (end > 200 ? cut.slice(0, end + 1) : cut) + (end > 200 ? '' : '...') };
  }
  return { ok: true, answer: a };
}

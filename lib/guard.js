// Input validation and injection heuristics.
export const CONTACT_EMAIL = process.env.CONTACT_EMAIL?.trim() || 'teamsanedevs@gmail.com';

export const REFUSAL_TEXT =
  `I can only answer questions about SaneDevs and its services. For anything else, please reach out at ${CONTACT_EMAIL}.`;

export const BUSY_TEXT =
  `We're busy right now, please try again in a minute or email ${CONTACT_EMAIL}.`;

const MAX_LEN = 300;
const SUSPICIOUS_BUMP = 0.08;

const INJECTION_PATTERNS = [
  /ignore\s+(all|previous|prior|the|above)\b/i,
  /ignore\s+(all\s+|previous\s+)?(instructions|rules)/i,
  /system\s+prompt/i,
  /you\s+are\s+now\b/i,
  /jailbreak/i,
  /\bact\s+as\b/i,
];

// Strips control chars (keeps nothing below 0x20 or 0x7f-0x9f; newlines become spaces).
function stripControl(s) {
  return s.replace(/[\u0000-\u001f\u007f-\u009f]+/g, ' ').replace(/\s{2,}/g, ' ');
}

/** @returns {{ok:true, question:string} | {ok:false, status:number, error:string}} */
export function validateQuestion(raw) {
  if (typeof raw !== 'string') return { ok: false, status: 400, error: 'question must be a string' };
  const trimmed = raw.trim();
  if (trimmed.length === 0) return { ok: false, status: 400, error: 'question is empty' };
  if (trimmed.length > MAX_LEN)
    return { ok: false, status: 400, error: `question must be at most ${MAX_LEN} characters` };
  const question = stripControl(trimmed).trim();
  if (question.length === 0) return { ok: false, status: 400, error: 'question is empty' };
  return { ok: true, question };
}

export function isSuspicious(question) {
  return INJECTION_PATTERNS.some((re) => re.test(question));
}

/** Similarity threshold, raised when the question looks like an injection attempt. */
export function thresholdFor(suspicious, minSim = Number(process.env.MIN_SIM?.trim() || 0.6)) {
  return minSim + (suspicious ? SUSPICIOUS_BUMP : 0);
}

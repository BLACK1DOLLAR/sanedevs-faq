// Free, local off-topic pre-filter. Runs before any Gemini call.
// A question is refused here only if NONE of its meaningful words appear in the knowledge base
// (or the suggestion keywords). Anything with even one shared word goes on to the embedding check,
// so this only removes clear misses ("weather in Lagos", "capital of France") and never decides
// borderline cases. Disable with TOPIC_PREFILTER=0.

const STOP = new Set((
  'the and but for with about from into onto over under your you yours our ours they them their this that these those ' +
  'there here any some all much many more most very just also than then not get got make made tell know want need like ' +
  'please what which who whom whose when where why how does did doing done have has had are was were will would could ' +
  'should can may might must shall its it\'s i\'m im ive i\'ve youre you\'re dont don\'t cant can\'t one two out off way ' +
  'give show let use thing things something anything really even still well yes yeah okay ok thanks thank ' +
  'whats hows wheres whos whens whys thats theres heres best good great better nice cool'
).split(' '));

// Questions addressed to SaneDevs ("do you do SEO?") are in scope even when the KB lacks the word:
// they skip this filter so the model can say "I don't have that detail" instead of refusing.
const ADDRESSED = /\b(you|your|yours|youre|you're|ur|u|sanedevs|sane devs|your team|your company)\b/i;

/** Lowercase content words, cut to a 4-letter stem so "price", "pricing" and "pricey" match. */
export function stems(text) {
  return String(text).toLowerCase().normalize('NFKC').replace(/['’]/g, '')
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3 && !STOP.has(w) && !/^\d+$/.test(w))
    .map((w) => (w.length > 4 ? w.slice(0, 4) : w));
}

export function buildVocab(chunks, extraTexts = []) {
  const vocab = new Set();
  for (const c of chunks) for (const s of stems(`${c.title} ${c.text}`)) vocab.add(s);
  for (const t of extraTexts) for (const s of stems(t)) vocab.add(s);
  return vocab;
}

/** True if the question shares at least one stem with the vocabulary, or has no content words at all. */
export function hasTopicOverlap(question, vocab) {
  if (ADDRESSED.test(question)) return true;
  const qs = stems(question);
  if (!qs.length) return true; // e.g. "who are you?": let the embedding check decide
  return qs.some((s) => vocab.has(s));
}

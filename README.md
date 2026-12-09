# SaneDevs FAQ search box

One Express app (Node 22.9+) that serves the API and an embeddable widget. Answers come only from `kb/sanedevs.md`, via Gemini embeddings (retrieval, free tier) and Qwen4 35B on OpenRouter (generation, about $0.10 per 1,000 answers). DeepSeek V4.1 Flash is the fallback.

## Run locally

```
npm i
cp .env.example .env      # then set GEMINI_API_KEY and OPENROUTER_API_KEY
npm run ingest            # builds data/index.json from kb/sanedevs.md
npm start                 # http://localhost:3000 (demo page)
npm run eval              # in another terminal; start the server with DEBUG=1 to see maxSim
npm test                  # offline tests, no API keys needed
```

Embed on any page:

```html
<script src="https://HOST/widget.js" data-api="https://HOST" defer></script>
```

If you change `CONTACT_EMAIL`, add the same address to the embed tag as `data-email="..."` so the widget's links match.

Set `ALLOWED_ORIGINS` to the sites allowed to call the API (comma separated) once deployed; `*` is for development. Bare domains mean https, so `sanedevs.com,www.sanedevs.com` works. This stops other websites' browsers from using the API; it does not stop scripts calling it directly (the rate limits handle that).

## Answer cache (Redis, optional)

Set `REDIS_URL` to cache finished answers and refusals. A repeated question (ignoring case and spacing) then skips both model calls and returns `X-Cache: HIT`. Entries expire after `CACHE_TTL_SECONDS` (default 7 days). The key includes the knowledge base hash, `GEN_MODEL` and `MIN_SIM`, so re-ingesting or retuning never serves stale answers. 503 "busy" replies are never cached.

Without `REDIS_URL`, or if Redis goes down, the app answers normally and logs one warning.

On Render: create a Key Value instance (free tier, same region as the web service), copy its internal connection URL (`redis://red-...:6379`) into the web service's `REDIS_URL`, and redeploy.

## Deploy to Render (free)

1. Build command: `npm i`. Start command: `npm start` or `node server.js` (`.env` is optional; the scripts skip it when missing).
2. Add the variables from `.env.example` in the Render dashboard (there is no `.env` file on Render).
3. Commit `data/index.json` so the deployed app has its index without running ingest.
4. Free instances sleep when idle; the widget shows "Waking up..." after 5 seconds.

## Refreshing a stale knowledge base

The server warns on boot if `kb/sanedevs.md` differs from the hash stored in `data/index.json`.
1. Edit `kb/sanedevs.md` (one `## ` section per retrieval unit).
2. `npm run ingest`
3. Commit `data/index.json` and redeploy.

Changing `EMBED_MODEL` or `EMBED_DIM` also requires re-ingesting (the server warns on a mismatch).

## Privacy

Questions are embedded with the Gemini free tier, where Google may use them to improve its products. Answers are generated on OpenRouter with `data_collection: deny`, so providers that train on prompts are skipped. Do not collect personal data. The widget tells visitors nothing about this, so keep it out of the question box on your own pages as well.

## Generation model

`GEN_MODEL` and `GEN_FALLBACK` take an OpenRouter id (contains a `/`, e.g. `qwen/qwen4-35b-a3b`) or a plain Gemini name (e.g. `gemini-3.1-flash-lite`). OpenRouter calls require strict JSON output and only use providers that don't train on prompts. The fallback is tried on timeouts, rate limits, 5xx, 404 (retired model) and 402 (credit ran out). Add credit at openrouter.ai; at 100 questions a day the bill is a few cents a month. To compare models, start the server with `DEBUG=1`: each answer logs model, provider, latency, tokens and cost.

## Tuning MIN_SIM

Run `DEBUG=1 npm start` and `npm run eval`. Take the lowest maxSim among on-topic cases and the highest among off-topic cases, and set `MIN_SIM` to the midpoint. Questions that look like prompt injection need `MIN_SIM + 0.08`.

## Notes

- Rate limits: 10 requests per minute and 100 per day per IP (counted before validation, so bad requests also count).
- `DEBUG=1` adds `maxSim` to responses.

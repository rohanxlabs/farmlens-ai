# FarmLens AI

FarmLens AI is an AI-assisted crop-health decision-support application. A user uploads a crop photo to review visible symptoms and a candidate diagnosis with an uncalibrated model confidence estimate. The server retrieves reference material through pgvector and surfaces non-chemical management information with source filenames when suitable evidence is available. FarmLens does not provide pesticide product, dosage, or spray-schedule advice. An agentic chat interface gives the user access to their field health data, weather forecasts, and the knowledge base through four tools. A deterministic rule engine plus an LLM narration layer generates an "AI Insights" feed.

---

## Architecture

```
Browser / PWA
      │  multipart image / chat message / insights generate
      ▼
Express API  (JWT auth · Helmet CSP · rate-limiting · pino structured log)
      │
      ├─► Vision pipeline  (POST /api/analyze)
      │         │
      │         ├─ sharp  resize + JPEG normalise
      │         ├─ SHA-256 scan_cache lookup (Postgres)    ← skip if hit
      │         ├─ callOpenRouter()  model fallback chain
      │         │       paid model → gemma-4-31b → gemma-4-26b
      │         ├─ Zod schema validate → one self-repair attempt on failure
      │         ├─ aiSafetyFilter()  clears chemical advice from disease results
      │         ├─ augmentWithKnowledge()  non-chemical guidance + contributing sources[]
      │         └─ saveScan() + refreshHealthScore()
      │
      ├─► Agentic chat  (POST /api/chat)
      │         │
      │         └─ Groq openai/gpt-oss-120b  tool-calling loop (max 3 iter.)
      │               ├─ get_field_health      → fields + scan summary
      │               ├─ get_recent_scans      → scan history
      │               ├─ get_weather_forecast  → Open-Meteo current + 7-day
      │               └─ search_knowledge_base → pgvector top-3 chunks + sources
      │
      ├─► Insight engine  (POST /api/insights/generate)
      │         │
      │         ├─ generateInsights()   deterministic rules → RuleTrigger structs
      │         ├─ narrateInsight()     OpenRouter LLM → farmer-facing text
      │         │       fallback: static template string if LLM call fails
      │         └─ saveInsights()       persist rule_triggered (JSONB) + narrative
      │
      └─► Retrieval  (used internally by vision + chat)
                │
                └─ embedText()    OpenRouter text-embedding-3-small (1536-dim)
                   retrieveRelevant()  SELECT … ORDER BY embedding <=> $1::vector

Neon PostgreSQL + pgvector
  tables: users · scans · fields · insights · ai_calls · scan_cache
          knowledge_chunks(source_file, chunk_index, content, embedding vector(1536))
          schema_migrations  (forward-only migration runner, no external tool)
```

---

## AI Engineering Decisions

Each decision below states what was chosen, what was explicitly rejected, and the reason. These are traceable to specific files.

### (a) Multi-model fallback chain over single-provider lock-in

**Chosen**: [`openrouter.ts`](server/services/openrouter.ts) maintains an ordered model list built at runtime from env vars. If `OPENROUTER_PAID_MODEL` is set, it runs first. On provider rate limiting or availability errors (429, 404, 502, 503, 504) it falls through to the configured free-tier Gemma 4 models. Malformed requests and authentication failures surface immediately. Each model failure is logged to `ai_calls` with latency and error code.

**Rejected**: hard-coding a single provider (e.g. `google/gemini-2.0-flash-001` only). Free-tier models are rate-limited at low traffic; a single-model approach would make the scan feature unavailable whenever the model's quota resets.

**Also rejected**: silent retry-on-any-error. The fallback only triggers on 429 / 404 — authentication errors and malformed-request errors surface immediately rather than exhausting the model list and wasting quota.

### (b) Deterministic rule triggering + LLM narration over pure-LLM insights

**Chosen**: [`insightEngine.ts`](server/services/insightEngine.ts) fires rules against exact threshold values (`precipitationProbability > 60`, severity rank comparison, `health_score` delta). Each rule produces a typed `RuleTrigger` struct containing only real measured values. [`insightNarrator.ts`](server/services/insightNarrator.ts) passes that struct to an LLM with an explicit instruction not to invent numbers, producing natural-language text grounded in the actual metrics.

**Rejected**: asking an LLM to both decide *whether* to fire an insight and *what to say*. That approach is non-deterministic at the trigger level (the same weather data might or might not produce an insight across calls), untestable (no ground truth to assert against), and expensive (every dashboard load would require an LLM call). The current design has zero LLM calls for the rule layer — it is unit-tested like any other business logic.

**Rejected for narration**: permanently static template strings. They are kept as the fallback but are not sufficient as the primary surface — they read as system messages, not as advice.

### (c) Domain-specific safety filter over relying on model refusals

**Chosen**: [`aiSafetyFilter.ts`](server/services/aiSafetyFilter.ts) removes chemical product names, dosages, and schedules from every suspected-disease or uncertain result, including cached results. Vision output is shown as a candidate, and only extracted non-chemical guidance from retrieved bullet points is shown with the source files that contributed it. When no suitable retrieval evidence exists, the UI gives a clear fallback and recommends local extension review. This is a product boundary; it is not pesticide safety validation.

**Rejected**: relying on the model's built-in refusals. Free-tier and fine-tuned open-weight models have inconsistent refusal behaviour for domain-specific chemical names. A `carbofuran`-based recommendation would not reliably trigger a refusal but is acutely hazardous.

**Rejected**: presenting model-generated chemical recommendations as advice. The diagnosis candidate and visible symptom description can still be reviewed without providing chemical application instructions.

### (d) pgvector on existing Postgres over a separate vector DB

**Chosen**: migration `0023` adds `CREATE EXTENSION IF NOT EXISTS vector` to the existing Neon Postgres instance and creates a `knowledge_chunks` table with a `vector(1536)` embedding column and an IVFFlat cosine index. [`retrieval.ts`](server/services/retrieval.ts) queries it with pgvector's `<=>` operator.

**Rejected**: adding Pinecone, Weaviate, or Qdrant as a second infrastructure dependency. The knowledge corpus is 54 chunks (18 documents × ~3 chunks each). IVFFlat with `lists=10` is more than adequate at this scale. Adding a managed vector DB would require a second API key, a second connection pool, a separate billing account, and a separate failure mode.

**Rejected**: storing embeddings in a flat JSON file with in-process cosine search. That approach doesn't scale to a larger corpus, doesn't survive restarts without re-loading, and doesn't allow the SQL-based filtering that future versions will need (e.g. `WHERE crop_type = 'rice'`).

### (e) Per-request tool context scoped to the authenticated user

**Chosen**: the [`ToolContext`](server/services/chatTools.ts) object passed to every `executeTool` call carries the `userId` from the verified JWT. Every tool — `get_field_health`, `get_recent_scans`, `get_weather_forecast`, `search_knowledge_base` — scopes its query to that user. A user can never receive another user's field data through a tool call, regardless of what the LLM requests.

**Rejected**: a global tool context or passing raw user input as a field ID without ownership verification. `getField(ctx.userId, fieldId)` in the executor returns `null` if the field belongs to a different user; the tool returns an error string rather than the field data.

---

## Eval Results

**Withdrawn historical run — not model-quality evidence.** The data below is retained only as an audit trail. Repeated runs reused the scan cache, and model attribution could select the embedding model; do not interpret its accuracy or consistency numbers as a benchmark. The revised harness bypasses cache and records attribution directly, but a new provider-backed run has not yet been collected.

Eval run: **2026-08-09**, 8 labeled images, 3 runs per image.
Run with: `npm run eval:vision -- --runs=3` in `server/` (see [`server/eval/README.md`](server/eval/README.md)).

> Results file: `server/eval/results/2026-08-09T11-12-39-569Z.json` (gitignored; produced by a live harness run against the OpenRouter free-tier model pool).
>
> **Harness behaviour note:** runs 2 and 3 per image are served from the scan cache (populated by run 1 within the same process). This is correct intended behaviour — the cache deduplicates identical image buffers. As a result, `model` and `latencyMs` fields are only populated for run 1 of each image; cache-served runs carry no `ai_calls` row and appear as `undefined` in the JSON. The per-model latency table below covers run-1 calls only.
>
> **Model attribution note:** the `getLatestAiCall` query in the eval harness fetches the most recent `ai_calls` row after each vision call. For images where the pipeline's retrieval step fires, the embedding model row (`openai/text-embedding-3-small`) is written after the vision row and is incorrectly picked up as the "serving model." The vision model used for all calls was `google/gemma-4-26b-a4b-it:free` (primary `google/gemma-4-31b-it:free` returned HTTP 429 for all 8 images).

### Per-image results

| Image | Expected | Got (majority) | Disease match | Severity match | Consistent (3/3 agree) |
|---|---|---|---|---|---|
| tomato_early_blight_01.jpg | Early Blight / Medium | Alternaria Blight (Early Blight) / Medium | ✗‡ | ✓ | ✓ |
| tomato_late_blight_01.jpg | Late Blight / High | Bacterial Soft Rot / High | ✗ | ✓ | ✓ |
| wheat_rust_01.jpg | Wheat Rust / Medium | Rust (likely leaf rust or stem rust) / High | ✗‡ | ✗ | ✓ |
| corn_northern_leaf_blight_01.jpg | Northern Leaf Blight / Low | Corn Leaf Blight (Exserohilum turcicum) / High | ✗† | ✗ | ✓ |
| cotton_bacterial_blight_01.jpg | Bacterial Blight / High | Not a crop image / None | ✗ | ✗ | ✓ |
| rice_blast_01.jpg | Rice Blast / Medium | Possible fungal leaf spot / Low | ✗ | ✗ | ✓ |
| healthy_tomato_01.jpg | Healthy / None | Healthy / None | ✓ | ✓ | ✓ |
| healthy_wheat_01.jpg | Healthy / None | Healthy / None | ✓ | ✓ | ✓ |

† Corn leaf blight (*Exserohilum turcicum*) is the correct causal organism — label mismatch is a naming discrepancy.
‡ Semantically related but strict string match fails (Alternaria Blight is the formal name for early blight; "Rust" is correct genus but label requires "Wheat Rust").

### Summary

| Metric | Value |
|---|---|
| Disease + severity accuracy (strict string match) | 2 / 8 (25.0%) |
| Run-to-run consistency (all 3 runs agree) | 8 / 8 (100.0%) |

### Per-model latency (run-1 calls only; `google/gemma-4-26b-a4b-it:free`)

| Image | Latency (run 1) |
|---|---|
| cotton_bacterial_blight_01.jpg | 5 720 ms |
| healthy_tomato_01.jpg | 10 713 ms |
| healthy_wheat_01.jpg | 48 911 ms |

Latency is dominated by free-tier model queuing, not compute. The primary model (`google/gemma-4-31b-it:free`) returned HTTP 429 on all 8 images; the fallback `google/gemma-4-26b-a4b-it:free` was used throughout. Setting `OPENROUTER_PAID_MODEL` in `.env` reduces typical latency to 2–4 s and eliminates the 429 fallback path.

**Interpretation**: strict-match accuracy on out-of-distribution images from the free-tier model pool is 25%. Semantically the results are better — two additional images produced correct genus/disease answers that fail only on label wording. Healthy-vs-diseased classification is reliable (2/2 correct, both consistent). Run-to-run consistency is 100% (the cache served runs 2–3 from the run-1 result, so consistency reflects the cache deduplication path, not independent LLM sampling). The self-repair path (Zod validation failure → second LLM call) was not exercised — all calls returned valid JSON on the first attempt.

---

## Tech Stack

| Layer | Technology | Notes |
|---|---|---|
| Frontend | React 18 + Vite + TypeScript (strict) | PWA, installable |
| Styling | Tailwind CSS | |
| Backend | Node.js + Express + TypeScript (strict) | |
| AI vision | OpenRouter fallback chain | configured paid model → Gemma 4 31B → Gemma 4 26B A4B |
| AI chat | Groq `openai/gpt-oss-120b` (default) | tool-calling loop, max 3 iterations |
| AI narration | OpenRouter (configurable) | insight narrator, falls back to static template |
| Embeddings | OpenRouter `text-embedding-3-small` | 1536-dim, used for RAG retrieval |
| Vector search | pgvector on Neon Postgres | IVFFlat cosine index, 54 chunks at ingestion |
| Database | Neon PostgreSQL (serverless) | forward-only migration runner, no external tool |
| Scan cache | Postgres `scan_cache` + in-memory LRU | SHA-256 key, 24 h TTL, DB-primary / mem-fallback |
| Auth | JWT access token + HttpOnly refresh cookie | bcryptjs, token rotation, login throttle |
| Email | Nodemailer / SMTP | verification + password reset; console fallback in dev |
| Weather | Open-Meteo | no API key required |
| Validation | Zod | schema enforcement on all AI responses |
| Rate limiting | express-rate-limit | per-IP + per-user-ID layers; Redis-backed when `REDIS_URL` set |
| Logging | pino + pino-http | structured JSON, request-ID correlation, redacted auth headers |
| Testing | Jest + Supertest (server) · Vitest (client) | 199 server tests across 17 suites |

---

## Setup & Run Locally

### Prerequisites

- Node.js 18+
- A [Neon](https://neon.tech) PostgreSQL database (free tier is sufficient)
- An [OpenRouter](https://openrouter.ai) API key (required for vision analysis and embeddings)
- A [Groq](https://console.groq.com) API key (required for chat)

### 1. Clone

```bash
git clone https://github.com/rohanxlabs/farmlens-ai.git
cd farmlens-ai
```

### 2. Environment variables

```bash
cp .env.example .env
```

Minimum required values:

```env
DATABASE_URL=postgresql://user:password@host/dbname
JWT_SECRET=<64-byte hex string>
REFRESH_TOKEN_SECRET=<64-byte hex string>
OPENROUTER_API_KEY=<your key>
GROQ_API_KEY=<your key>
```

Optional but recommended:

```env
# Runs this model first; falls back to free tier if rate-limited
OPENROUTER_PAID_MODEL=google/gemini-2.0-flash-001

# Use a separate narrator model (defaults to OPENROUTER_PAID_MODEL or gemma-4-31b:free)
OPENROUTER_NARRATOR_MODEL=

# Redis for shared rate-limit state across multiple instances
REDIS_URL=redis://...
```

Generate secrets:
```bash
node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"
```

### 3. Install dependencies

```bash
cd server && npm install
cd ../client && npm install
```

### 4. Run locally

```bash
# Terminal 1 — backend (auto-runs DB migrations on first start)
cd server && npm run dev

# Terminal 2 — frontend
cd client && npm run dev
```

Open → `http://localhost:5173`

The server runs DB migrations automatically on startup via `runMigrations()`. pgvector is enabled on the first start if the Neon plan supports it (all paid plans; free tier includes it).

### 5. Seed the knowledge base

```bash
cd server && npm run ingest:knowledge
```

This chunks 18 markdown documents in `server/data/knowledge/`, embeds each chunk with `text-embedding-3-small`, and upserts into `knowledge_chunks`. Re-running is idempotent — unchanged chunks are skipped. Expected output: **54 rows** inserted on first run.

### 6. Run the vision eval harness

Place labeled crop images in `server/eval/images/` matching the filenames in `server/eval/manifest.json`, then:

```bash
cd server && npm run eval:vision
# or with more runs per image:
npm run eval:vision -- --runs=5
```

Results are written to `server/eval/results/<timestamp>.json`.

### 7. Run tests

```bash
cd server && npm test
# 199 tests, 17 suites — all should pass without a live DB
```

---

## License

MIT

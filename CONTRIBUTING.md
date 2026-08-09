# Developer Notes — FarmLens AI

This document records design constraints, non-obvious behaviours, and conventions
that a new contributor would otherwise have to reverse-engineer from the code.

---

## Tool-calling loop cap

**File**: [`server/services/groq.ts`](server/services/groq.ts) — `chatCompletionWithTools()`

The Groq chat endpoint runs a tool-calling loop with a hard cap of **3 iterations**
(`MAX_TOOL_ITERATIONS = 3`). When the cap is reached, one final call is made
*without* tools attached, forcing the model to produce a text reply rather than
another tool request. This prevents infinite loops if the model persistently
requests tools that keep failing.

Each loop iteration — including the cap-breaking final call — is logged to the
`ai_calls` table with `callType: 'chat_with_tools'` and `promptVersion:
'iteration-N'`, so you can see exactly how many hops a given conversation took.

**What this means in practice**: if a user's question requires more than 3 tool
invocations (e.g. `get_field_health` → `get_recent_scans` → `search_knowledge_base`
→ *one more*), the fourth tool call will not happen. The model will answer from
what it gathered in the first three. This is a deliberate trade-off: an unbounded
loop is a DoS vector; 3 hops covers all observed real-world use cases.

**To change the cap**: update `MAX_TOOL_ITERATIONS` in
[`groq.ts`](server/services/groq.ts). The constant is intentionally not an env
var — it is a behavioural contract, not a deployment parameter.

---

## RAG ingestion idempotency

**File**: [`server/scripts/ingestKnowledge.ts`](server/scripts/ingestKnowledge.ts)

Running `npm run ingest:knowledge` multiple times is safe. The script:

1. **SHA-256 hashes each chunk** (not the whole file) before calling the
   embedding API. If a chunk's content matches the stored content, the embedding
   call is skipped and the DB row is left untouched.
2. **Upserts on `(source_file, chunk_index)`** — new chunks are inserted;
   changed chunks are updated; positions that no longer exist (document
   shortened) are deleted via `deleteStaleChunks()`.
3. **`runMigrations()` is called first** — the script creates the
   `knowledge_chunks` table and enables pgvector if they don't exist yet.

**When to re-run**:
- After adding a new `.md` file to `server/data/knowledge/`.
- After editing an existing doc — only the changed chunks will be re-embedded.
- After a DB reset that wipes `knowledge_chunks`.

**Rate limiting**: the script sleeps 200 ms between embedding API calls
(`RATE_LIMIT_DELAY_MS = 200`). On a paid OpenRouter plan this can be removed.
On the free tier it prevents HTTP 429 responses from the embeddings endpoint.

**Vector dimension**: the table column is `vector(1536)`, matching
`text-embedding-3-small`. If you switch embedding models, you must:
1. Drop and recreate the `knowledge_chunks` table with the new dimension.
2. Add a new migration (never edit existing ones — the runner is forward-only).
3. Re-run the ingest script from scratch.

---

## Safety filter fallback path

**File**: [`server/services/aiSafetyFilter.ts`](server/services/aiSafetyFilter.ts)

The safety filter is applied **after** Zod schema validation and **before** the
result is returned to the client or stored in the cache. Two checks run in order:

1. **Banned ingredient check**: the `treatment.pesticide` string is lower-cased
   and checked for substring matches against a 29-entry list of globally banned
   or highly restricted active ingredients (paraquat, chlorpyrifos, DDT, etc.).
   The list is sourced from Rotterdam Convention PIC chemicals, Stockholm
   Convention POPs, EU Regulation 1107/2009, and WHO Class Ia/Ib substances.

2. **Implausible dosage check**: a regex matches concentrations ≥ 100 g or ml
   per litre (e.g. `200g/L`, `500 ml per litre`). Practical field dosages are
   almost always < 10 g/ml per litre; anything three orders of magnitude higher
   is almost certainly a model hallucination.

**On a failed check**: the `disease`, `confidence`, `severity`, and
`affectedArea` fields are preserved unchanged. Only `treatment` is replaced with:
```json
{
  "pesticide": "Consult your local agricultural extension officer for a safe treatment recommendation.",
  "dosage": "N/A",
  "schedule": "N/A"
}
```
The original blocked recommendation is logged at `warn` level with `userId` and
`disease` for audit purposes but is not returned to the client.

**What the filter does not cover**:
- Incorrect disease identification (a labelling problem, not a safety problem).
- Dosage errors that are plausible but wrong (e.g. 5 g/L when 2 g/L is correct).
- Interactions between pesticides (out of scope for a single-recommendation system).

The filter is a backstop, not a substitute for agronomic expertise. The
"consult extension officer" fallback is intentional — it directs the user to
a qualified human rather than leaving them with no advice.

---

## Migration runner

**File**: [`server/db/migrate.ts`](server/db/migrate.ts)

Migrations are plain SQL strings in the `MIGRATIONS` array. The runner tracks
applied versions in a `schema_migrations` table. Rules:

- **Append only** — never edit or delete an existing migration. The runner
  identifies applied migrations by version string; editing one breaks idempotency.
- **Forward-only** — there are no down migrations.
- **Transactional** — each migration runs in a transaction; a failure rolls back
  that migration only and re-throws, causing the server to refuse to start.
- **Naming**: `NNNN_<slug>` where `NNNN` is a zero-padded monotonically
  increasing integer (e.g. `0025_add_crop_type_column`).

Migrations run at server startup via `initDB()` → `runMigrations()`. They are
also called explicitly by the ingest script to ensure the `knowledge_chunks`
table exists before embedding calls are made.

---

## `ai_calls` logging

**File**: [`server/services/aiCallLogger.ts`](server/services/aiCallLogger.ts)

Every LLM call — vision analysis, chat, insight narration, embedding, and tool
execution — inserts a row into the `ai_calls` table via `logAiCall()`. The
insert is fire-and-forget (`.catch(logger.error)`) — a logging failure never
blocks the primary response path.

Columns: `user_id · call_type · model · prompt_version · success · latency_ms ·
error_message · created_at`

The `GET /api/ai/stats` endpoint aggregates this table into per-prompt-version
and per-model success rates and average latencies. In production it is restricted
to the `eval@farmlens.internal` user; in non-production it is open to any
authenticated user.

`call_type` values currently in use:

| Value | Source |
|---|---|
| `vision_analysis` | `openrouter.ts` — main analysis call |
| `chat_with_tools` | `groq.ts` — each chat loop iteration |
| `tool_call:<name>` | `groq.ts` — per tool execution |
| `insight_narration` | `insightNarrator.ts` |
| `embedding` | `retrieval.ts` — both ingest and query-time |

---

## Scan cache

**File**: [`server/services/scanCache.ts`](server/services/scanCache.ts)

Identical image uploads (same visual content regardless of format) share a
single cache key: SHA-256 of the sharp-processed JPEG buffer. The processed
buffer is used — not the raw upload — so a PNG and JPEG of the same photo
produce the same hash.

The cache has two layers:
1. **Postgres `scan_cache` table** (primary) — survives restarts, shared across
   instances. TTL: 24 hours, enforced by `expires_at` column with lazy eviction.
2. **In-memory LRU Map** (fallback) — used when the DB query fails. Cap: 500
   entries. Prevents cache failures from making the feature unavailable.

The cache stores the full `DiseaseAnalysis` object as JSONB. After the RAG
augmentation was added, the cached object includes the `sources[]` array and
the augmented `description`. Old cached entries without these fields are still
valid — the `sources` field is optional in the Zod schema.

---

## Insight engine design contract

**Files**: [`server/services/insightEngine.ts`](server/services/insightEngine.ts),
[`server/services/insightNarrator.ts`](server/services/insightNarrator.ts)

The insight engine has an explicit design split documented in the file header:

> *Insights are triggered deterministically for traceability and cost control;
> narration is LLM-generated for natural language quality.*

**What this means concretely**:
- `generateInsights()` is a pure function: same inputs → same outputs, always.
  It has no async calls, no LLM, and is fully unit-tested.
- `narrateInsight()` is the only async LLM call in the insights path.
  It receives a typed `RuleTrigger` struct (the exact metrics that fired the
  rule) and is explicitly prompted to only reference the numbers it was given.
  If the LLM call fails for any reason, it returns the static `message` string
  from the rule engine as a fallback — the endpoint never returns an error to
  the client due to a narration failure.
- The `ruleTriggered` field (type `RuleTrigger`) is stored as JSONB in the
  `insights` table. This is the audit trail — a future admin query can
  reconstruct exactly which threshold fired for any insight row, independent
  of what the LLM said.

---

## Environment variables reference

See [`.env.example`](.env.example) for full documentation. The minimum set for
local development:

```
DATABASE_URL          # Neon Postgres connection string
JWT_SECRET            # ≥ 32 bytes of entropy
REFRESH_TOKEN_SECRET  # ≥ 32 bytes of entropy
OPENROUTER_API_KEY    # For vision analysis, embeddings, and insight narration
GROQ_API_KEY          # For agentic chat
```

Optional variables that change behaviour:

```
OPENROUTER_PAID_MODEL     # First model in vision fallback chain; skipped if blank
OPENROUTER_NARRATOR_MODEL # Separate model for insight narration; defaults to paid/free
REDIS_URL                 # Enables Redis-backed rate-limit store for multi-instance deploy
LOG_LEVEL                 # pino level: trace | debug | info | warn | error (default: info)
SMTP_HOST / SMTP_*        # Email delivery; prints to console if absent (dev mode)
```

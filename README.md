# FarmLens AI

FarmLens AI is an AI-assisted crop-health decision-support application. It helps a signed-in user review visible crop symptoms, a candidate diagnosis, and an **uncalibrated model confidence estimate**. Retrieved reference material can provide source-backed, non-chemical management guidance. FarmLens does not provide pesticide products, dosage, mixing, or spray-schedule advice. Its results are not a substitute for an agricultural extension specialist.

The app also includes a field-aware Farm Advisor, weather information, and insights triggered by deterministic rules. Insight rule confidence is a heuristic signal strength, not a calibrated probability.

## What it does

- Accepts authenticated crop-image submissions and returns a candidate assessment.
- Validates model output and applies a safety filter before saving and displaying a result.
- Retrieves relevant knowledge from PostgreSQL with pgvector and displays source filenames when suitable evidence is found.
- Gives the authenticated user a chat advisor with four bounded tools: field health, recent scans, weather, and knowledge search.
- Generates field insights from deterministic rules and uses an LLM to narrate them, with a static fallback if narration is unavailable.
- Records structured request and model-call telemetry. Health reports database and migration readiness.

## Architecture

```text
React + Vite client
        │
        ├── POST /api/analyze ── image normalization, model fallback,
        │                       schema validation, safety filter, retrieval
        ├── POST /api/chat ───── Groq tool loop (up to 3 iterations)
        └── /api/insights ────── deterministic rules + optional narration
                    │
             Express + TypeScript
                    │
        PostgreSQL + pgvector
        users, fields, scans, insights, ai_calls, knowledge_chunks
```

The database can be a local pgvector PostgreSQL instance or a compatible hosted PostgreSQL service. Migrations run during server startup. Docker Compose provides local PostgreSQL with pgvector and the server; the Vite client runs on the host.

## Requirements

- Node.js 20 (the CI workflow uses Node 20)
- PostgreSQL with the pgvector extension, either local or hosted
- An OpenRouter API key for vision analysis, embeddings, and optional insight narration
- A Groq API key for Farm Advisor chat

Provider quotas and pricing depend on the accounts and models you configure. The app requires signup and login for protected features.

## Run locally

### 1. Configure the server

Copy `.env.example` to `server/.env`, then set `DATABASE_URL`, `JWT_SECRET`, `REFRESH_TOKEN_SECRET`, `OPENROUTER_API_KEY`, and `GROQ_API_KEY`. Generate separate local secrets with:

```bash
node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"
```

The local database URL must point to PostgreSQL with pgvector enabled. To use the Compose database, start it from the repository root:

```bash
docker compose up -d db
```

Then use `DATABASE_URL=postgresql://farmlens:farmlens@localhost:5432/farmlens` in `server/.env`.

### 2. Install dependencies

Run from the repository root:

```bash
npm --prefix server ci
npm --prefix client ci
```

### 3. Start the app

In one terminal:

```bash
npm --prefix server run dev
```

In another terminal:

```bash
npm --prefix client run dev
```

Open `http://localhost:5173`. Check server and database readiness at `http://localhost:5000/api/health`; a ready response includes `"status":"ok"`, `"db":"connected"`, and `"schema":"ready"`.

### 4. Try the main flow

1. Create an account or log in.
2. Add a field and select its crop type.
3. Upload a crop image and review the candidate assessment, visible symptoms, and any retrieved sources.
4. Ask Farm Advisor about a field, recent scans, weather, or a knowledge topic.
5. Generate an insight and inspect its underlying rule and signals.
6. Review server logs for request IDs, model calls, and tool success or failure.

### 5. Load the knowledge corpus

With the server environment configured and the database reachable, run:

```bash
npm --prefix server run ingest:knowledge
```

The script chunks the Markdown files under `server/data/knowledge/`, embeds them through OpenRouter, and upserts them into `knowledge_chunks`. It reports successful and failed work; a failed or partial ingestion exits visibly with an error. The number of chunks can change when source documents change.

## Quality checks

The current local checks passed with:

- Server: 23 test suites, 230 tests
- Client: 8 test files, 55 tests
- Server and client production builds
- Built server startup and readiness smoke check
- Server and client lint commands (they report existing warnings)

CI uses the committed npm lockfiles and runs install, lint, typecheck, tests, builds, and a built-server startup/readiness smoke check.

## Vision evaluation status

The old eight-image result is withdrawn as model-quality evidence. Its repeated runs reused the scan cache and its model attribution could select the embedding model. The revised harness bypasses the cache and records per-call model attribution, but the labeled images are local and gitignored, and no new provider-backed evaluation report has been collected. Do not use the historical accuracy or consistency figures as a benchmark.

To run an evaluation, add labeled images to `server/eval/images/`, update `server/eval/manifest.json` with label provenance, then run:

```bash
npm --prefix server run eval:vision -- --runs=3
```

See [`server/eval/README.md`](server/eval/README.md) for the manifest and output details. The current small dataset is a smoke test, not evidence of broad crop-disease accuracy.

## Project boundaries

- A vision result is a candidate assessment, not a confirmed diagnosis.
- Model confidence is not statistically calibrated.
- Retrieved references can support non-chemical guidance; they do not verify pesticide labels or local regulations.
- The deterministic insight engine is a rule-based decision aid, not a probability model.
- The project targets reproducible local use and evaluation. It makes no deployment or clinical/agronomic certification claim.

## License

MIT

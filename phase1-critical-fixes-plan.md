# Phase 1 — Critical Fixes Plan  ✅ COMPLETE

## Overview

Fix all six critical production-blocking issues identified in the audit.
Every change is a surgical, targeted fix — no refactors, no new features.
The goal is a state where the application can be safely deployed to Render.

**Scope:** `server/` and `client/` — configuration, auth, rate limiting, DB schema, model pinning.
**Non-goals:** Tests, CI/CD, UI changes, new features, refactoring.

---

## Sub-Tasks

---

### Sub-Task 1 — Fix CORS: dev-only, env-driven

**Status:** `[x] done`

**Intent**
CORS is currently hardcoded to `http://localhost:5173` in `server/index.ts`.
In production the backend serves the React build at the same origin, so no CORS header is needed.
In development the Vite dev server runs on a different port, so CORS must be allowed.
We guard the CORS middleware behind `NODE_ENV !== 'production'`.

**Expected Outcomes**
- In `development`: cross-origin requests from `http://localhost:5173` are allowed.
- In `production`: no CORS middleware is applied (same-origin, Express serves the React build).
- No hardcoded origin string anywhere in the codebase.

**Todo List**
1. In `server/index.ts`, wrap the `cors()` middleware call in an `if (process.env.NODE_ENV !== 'production')` guard.
2. Inside that guard, read the origin from `process.env.CORS_ORIGIN` with a default fallback of `'http://localhost:5173'` (dev only).
3. Remove the unconditional `app.use(cors(...))` call that currently exists.
4. Add `CORS_ORIGIN=http://localhost:5173` to `.env.example`.

**Relevant Context**
- File: `server/index.ts` lines 17–20 — current hardcoded cors call.
- The production static file serving block is already guarded by `NODE_ENV === 'production'` at line 50.

---

### Sub-Task 2 — Fix JWT secret: remove insecure fallback

**Status:** `[x] done`

**Intent**
`server/services/sessionToken.ts` line 3 falls back to the string `'dev-secret-change-me'`
if `JWT_SECRET` is not set. In production this means all tokens can be forged by anyone
who reads the source code. The server must refuse to start if `JWT_SECRET` is absent
in any non-development environment.

**Expected Outcomes**
- If `JWT_SECRET` env var is missing in `production`, the server throws and exits at startup.
- In `development`, a console warning is printed but a dev-only fallback is still used
  (so local dev without a `.env` still works).
- The insecure default string `'dev-secret-change-me'` is gone from production paths.

**Todo List**
1. In `server/services/sessionToken.ts`, replace the simple `||` fallback with an explicit check:
   - If `process.env.NODE_ENV === 'production'` and `JWT_SECRET` is not set → `throw new Error(...)`.
   - Otherwise (dev/test) → warn to console and use `'dev-secret-insecure'` as fallback.
2. Add `JWT_SECRET=` to `.env.example` with a comment explaining it must be set in production.

**Relevant Context**
- File: `server/services/sessionToken.ts` lines 1–3.

---

### Sub-Task 3 — Add rate limiting to sensitive endpoints

**Status:** `[x] done`

**Intent**
`/api/analyze` and `/api/chat` each trigger an OpenRouter API call that consumes paid quota.
Without rate limiting any user (authenticated or not) can drain the API key.
`express-rate-limit` is the standard Express solution — no new major dependency needed.

**Expected Outcomes**
- `/api/analyze` is limited to a reasonable number of requests per IP per window
  (e.g. 10 requests per 15 minutes).
- `/api/chat` is limited similarly (e.g. 20 requests per 15 minutes).
- All other routes are unaffected.
- When a limit is exceeded, the server returns `429 Too Many Requests` with a JSON error body.

**Todo List**
1. Add `express-rate-limit` to `server/package.json` dependencies.
2. Add `@types/express-rate-limit` if needed (the package ships its own types).
3. In `server/routes/analyze.ts`, create a rate limiter instance and apply it to the route.
4. In `server/routes/chat.ts`, create a rate limiter instance and apply it to the route.
5. Configure `windowMs` and `max` as constants at the top of each route file (easy to tune later).
6. Set `standardHeaders: true` and `legacyHeaders: false` so clients receive `Retry-After` headers.

**Relevant Context**
- File: `server/routes/analyze.ts` — POST `/api/analyze`.
- File: `server/routes/chat.ts` — POST `/api/chat`.

---

### Sub-Task 4 — Scope scans to authenticated users

**Status:** `[x] done`

**Intent**
The `scans` table has no `user_id` column. Every user sees the same 10 most recent
scans from anyone. The decision is: require auth on `/api/analyze`, save scans with
`user_id NOT NULL`, and return only the calling user's scans from `GET /api/scans`.

This involves:
- A DB schema change (add `user_id` column, add FK to `users`)
- Protecting `POST /api/analyze` with `requireAuth` middleware
- Passing `user.id` into `saveScan()`
- Filtering `getScans()` by `user_id`
- Protecting `GET /api/scans` with `requireAuth`
- Updating the client to send the Bearer token on both calls

**Expected Outcomes**
- `scans` table has a `user_id VARCHAR(255) NOT NULL REFERENCES users(id)` column.
- `POST /api/analyze` returns `401` if no valid JWT is present.
- `GET /api/scans` returns only the calling user's scans (newest 10).
- The client passes `Authorization: Bearer <token>` on both API calls.
- Unauthenticated users are redirected to login before they can scan (already enforced
  by `ProtectedRoute`, but now the API also enforces it).

**Todo List**
1. In `server/db.ts`, update `initDB()` to add `user_id VARCHAR(255) NOT NULL REFERENCES users(id)` to the `CREATE TABLE IF NOT EXISTS scans` statement. Since the table may already exist, also add an `ALTER TABLE scans ADD COLUMN IF NOT EXISTS user_id VARCHAR(255) REFERENCES users(id)` statement that runs after `CREATE TABLE`.
2. Update `saveScan()` signature in `server/db.ts` to accept `userId: string` and include it in the `INSERT`.
3. Update `getScans()` in `server/db.ts` to accept `userId: string` and add `WHERE user_id = ${userId}` to the query.
4. In `server/index.ts`, apply `requireAuth` middleware to `GET /api/scans` and pass `req.user.id` to `getScans()`.
5. In `server/routes/analyze.ts`, apply `requireAuth` middleware to the POST handler. Pass `req.user.id` to `saveScan()`.
6. In `client/src/pages/Home.tsx`, update the `fetch('/api/analyze', ...)` call to include the `Authorization` header from `localStorage.getItem('farmlens_token')`.
7. In `client/src/components/ScanHistory.tsx`, update the `fetch('/api/scans')` call to include the `Authorization` header.

**Relevant Context**
- File: `server/db.ts` — `initDB()`, `saveScan()`, `getScans()`.
- File: `server/index.ts` lines 37–47 — `GET /api/scans` handler.
- File: `server/routes/analyze.ts` — POST handler.
- File: `server/middleware/auth.ts` — `requireAuth` + `AuthedRequest` interface already exist.
- File: `client/src/pages/Home.tsx` line 25 — fetch call to `/api/analyze`.
- File: `client/src/components/ScanHistory.tsx` line 56 — fetch call to `/api/scans`.
- Token key in localStorage: `'farmlens_token'` (from `AuthContext.tsx`).

---

### Sub-Task 5 — Pin AI model to a vision-capable model

**Status:** `[x] done`

**Intent**
Both `server/services/openrouter.ts` and `server/routes/chat.ts` use `model: 'openrouter/free'`
— a dynamic alias that can resolve to any model OpenRouter has available for free,
including models with no vision support. This makes disease detection unreliable and
non-reproducible. We pin to explicit, vision-capable model IDs and move them to env vars
so they can be swapped without a code change.

**Expected Outcomes**
- `openrouter.ts` uses a pinned vision model (e.g. `google/gemini-flash-1.5` or
  `meta-llama/llama-3.2-11b-vision-instruct:free`) read from `OPENROUTER_VISION_MODEL` env var.
- `chat.ts` uses a pinned chat model (e.g. `mistralai/mistral-7b-instruct:free`) read from
  `OPENROUTER_CHAT_MODEL` env var.
- Both fall back to sensible free-tier defaults if the env vars are not set.
- `HTTP-Referer` hardcoded dev URL in `chat.ts` is moved to an env var or removed.
- `.env.example` documents both new variables.

**Todo List**
1. In `server/services/openrouter.ts`, replace the hardcoded `'openrouter/free'` string with
   `process.env.OPENROUTER_VISION_MODEL || 'google/gemini-flash-1.5'`.
2. In `server/routes/chat.ts`, replace the hardcoded `'openrouter/free'` string with
   `process.env.OPENROUTER_CHAT_MODEL || 'mistralai/mistral-7b-instruct:free'`.
3. In `server/routes/chat.ts`, replace the hardcoded `'HTTP-Referer': 'http://localhost:5173'`
   with `process.env.APP_URL || 'http://localhost:5173'`.
4. Add `OPENROUTER_VISION_MODEL=`, `OPENROUTER_CHAT_MODEL=`, and `APP_URL=` to `.env.example`
   with comments.

**Relevant Context**
- File: `server/services/openrouter.ts` line 49 — `model: 'openrouter/free'`.
- File: `server/routes/chat.ts` line 35 — `HTTP-Referer` hardcoded; line 39 — `model: 'openrouter/free'`.

---

### Sub-Task 6 — Fix static file path and create .env.example

**Status:** `[x] done`

**Intent**
Two housekeeping items that block a clean production deployment:

1. `server/index.ts` line 52 uses `path.join(__dirname, '../../client/dist')`.
   When TypeScript compiles to `server/dist/index.js`, `__dirname` resolves to `server/dist/`,
   making the relative path `../../client/dist` resolve to the wrong location.
   The correct path from `server/dist/` to `client/dist/` is `../../client/dist` — actually this
   needs verification against the real build output structure, so the fix is to use an env var
   `CLIENT_DIST_PATH` with a sensible default, making it configurable for Render.

2. The README references `.env.example` but no such file exists in the repo.
   All previous sub-tasks add entries to `.env.example` — this sub-task creates the file
   with all required and optional variables documented.

**Expected Outcomes**
- `server/index.ts` production static file path is configurable via `CLIENT_DIST_PATH` env var.
- `.env.example` exists at the repo root with all env vars documented.
- README is updated to reference the correct env var names (`OPENROUTER_API_KEY` not `GEMINI_API_KEY`).

**Todo List**
1. In `server/index.ts`, replace the hardcoded `path.join(__dirname, '../../client/dist')` with
   `process.env.CLIENT_DIST_PATH || path.join(__dirname, '../../client/dist')` in both the
   `express.static()` and `res.sendFile()` calls.
2. Create `.env.example` at the repo root with all variables from sub-tasks 1–5 plus
   `DATABASE_URL`, `PORT`, `NODE_ENV`, and `CLIENT_DIST_PATH` — each with a comment.
3. In `README.md`, update the env var table: replace `GEMINI_API_KEY` with `OPENROUTER_API_KEY`,
   add the new variables, and fix the setup instructions to reference `.env.example` correctly.
4. In `README.md`, update the folder structure section to remove the reference to the deleted
   `gemini.ts` file and replace it with the actual `openrouter.ts`.

**Relevant Context**
- File: `server/index.ts` lines 51–58 — production static file serving block.
- File: `README.md` lines 43–49 (tech stack table), 56–75 (folder structure), 95–99 (env setup).


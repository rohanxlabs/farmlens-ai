# FarmLens AI — Database Backup & Recovery Strategy

## Provider

FarmLens AI uses **Neon** (serverless Postgres). Neon manages physical storage on AWS S3 and
provides its own continuous backup mechanism — there is no manual `pg_dump` cron job required
for baseline protection.

---

## Neon's Built-in Protection

| Feature | Detail |
|---|---|
| **Continuous WAL archival** | Every write is streamed to S3 in real time |
| **Point-in-time restore (PITR)** | Restore to any second within the retention window |
| **Retention window** | Free tier: **7 days** / Pro tier: **30 days** |
| **Branch snapshots** | Every Neon branch is an instant zero-copy snapshot |
| **Geo-replication** | Available on Business plan (cross-region read replicas) |

---

## RTO / RPO Targets

| Target | Value | How it is met |
|---|---|---|
| **RPO** (max data loss) | < 1 minute | Continuous WAL streaming to S3 |
| **RTO** (max restore time) | < 30 minutes | PITR restores in < 5 min for typical DB size; DNS/env update adds ~20 min |

---

## Restore Procedure (Neon PITR)

1. Open the [Neon Console](https://console.neon.tech) → select the **farmlens-ai** project.
2. Navigate to **Branches** → select the `main` branch.
3. Click **Restore** → choose **Point-in-time** and enter the target timestamp (UTC).
4. Neon will create a **new branch** at that point in time (non-destructive — the original branch
   is untouched).
5. Verify data integrity on the restored branch using a throwaway connection string.
6. If the restore is correct, swap the `DATABASE_URL` environment variable in the deployment
   environment (Render / Railway / Vercel) to point to the restored branch's connection string.
7. Redeploy the server (or restart the process) so the new pool picks up the new `DATABASE_URL`.
8. After confirming production is healthy, delete the original (corrupted) branch.

> **Tip:** use `psql $RESTORED_URL -c "SELECT COUNT(*) FROM scans;"` as a quick sanity check
> before swapping traffic.

---

## Supplemental Logical Backups (Optional but Recommended for Pro/Enterprise)

For an additional safety net (e.g. migrating away from Neon, or satisfying compliance audits),
schedule a nightly `pg_dump` via a GitHub Actions cron job or a Render cron service:

```bash
# Example — runs at 02:00 UTC daily
pg_dump "$DATABASE_URL" \
  --format=custom \
  --no-acl \
  --no-owner \
  --file="backup-$(date +%Y%m%d).dump"
```

Upload the dump to an S3 bucket or Cloudflare R2 with a 90-day lifecycle rule.

---

## Environment Variables Required for Restore

```
DATABASE_URL=postgres://...   # updated to the restored branch connection string
```

All other env vars (`JWT_SECRET`, `REFRESH_TOKEN_SECRET`, `OPENROUTER_API_KEY`, SMTP vars)
are stored in the deployment platform's secret manager and do **not** need to be changed during
a DB restore.

---

## Monitoring & Alerting

- **Neon dashboard** exposes storage usage, connection count, and compute metrics.
- Set a Neon **alert** for storage > 80 % of quota to avoid write-stop events.
- The server logs `pool.totalCount`, `pool.idleCount`, and `pool.waitingCount` are available
  via `pool` from `server/db/pool.ts` — hook these into your APM tool (Datadog / Better Uptime)
  for connection-pool exhaustion alerts.

---

## Checklist — Before Going Live

- [ ] Confirm Neon PITR retention is set to **30 days** (requires Pro plan)
- [ ] Verify at least one manual PITR restore has been tested end-to-end
- [ ] Set up nightly `pg_dump` to S3 / R2 with 90-day retention
- [ ] Add a Neon storage alert at 80 % quota
- [ ] Document the restore runbook URL in the team wiki / on-call handbook
- [ ] Confirm `DATABASE_URL` is stored in the deployment platform's secret manager (not in `.env` committed to git)

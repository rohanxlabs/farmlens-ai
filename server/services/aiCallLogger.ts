import { pool } from '../db/pool'

export interface AiCallEntry {
  userId: string | undefined
  callType: string
  model: string
  promptVersion: string
  success: boolean
  latencyMs: number
  errorMessage?: string
}

export function logAiCall(entry: AiCallEntry): void {
  pool
    .query(
      `INSERT INTO ai_calls (user_id, call_type, model, prompt_version, success, latency_ms, error_message)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        entry.userId ?? null,
        entry.callType,
        entry.model,
        entry.promptVersion,
        entry.success,
        entry.latencyMs,
        entry.errorMessage ?? null,
      ]
    )
    .catch((err) => console.error('Failed to log AI call:', err))
}

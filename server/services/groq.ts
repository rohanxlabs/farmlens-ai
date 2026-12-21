import Groq from 'groq-sdk'
import { analyzeImage as analyzeImageOpenRouter } from './openrouter'
import { logAiCall } from './aiCallLogger'
import type { ToolContext } from './chatTools'
import { CHAT_TOOL_DEFINITIONS, executeTool } from './chatTools'

function getClient(): Groq {
  const apiKey = process.env.GROQ_API_KEY
  if (!apiKey) {
    throw new Error('GROQ_API_KEY not configured in environment variables')
  }
  return new Groq({ apiKey })
}

// ── Chat ─────────────────────────────────────────────────────────────────────

export type ChatMessage = {
  role: 'user' | 'assistant' | 'system'
  content: string
}

export async function chatCompletion(messages: ChatMessage[]): Promise<string> {
  const groq = getClient()
  const completion = await groq.chat.completions.create({
    model: process.env.GROQ_CHAT_MODEL || 'openai/gpt-oss-120b',
    messages,
    max_tokens: 300
  })
  return completion.choices[0]?.message?.content || 'Sorry, I could not generate a response.'
}

// ── Agentic tool-calling loop ─────────────────────────────────────────────────

const CHAT_MODEL = () => process.env.GROQ_CHAT_MODEL || 'openai/gpt-oss-120b'
const MAX_TOOL_ITERATIONS = 3

export function getToolResultError(result: string): string | undefined {
  try {
    const parsed = JSON.parse(result) as { error?: unknown }
    return parsed && typeof parsed === 'object' && typeof parsed.error === 'string'
      ? parsed.error
      : undefined
  } catch {
    return undefined
  }
}

/**
 * Sends `messages` to the model with the standard chat tools available.
 * If the model requests tool calls the executor is invoked, the result is
 * appended, and the model is called again — up to MAX_TOOL_ITERATIONS times.
 *
 * Each API call (including tool-augmented ones) is logged to `ai_calls` using
 * the same logAiCall pattern as analyzeImage.
 */
export async function chatCompletionWithTools(
  messages: ChatMessage[],
  ctx: ToolContext
): Promise<string> {
  const groq = getClient()
  const model = CHAT_MODEL()

  // Build a mutable message list that the Groq SDK accepts
  type GroqMessage = Groq.Chat.Completions.ChatCompletionMessageParam
  const msgs: GroqMessage[] = messages as GroqMessage[]

  for (let iteration = 0; iteration < MAX_TOOL_ITERATIONS; iteration++) {
    const t0 = Date.now()
    let completion: Groq.Chat.Completions.ChatCompletion
    let callError: string | undefined

    try {
      completion = await groq.chat.completions.create({
        model,
        messages: msgs,
        tools: CHAT_TOOL_DEFINITIONS,
        tool_choice: 'auto',
        max_tokens: 600
      })
    } catch (err) {
      callError = err instanceof Error ? err.message : String(err)
      logAiCall({
        userId: ctx.userId,
        callType: 'chat_with_tools',
        model,
        promptVersion: `iteration-${iteration}`,
        success: false,
        latencyMs: Date.now() - t0,
        errorMessage: callError
      })
      throw err
    }

    const latencyMs = Date.now() - t0
    const choice = completion.choices[0]

    // success: true — the catch always rethrows, so reaching here means the call succeeded
    logAiCall({
      userId: ctx.userId,
      callType: 'chat_with_tools',
      model,
      promptVersion: `iteration-${iteration}`,
      success: true,
      latencyMs,
      errorMessage: callError
    })

    // No tool calls requested — return the final reply
    if (choice.finish_reason !== 'tool_calls' || !choice.message.tool_calls?.length) {
      return choice.message.content || 'Sorry, I could not generate a response.'
    }

    // Append the assistant's tool-call turn to the conversation
    msgs.push(choice.message as GroqMessage)

    // Execute each requested tool and append results
    for (const toolCall of choice.message.tool_calls) {
      const toolT0 = Date.now()
      let toolResult: string
      let toolError: string | undefined
      try {
        const argsValue: unknown = JSON.parse(toolCall.function.arguments || '{}')
        if (!argsValue || typeof argsValue !== 'object' || Array.isArray(argsValue)) {
          throw new Error('Tool arguments must be a JSON object')
        }
        const args = argsValue as Record<string, unknown>
        toolResult = await executeTool(toolCall.function.name, args, ctx)
        toolError = getToolResultError(toolResult)
      } catch (err) {
        toolError = err instanceof Error ? err.message : String(err)
        toolResult = JSON.stringify({ error: toolError })
      }
      const toolLatency = Date.now() - toolT0

      logAiCall({
        userId: ctx.userId,
        callType: `tool_call:${toolCall.function.name}`,
        model,
        promptVersion: 'v1',
        success: toolError === undefined,
        latencyMs: toolLatency,
        errorMessage: toolError,
      })

      msgs.push({
        role: 'tool',
        tool_call_id: toolCall.id,
        content: toolResult
      })
    }
  }

  // Reached iteration cap — do one final call without tools to force a reply
  const t0 = Date.now()
  const fallback = await groq.chat.completions.create({
    model,
    messages: msgs,
    max_tokens: 600
  })
  logAiCall({
    userId: ctx.userId,
    callType: 'chat_with_tools',
    model,
    promptVersion: `iteration-${MAX_TOOL_ITERATIONS}-final`,
    success: true,
    latencyMs: Date.now() - t0
  })
  return fallback.choices[0]?.message?.content || 'Sorry, I could not generate a response.'
}

// ── Vision / Crop Analysis — delegated to OpenRouter ─────────────────────────

export interface DiseaseAnalysis {
  disease: string
  confidence: number
  severity: string
  affectedArea: string
  treatment: {
    pesticide: string
    dosage: string
    schedule: string
  }
  description: string
}

// Re-export so callers keep the same import surface
export { analyzeImageOpenRouter as analyzeImage }

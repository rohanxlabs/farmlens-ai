const mockCreateCompletion = jest.fn()
const mockExecuteTool = jest.fn()
const mockLogAiCall = jest.fn()

jest.mock('groq-sdk', () => jest.fn().mockImplementation(() => ({
  chat: { completions: { create: mockCreateCompletion } },
})))
jest.mock('../services/chatTools', () => ({
  CHAT_TOOL_DEFINITIONS: [{ type: 'function', function: { name: 'get_recent_scans' } }],
  executeTool: (...args: unknown[]) => mockExecuteTool(...args),
}))
jest.mock('../services/aiCallLogger', () => ({ logAiCall: (...args: unknown[]) => mockLogAiCall(...args) }))

import { chatCompletionWithTools, getToolResultError } from '../services/groq'

const toolCompletion = (argumentsJson = '{}') => ({
  choices: [{
    finish_reason: 'tool_calls',
    message: {
      role: 'assistant',
      content: null,
      tool_calls: [{
        id: 'call-1',
        type: 'function',
        function: { name: 'get_recent_scans', arguments: argumentsJson },
      }],
    },
  }],
})

const finalCompletion = (content = 'Done.') => ({
  choices: [{ finish_reason: 'stop', message: { role: 'assistant', content } }],
})

describe('chat tool execution telemetry', () => {
  beforeEach(() => {
    mockCreateCompletion.mockReset()
    mockExecuteTool.mockReset()
    mockLogAiCall.mockReset()
    delete process.env.GROQ_API_KEY
    process.env.GROQ_API_KEY = 'test-key'
  })

  it('logs a tool exception as a failed tool call', async () => {
    mockCreateCompletion.mockResolvedValueOnce(toolCompletion()).mockResolvedValueOnce(finalCompletion())
    mockExecuteTool.mockRejectedValueOnce(new Error('malformed arguments'))

    await chatCompletionWithTools([{ role: 'user', content: 'recent scans' }], { userId: 'user-1' })

    const toolLog = mockLogAiCall.mock.calls.map(call => call[0])
      .find(entry => entry.callType === 'tool_call:get_recent_scans')
    expect(toolLog).toMatchObject({ success: false, errorMessage: 'malformed arguments' })
  })

  it('logs a structured error result as a failed tool call', async () => {
    mockCreateCompletion.mockResolvedValueOnce(toolCompletion()).mockResolvedValueOnce(finalCompletion())
    mockExecuteTool.mockResolvedValueOnce(JSON.stringify({ error: 'Field not found' }))

    await chatCompletionWithTools([{ role: 'user', content: 'field status' }], { userId: 'user-1' })

    const toolLog = mockLogAiCall.mock.calls.map(call => call[0])
      .find(entry => entry.callType === 'tool_call:get_recent_scans')
    expect(toolLog).toMatchObject({ success: false, errorMessage: 'Field not found' })
  })

  it('stops tool use after three iterations and makes one final no-tools call', async () => {
    mockCreateCompletion
      .mockResolvedValueOnce(toolCompletion())
      .mockResolvedValueOnce(toolCompletion())
      .mockResolvedValueOnce(toolCompletion())
      .mockResolvedValueOnce(finalCompletion('Capped.'))
    mockExecuteTool.mockResolvedValue(JSON.stringify({ scans: [] }))

    await expect(chatCompletionWithTools([{ role: 'user', content: 'check scans' }], { userId: 'user-1' }))
      .resolves.toBe('Capped.')

    expect(mockCreateCompletion).toHaveBeenCalledTimes(4)
    expect(mockCreateCompletion.mock.calls.slice(0, 3).every(call => call[0].tools)).toBe(true)
    expect(mockCreateCompletion.mock.calls[3][0].tools).toBeUndefined()
  })
})

describe('getToolResultError', () => {
  it('extracts structured errors and ignores successful or non-JSON results', () => {
    expect(getToolResultError('{"error":"invalid args"}')).toBe('invalid args')
    expect(getToolResultError('{"scans":[]}')).toBeUndefined()
    expect(getToolResultError('not-json')).toBeUndefined()
  })
})

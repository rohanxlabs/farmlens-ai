/**
 * server/services/logger.ts
 *
 * Central pino logger instance. All application code imports from here
 * so the log format (JSON in production, pretty-printed in dev) is controlled
 * in one place.
 *
 * Usage:
 *   import logger from './services/logger'
 *   logger.info({ userId, fieldId }, 'Field created')
 *   logger.error({ err, requestId }, 'Failed to save scan')
 *
 * Child loggers (bind persistent fields without repeating them):
 *   const routeLog = logger.child({ route: 'analyze' })
 */

import pino from 'pino'

const IS_PROD = process.env.NODE_ENV === 'production'
const IS_TEST = process.env.NODE_ENV === 'test'

const logger = pino({
  // In test, silence logs so jest output stays clean.
  // In development, use pino-pretty for human-readable coloured output.
  // In production, emit newline-delimited JSON for log collectors (Datadog, Loki, etc.).
  level: IS_TEST ? 'silent' : (process.env.LOG_LEVEL || 'info'),
  ...(!IS_PROD && !IS_TEST
    ? {
        transport: {
          target: 'pino-pretty',
          options: {
            colorize:        true,
            translateTime:   'HH:MM:ss.l',   // e.g. 15:43:29.377
            ignore:          'pid,hostname',  // keep output compact in dev
            messageKey:      'message',
            singleLine:      false,
          },
        },
      }
    : {}),
  // Redact sensitive fields so they never appear in logs
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      'body.password',
      'body.token',
    ],
    censor: '[REDACTED]',
  },
  // Standard timestamp
  timestamp: pino.stdTimeFunctions.isoTime,
  // Map pino's "msg" to "message" for Datadog/Loki compatibility
  messageKey: 'message',
  // Include hostname and pid in production so multi-instance logs are distinguishable
  base: IS_PROD ? { pid: process.pid, host: process.env.HOSTNAME } : { pid: process.pid },
})

export default logger

import type { Config } from 'jest'

const config: Config = {
  testEnvironment: 'node',
  testMatch: ['**/__tests__/**/*.test.ts'],
  setupFiles: ['<rootDir>/__tests__/setup.ts'],
  clearMocks: true,
  transform: {
    '^.+\\.tsx?$': ['ts-jest', { diagnostics: false }]
  },
  // ── Coverage configuration ────────────────────────────────────────────────
  // Run with: npx jest --coverage
  // Collect from all source files, including those not yet directly tested.
  collectCoverageFrom: [
    'routes/**/*.ts',
    'services/**/*.ts',
    'middleware/**/*.ts',
    '!services/groq.ts',       // thin re-export wrapper — covered via mock
    '!services/openrouter.ts', // external HTTP — tested via integration mocks
    '!services/weather.ts',    // external HTTP — covered via weather.integration test
    '!services/aiCallLogger.ts', // fire-and-forget logger — no logic to unit test
  ],
  coverageThreshold: {
    global: {
      lines:     60,
      functions: 60,
      branches:  50,
      statements: 60,
    },
  },
}

export default config

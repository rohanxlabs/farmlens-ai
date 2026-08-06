// Global test environment setup
// Set env vars before any module is loaded
process.env.NODE_ENV = 'test'
process.env.JWT_SECRET = 'test-secret-for-jest'
process.env.REFRESH_TOKEN_SECRET = 'test-refresh-secret-for-jest'
process.env.DATABASE_URL = 'postgresql://test:test@localhost/test'
process.env.OPENROUTER_API_KEY = 'test-api-key'

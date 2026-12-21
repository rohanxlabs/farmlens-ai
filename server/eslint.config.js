// @ts-check
import js from '@eslint/js'
import tseslint from 'typescript-eslint'

export default tseslint.config(
  // ── Base JS recommended rules ───────────────────────────────────────────────
  js.configs.recommended,

  // ── TypeScript recommended rules ────────────────────────────────────────────
  ...tseslint.configs.recommended,

  // ── Project-wide settings ──────────────────────────────────────────────────
  {
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      // No silent any escapes — use unknown + type narrowing instead
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-non-null-assertion': 'warn',
      '@typescript-eslint/consistent-type-imports': ['warn', { prefer: 'type-imports' }],
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
    },
  },

  // ── Test-file overrides ────────────────────────────────────────────────────
  {
    files: ['__tests__/**/*.ts'],
    rules: {
      '@typescript-eslint/no-explicit-any': 'off',
      // Tests use require() to get a fresh module reference after jest.mock() resets
      '@typescript-eslint/no-require-imports': 'off',
    },
  },

  // ── Script overrides — dev scripts don't need strict type safety ──────────
  {
    files: ['scripts/**/*.ts'],
    rules: {
      '@typescript-eslint/no-explicit-any': 'off',
    },
  },

  // ── Ignore patterns ────────────────────────────────────────────────────────
  // eslint.config.js itself and plain .js files are not part of the TS project
  {
    ignores: ['dist/**', 'node_modules/**', '*.js', '**/*.mjs'],
  },
)

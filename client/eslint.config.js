// @ts-check
import js from '@eslint/js'
import tseslint from 'typescript-eslint'
import reactHooks from 'eslint-plugin-react-hooks'

export default tseslint.config(
  // ── Base JS recommended rules ───────────────────────────────────────────────
  js.configs.recommended,

  // ── TypeScript recommended rules (type-aware) ───────────────────────────────
  ...tseslint.configs.recommended,

  // ── React hooks rules ──────────────────────────────────────────────────────
  {
    plugins: { 'react-hooks': reactHooks },
    rules: reactHooks.configs.recommended.rules,
  },

  // ── Project-wide settings ──────────────────────────────────────────────────
  {
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      // Disallow type-unsafe any casts — the gaps this config was added to fix
      '@typescript-eslint/no-explicit-any': 'error',
      // Allow non-null assertions (!) where the dev has verified safety
      '@typescript-eslint/no-non-null-assertion': 'warn',
      // Consistent imports
      '@typescript-eslint/consistent-type-imports': ['warn', { prefer: 'type-imports' }],
      // Unused vars are caught by tsc; keep ESLint rule as a secondary net
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
    },
  },

  // ── Test-file overrides (relax some rules in __tests__) ────────────────────
  {
    files: ['src/__tests__/**/*.{ts,tsx}'],
    rules: {
      // Tests legitimately use unknown casts for mocking
      '@typescript-eslint/no-explicit-any': 'off',
    },
  },

  // ── Ignore patterns ────────────────────────────────────────────────────────
  {
    ignores: ['dist/**', 'node_modules/**', 'src/vite-env.d.ts'],
  },
)

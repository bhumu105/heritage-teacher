import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  globalIgnores(['dist', 'node_modules.nosync']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
  },
  {
    // shadcn/ui primitives export variant helpers next to components, and the
    // auth module exports its provider alongside the hook. Fast refresh just
    // does a full reload for these files, which is fine.
    files: ['src/components/ui/**/*.tsx', 'src/hooks/useAuth.tsx'],
    rules: { 'react-refresh/only-export-components': 'off' },
  },
])

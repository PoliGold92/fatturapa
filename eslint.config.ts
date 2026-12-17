import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import { defineConfig } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default defineConfig(
  { ignores: ['dist', 'coverage', 'reports', 'node_modules', 'site/dist'] },
  js.configs.recommended,
  tseslint.configs.strictTypeChecked,
  tseslint.configs.stylisticTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        project: ['./tsconfig.json', './tsconfig.node.json', './site/tsconfig.json'],
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/consistent-type-exports': 'error',
      '@typescript-eslint/explicit-module-boundary-types': 'error',
      '@typescript-eslint/no-import-type-side-effects': 'error',
      eqeqeq: ['error', 'always'],
      'no-console': 'error',
      'no-eval': 'error',
      'no-implied-eval': 'error',
      'no-new-func': 'error',
    },
  },
  {
    // Library code must stay runtime-agnostic: browser globals only, no Node.js APIs.
    files: ['src/**/*.ts'],
    languageOptions: { globals: globals.browser },
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            { regex: '^node:', message: 'Library code must not depend on Node.js built-ins.' },
            {
              regex: '^(@angular|react|react-dom|vue|svelte)(/|$)',
              message: 'Library code must stay framework-agnostic.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['*.config.ts', 'site/vite.config.ts'],
    languageOptions: { globals: globals.node },
  },
  {
    // The documentation site runs in the browser and may use framework-free DOM code.
    files: ['site/src/**/*.ts'],
    languageOptions: { globals: globals.browser },
    rules: { 'no-restricted-imports': 'off' },
  },
  {
    files: ['src/**/*.{test,spec}.ts'],
    rules: { '@typescript-eslint/no-non-null-assertion': 'off' },
  },
  prettier,
);

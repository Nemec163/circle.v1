import { FlatCompat } from '@eslint/eslintrc';
import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const compat = new FlatCompat({
  baseDirectory: import.meta.dirname,
  recommendedConfig: js.configs.recommended,
});

const nextAdminConfig = compat
  .config({
    extends: ['next/core-web-vitals', 'next/typescript'],
    settings: {
      next: {
        rootDir: 'apps/admin/',
      },
    },
  })
  .map((config) => ({
    ...config,
    files: ['apps/admin/**/*.{js,mjs,cjs,ts,tsx}'],
  }));

export default [
  {
    ignores: [
      '**/dist/**',
      '**/coverage/**',
      '**/node_modules/**',
      '**/.next/**',
      '**/.expo/**',
      '**/.playwright-cli/**',
      '**/output/**',
      'mobile_2026/mobile_2026.bundle.js',
      '.next/**',
      '.omx/**',
      '**/.omx/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  ...nextAdminConfig,
  {
    files: ['**/*.{js,mjs,cjs,ts,tsx}'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: {
        ...globals.browser,
        ...globals.node,
      },
    },
    rules: {
      'no-console': 'off',
    },
  },
  {
    files: ['**/*.d.ts'],
    rules: {
      '@typescript-eslint/triple-slash-reference': 'off',
    },
  },
];

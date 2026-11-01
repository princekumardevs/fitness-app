// @ts-check
/** @type {import("eslint").Linter.Config} */
module.exports = {
  root: true,
  parser: '@typescript-eslint/parser',
  parserOptions: {
    ecmaVersion: 'latest',
    sourceType: 'module',
    ecmaFeatures: { jsx: true },
  },
  plugins: ['@typescript-eslint', 'react', 'react-hooks'],
  extends: [
    'eslint:recommended',
    'plugin:@typescript-eslint/recommended',
    'plugin:react/recommended',
    'plugin:react-hooks/recommended',
  ],
  settings: {
    react: { version: 'detect' },
  },
  rules: {
    '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
    '@typescript-eslint/explicit-module-boundary-types': 'off',
    'react/react-in-jsx-scope': 'off',
  },
  overrides: [
    {
      // Node / API files — no browser globals
      files: ['apps/api/**/*.ts'],
      env: { node: true, browser: false },
    },
    {
      // Shared package — no DOM
      files: ['packages/shared/**/*.ts'],
      env: { node: true, browser: false },
    },
    {
      // Web app — browser globals
      files: ['apps/web/**/*.{ts,tsx}'],
      env: { browser: true, node: false },
    },
    {
      // Test files — allow any
      files: ['**/*.test.ts', '**/*.test.tsx', '**/*.spec.ts'],
      rules: {
        '@typescript-eslint/no-explicit-any': 'off',
      },
    },
  ],
  ignorePatterns: ['dist/', 'node_modules/', 'coverage/', '.husky/'],
};


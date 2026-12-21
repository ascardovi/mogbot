/**
 * Lint for the code outside `src/`: the wire protocol the desktop and phone
 * share, the relay services and the Chrome extension. `pnpm lint` covers the
 * desktop app (eslint.config.js) and `mobile/` has its own.
 *
 *   pnpm lint:other
 */
import eslint from '@eslint/js';
import tseslint from 'typescript-eslint';

const readonly = (names) => Object.fromEntries(names.map((name) => [name, 'readonly']));

export default tseslint.config(
  { ignores: ['**/node_modules/**', '**/*.gen.ts', '**/agentKeyPackShards*.ts'] },
  eslint.configs.recommended,
  tseslint.configs.recommended,
  {
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },
  // A promise nobody waits for loses its error: checked where types say so.
  {
    files: ['packages/*/src/**/*.ts', 'services/*/src/**/*.ts'],
    ignores: ['**/*.test.ts', '**/*.d.ts'],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      '@typescript-eslint/await-thenable': 'error',
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': 'error',
    },
  },
  {
    files: ['**/*.{js,mjs}'],
    languageOptions: {
      globals: readonly([
        'Buffer',
        'TextEncoder',
        'URL',
        'WebSocket',
        'chrome',
        'clearInterval',
        'clearTimeout',
        'console',
        'crypto',
        'document',
        'fetch',
        'process',
        'setInterval',
        'setTimeout',
        'window',
      ]),
    },
  }
);

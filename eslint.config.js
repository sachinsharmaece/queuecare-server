import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import { defineConfig } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';

// Patterns match the import string, not the resolved file, so two gaps need covering:
// NodeNext requires the .js extension ('**/platform/db/collections' does not match
// '../platform/db/collections.js'), and a file inside src/platform/ reaches the module
// as '../db/collections.js' without 'platform/' appearing in the string at all.
const rawDbModules = [
  '**/platform/db/collections',
  '**/platform/db/collections.js',
  '**/platform/db/client',
  '**/platform/db/client.js',
  '**/db/collections',
  '**/db/collections.js',
  '**/db/client',
  '**/db/client.js',
];

export default defineConfig(
  { ignores: ['dist', 'coverage', 'node_modules', 'generated'] },

  js.configs.recommended,
  tseslint.configs.recommended,
  prettier,

  {
    languageOptions: {
      globals: globals.node,
    },
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', ignoreRestSiblings: true },
      ],
      '@typescript-eslint/no-explicit-any': 'error',
      'no-console': 'error',
      eqeqeq: ['error', 'always', { null: 'ignore' }],
    },
  },

  // CLAUDE.md R01: collection handles exist only inside src/repositories/, so every
  // query passes through the repository base class that injects tenantId.
  {
    files: ['src/**/*.ts'],
    ignores: ['src/repositories/**', 'src/platform/db/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: rawDbModules,
              message:
                'Collection handles are only available inside src/repositories/. ' +
                'Use a repository so tenantId is injected — CLAUDE.md R01.',
            },
          ],
        },
      ],
      // no-restricted-imports does not see dynamic import(), which would otherwise
      // be a quiet way around the rule above.
      'no-restricted-syntax': [
        'error',
        {
          selector: 'ImportExpression[source.value=/(^|\\/)db\\/(collections|client)(\\.js)?$/]',
          message:
            'Collection handles are only available inside src/repositories/. ' +
            'Use a repository so tenantId is injected — CLAUDE.md R01.',
        },
      ],
    },
  },
);

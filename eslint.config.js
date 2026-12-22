// eslint-disable-next-line import/no-nodejs-modules
import path from 'node:path';

// eslint-disable-next-line import/no-nodejs-modules
import { fileURLToPath } from 'node:url';
import config from '@rubensworks/eslint-config';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export default config([
  {
    files: [ '**/*.ts' ],
    languageOptions: {
      parserOptions: {
        tsconfigRootDir: __dirname,
        project: [ './tsconfig.eslint.json' ],
      },
    },
  },
  {
    rules: {
      'unicorn/no-useless-undefined': [
        'error',
        { checkArguments: false },
      ],
      'import/extensions': 'off',

      // Default
      'unicorn/consistent-destructuring': 'off',
      'unicorn/no-array-callback-reference': 'off',

      'ts/naming-convention': 'off',
      'ts/no-unsafe-return': 'off',
      'ts/no-unsafe-argument': 'off',
      'ts/no-unsafe-assignment': 'off',

      'ts/no-require-imports': [ 'error', { allow: [
        'process/',
        'is-stream',
        'readable-stream-node-to-web',
      ]}],
      'ts/no-var-requires': [ 'error', { allow: [
        'process/',
        'is-stream',
        'readable-stream-node-to-web',
      ]}],
    },
  },
  {
    // Specific rules for NodeJS-specific files
    files: [
      '**/test/**/*.ts',
      'scripts/**/*.ts',
    ],
    rules: {
      'import/no-nodejs-modules': 'off',
      'ts/no-require-imports': 'off',
      'ts/no-var-requires': 'off',
      // Only looks for a declaration of `expect` in the innermost scope,
      // so it flags the test context's `expect` when used inside a nested function
      'vitest/prefer-importing-vitest-globals': 'off',
      // Most loops generate tests from fixtures, named after the fixture.
      // `it.each` does not pass the test context, and `it.for` quotes and truncates `$name` in titles.
      'vitest/prefer-each': 'off',
    },
  },
  {
    // Named after their package subpath, since componentsjs-generator resolves subpath imports by file name
    files: [ 'packages/{algebra,ast}-types-sparql/lib/sparql-1-*.ts' ],
    rules: {
      'unicorn/filename-case': 'off',
    },
  },
  {
    files: [
      '**/*.md',
      '**/*.md/*.ts',
    ],
    rules: {
      'unused-imports/no-unused-imports-ts': 'off',
      'ts/no-require-imports': 'off',
      'ts/no-var-requires': 'off',
    },
  },
  {
    ignores: [
      'documentation',
      '**/*.mjs',
    ],
  },
], { enableVitest: true });

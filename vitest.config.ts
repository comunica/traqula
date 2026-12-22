/// <reference types="vitest" />

// eslint-disable-next-line import/no-nodejs-modules
import path from 'node:path';
import { defineConfig } from 'vite';
import type { Reporter } from 'vitest/reporters';

const root = path.resolve();

/**
 * Fail the benchmark run when a benchmark throws, which vitest reports as pending while still exiting successfully,
 * or when no benchmark ran, such as when a name pattern matches none.
 */
const failedBenchmarkReporter: Reporter = {
  onTestRunEnd(testModules) {
    const ranBenchmarks = testModules
      .flatMap(testModule => [ ...testModule.children.allTests() ])
      .filter(benchmark => benchmark.options.mode === 'run');
    const failedBenchmarks = ranBenchmarks
      .filter(benchmark => benchmark.result().state !== 'passed')
      .map(benchmark => benchmark.fullName);
    if (ranBenchmarks.length === 0) {
      process.stderr.write('No benchmark ran\n');
      process.exitCode = 1;
    } else if (failedBenchmarks.length > 0) {
      process.stderr.write(`Failed benchmarks: ${failedBenchmarks.join(', ')}\n`);
      process.exitCode = 1;
    }
  },
};

/**
 * Redirect every @traqula/* import through vite's TypeScript transform so that
 * coverage is measured on the original source files regardless of whether a
 * test imports by package name or by relative path.  Longer/more-specific
 * names must come before any name that is a prefix of theirs (e.g.
 * rules-sparql-1-1-adjust before rules-sparql-1-1) because vite applies the
 * first matching alias.
 */
const workspaceAliases: Record<string, string> = {
  '@traqula/algebra-transformations-1-1': path.resolve(root, 'packages/algebra-transformations-1-1/lib/index.ts'),
  '@traqula/algebra-transformations-1-2': path.resolve(root, 'packages/algebra-transformations-1-2/lib/index.ts'),
  '@traqula/algebra-types-sparql/sparql-1-1': path.resolve(root, 'packages/algebra-types-sparql/lib/sparql-1-1.ts'),
  '@traqula/algebra-types-sparql/sparql-1-2': path.resolve(root, 'packages/algebra-types-sparql/lib/sparql-1-2.ts'),
  '@traqula/algebra-types-sparql': path.resolve(root, 'packages/algebra-types-sparql/lib/index.ts'),
  '@traqula/ast-types-sparql/sparql-1-1': path.resolve(root, 'packages/ast-types-sparql/lib/Sparql11types.ts'),
  '@traqula/ast-types-sparql/sparql-1-2': path.resolve(root, 'packages/ast-types-sparql/lib/sparql12Types.ts'),
  '@traqula/ast-types-sparql': path.resolve(root, 'packages/ast-types-sparql/lib/index.ts'),
  '@traqula/ast-sparql-1-1': path.resolve(root, 'packages/ast-sparql-1-1/lib/index.ts'),
  '@traqula/ast-sparql-1-2': path.resolve(root, 'packages/ast-sparql-1-2/lib/index.ts'),
  '@traqula/chevrotain': path.resolve(root, 'packages/chevrotain/lib/index.ts'),
  '@traqula/core-ast': path.resolve(root, 'packages/core-ast/lib/index.ts'),
  '@traqula/core': path.resolve(root, 'packages/core/lib/index.ts'),
  '@traqula/generator-rules-sparql-1-1': path.resolve(root, 'packages/generator-rules-sparql-1-1/lib/index.ts'),
  '@traqula/generator-rules-sparql-1-2': path.resolve(root, 'packages/generator-rules-sparql-1-2/lib/index.ts'),
  '@traqula/rules-sparql-1-1-adjust': path.resolve(root, 'packages/rules-sparql-1-1-adjust/lib/index.ts'),
  '@traqula/rules-sparql-1-1': path.resolve(root, 'packages/rules-sparql-1-1/lib/index.ts'),
  '@traqula/rules-sparql-1-2': path.resolve(root, 'packages/rules-sparql-1-2/lib/index.ts'),
  '@traqula/test-utils': path.resolve(root, 'packages/test-utils/lib/index.ts'),
  '@traqula/algebra-sparql-1-1': path.resolve(root, 'engines/algebra-sparql-1-1/lib/index.ts'),
  '@traqula/algebra-sparql-1-2': path.resolve(root, 'engines/algebra-sparql-1-2/lib/index.ts'),
  '@traqula/generator-sparql-1-1': path.resolve(root, 'engines/generator-sparql-1-1/lib/index.ts'),
  '@traqula/generator-sparql-1-2': path.resolve(root, 'engines/generator-sparql-1-2/lib/index.ts'),
  '@traqula/parser-sparql-1-1-adjust': path.resolve(root, 'engines/parser-sparql-1-1-adjust/lib/index.ts'),
  '@traqula/parser-sparql-1-1': path.resolve(root, 'engines/parser-sparql-1-1/lib/index.ts'),
  '@traqula/parser-sparql-1-2': path.resolve(root, 'engines/parser-sparql-1-2/lib/index.ts'),
};

export default defineConfig({
  resolve: {
    alias: workspaceAliases,
  },
  test: {
    coverage: {
      enabled: true,
      provider: 'v8',
      include: [
        'packages/*/lib/**/*.ts',
        'engines/*/lib/**/*.ts',
        'scripts/lib/**/*.ts',
      ],
      exclude: [
        // CJS-only entry point compiled by tsconfig.cjs.json; cannot be loaded in the
        // ESM Vitest context so coverage is gathered indirectly via the cjs.test.ts artifact test.
        '**/indexCjs.ts',
      ],
      thresholds: {
        lines: 100,
        functions: 100,
        branches: 100,
        statements: 100,
      },
    },
    include: [
      'engines/*/test/**/*.test.ts',
      'packages/*/test/**/*.test.ts',
      'scripts/test/**/*.test.ts',
    ],
    typecheck: {
      enabled: true,
      // The root tsconfig.json only references the packages, so tsc would check no files through it.
      tsconfig: './tsconfig.typetests.json',
      include: [
        '**/test/**/*.types.test.ts',
      ],
    },
    benchmark: {
      exclude: [
        '**/node_modules/**',
        '**/dist/**',
      ],
      reporters: [ 'default', failedBenchmarkReporter ],
    },
  },
});

import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'vitest';
import type { BenchmarkResult, VitestBenchmarkReport } from '../lib/benchmarkResults.ts';
import {
  getBenchmarkResults,
  readFastestBenchmarkResults,
  renderComparisonComment,
  toGithubActionBenchmark,
} from '../lib/benchmarkResults.ts';

const report: VitestBenchmarkReport = {
  files: [{
    groups: [
      {
        fullName: 'engines/parser/test/regression.bench.ts > parser > nested',
        benchmarks: [{ name: 'parse', mean: 2, rme: 1.25 }],
      },
      {
        fullName: 'engines/parser/test/regression.bench.ts',
        benchmarks: [{ name: 'top-level', mean: 3, rme: 0.5 }],
      },
    ],
  }],
};

const options = {
  headSha: '0123456789abcdef',
  baseSha: 'fedcba9876543210',
  runUrl: 'https://example.org/run',
  historyUrl: 'https://example.org/history',
};

function result(name: string, mean: number): BenchmarkResult {
  return { name, mean, relativeMarginOfError: 2 };
}

describe('benchmarkResults', () => {
  describe('getBenchmarkResults', () => {
    it('names results after their describe blocks without the file path', ({ expect }) => {
      expect(getBenchmarkResults(report)).toEqual([
        { name: 'parser > nested > parse', mean: 2, relativeMarginOfError: 1.25 },
        { name: 'top-level', mean: 3, relativeMarginOfError: 0.5 },
      ]);
    });

    it('rejects benchmark names that are not unique', ({ expect }) => {
      const group = report.files[0].groups[0];
      expect(() => getBenchmarkResults({ files: [{ groups: [ group, group ]}]}))
        .toThrow(`Benchmark name 'parser > nested > parse' is not unique, rename its describe block or benchmark`);
    });

    it('rejects benchmarks that failed, which have no mean', ({ expect }) => {
      const failedReport: VitestBenchmarkReport = {
        files: [{
          groups: [{
            fullName: 'engines/parser/test/regression.bench.ts > parser',
            benchmarks: [{ name: 'parse', rme: 0 }],
          }],
        }],
      };
      expect(() => getBenchmarkResults(failedReport))
        .toThrow(`Benchmark 'parser > parse' failed, see the error in the vitest output`);
      expect(getBenchmarkResults(failedReport, { skipFailedBenchmarks: true })).toEqual([]);
    });
  });

  describe('readFastestBenchmarkResults', () => {
    it('keeps the fastest result of each benchmark across the reports in a directory', ({ expect }) => {
      const directory = mkdtempSync(join(tmpdir(), 'traqula-benchmark-'));
      const otherRunReport: VitestBenchmarkReport = {
        files: [{
          groups: [
            {
              fullName: 'engines/parser/test/regression.bench.ts > parser > nested',
              benchmarks: [{ name: 'parse', mean: 4, rme: 3 }],
            },
            {
              fullName: 'engines/parser/test/regression.bench.ts',
              benchmarks: [{ name: 'top-level', mean: 1, rme: 2 }],
            },
          ],
        }],
      };
      writeFileSync(join(directory, '1.json'), JSON.stringify(otherRunReport));
      writeFileSync(join(directory, '2.json'), JSON.stringify(report));
      writeFileSync(join(directory, 'notes.txt'), 'not a report');
      expect(readFastestBenchmarkResults(directory)).toEqual([
        { name: 'parser > nested > parse', mean: 2, relativeMarginOfError: 1.25 },
        { name: 'top-level', mean: 1, relativeMarginOfError: 2 },
      ]);
    });

    it('returns no results for an empty or absent directory', ({ expect }) => {
      const directory = mkdtempSync(join(tmpdir(), 'traqula-benchmark-'));
      expect(readFastestBenchmarkResults(directory)).toEqual([]);
      expect(readFastestBenchmarkResults(join(directory, 'absent'))).toEqual([]);
    });
  });

  describe('toGithubActionBenchmark', () => {
    it('converts results to the customSmallerIsBetter format', ({ expect }) => {
      expect(toGithubActionBenchmark([ result('parse', 1.5) ])).toEqual([
        { name: 'parse', unit: 'ms', value: 1.5, range: '±2.0%' },
      ]);
    });
  });

  describe('renderComparisonComment', () => {
    it('marks slower and faster benchmarks and lists missing ones', ({ expect }) => {
      const comment = renderComparisonComment(
        [ result('slower', 1.2), result('faster', 1), result('unchanged', 1.0049), result('added', 1) ],
        [ result('slower', 1), result('faster', 1.2), result('unchanged', 1), result('removed', 1) ],
        options,
      );
      expect(comment).toBe(`<!-- performance-comparison -->

# Benchmark results

:warning: At least 20% slower than on the base commit: 1 of 3 benchmarks.

| Benchmark | Current: 0123456 | Base: fedcba9 | Ratio |
|-|-|-|-|
| \`added\` | 1 ms ±2.0% | missing |  |
| \`faster\` | 1 ms ±2.0% | 1.2 ms ±2.0% | 0.83 :rocket: |
| \`removed\` | missing | 1 ms ±2.0% |  |
| \`slower\` | 1.2 ms ±2.0% | 1 ms ±2.0% | 1.20 :warning: |
| \`unchanged\` | 1 ms ±2.0% | 1 ms ±2.0% | 1.00 |

Measured by [this CI run](https://example.org/run). See also the [history on the main branch](https://example.org/history).
`);
    });

    it('reports when no benchmark is slower', ({ expect }) => {
      expect(renderComparisonComment([ result('parse', 1) ], [ result('parse', 1) ], options))
        .toContain('No benchmark is at least 20% slower than on the base commit.');
    });

    it('reports when no benchmark can be compared', ({ expect }) => {
      expect(renderComparisonComment([ result('parse', 1) ], [], options))
        .toContain('No benchmark has a result on the base commit to compare with.');
    });

    it('marks ratios as they are rounded', ({ expect }) => {
      expect(renderComparisonComment([ result('parse', 1.196) ], [ result('parse', 1) ], options))
        .toContain('| 1.20 :warning: |');
    });
  });
});

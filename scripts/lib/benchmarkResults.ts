import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * A benchmark result, named after its describe blocks and benchmark, with its mean duration in milliseconds.
 */
export interface BenchmarkResult {
  name: string;
  mean: number;
  relativeMarginOfError: number;
}

/**
 * The part of a `vitest bench --outputJson` report that is used here.
 */
export interface VitestBenchmarkReport {
  files: {
    groups: {
      fullName: string;
      benchmarks: { name: string; mean?: number; rme: number }[];
    }[];
  }[];
}

/**
 * An entry of the `customSmallerIsBetter` format of github-action-benchmark.
 */
export interface GithubActionBenchmarkEntry {
  name: string;
  unit: string;
  value: number;
  range: string;
}

/**
 * The commits and links that a comparison comment refers to.
 */
export interface ComparisonOptions {
  headSha: string;
  baseSha: string;
  runUrl: string;
  historyUrl: string;
}

/**
 * Ratio of the mean durations from which a benchmark is marked as slower or faster than on the base commit.
 */
export const SIGNIFICANT_RATIO = 1.2;

/**
 * How to read benchmark reports.
 */
export interface ReadOptions {
  /**
   * Leave out failed benchmarks instead of failing, such as those of a base commit that a pull request fixes.
   */
  skipFailedBenchmarks?: boolean;
}

/**
 * Flatten a vitest benchmark report into results, named without their file path.
 * @param report - The parsed `vitest bench --outputJson` report.
 * @param options - How to read the report.
 * @returns The results, in report order.
 */
export function getBenchmarkResults(report: VitestBenchmarkReport, options: ReadOptions = {}): BenchmarkResult[] {
  const results = report.files.flatMap(file => file.groups.flatMap((group) => {
    const describeBlocks = group.fullName.split(' > ').slice(1);
    return group.benchmarks.flatMap((benchmark) => {
      const name = [ ...describeBlocks, benchmark.name ].join(' > ');
      // Vitest reports a benchmark that throws without a mean, but still exits successfully
      if (benchmark.mean === undefined) {
        if (options.skipFailedBenchmarks) {
          return [];
        }
        throw new Error(`Benchmark '${name}' failed, see the error in the vitest output`);
      }
      return [{ name, mean: benchmark.mean, relativeMarginOfError: benchmark.rme }];
    });
  }));
  const names = new Set<string>();
  for (const { name } of results) {
    if (names.has(name)) {
      throw new Error(`Benchmark name '${name}' is not unique, rename its describe block or benchmark`);
    }
    names.add(name);
  }
  return results;
}

/**
 * Read the `vitest bench --outputJson` reports of repeated runs, keeping the fastest result of each benchmark,
 * as noise on the machine only slows a run down.
 * @param directory - The directory of the report files, absent if there are no results.
 * @param options - How to read the reports.
 * @returns The fastest result of each benchmark, in report order.
 */
export function readFastestBenchmarkResults(directory: string, options: ReadOptions = {}): BenchmarkResult[] {
  const fastestByName = new Map<string, BenchmarkResult>();
  const reportFiles = existsSync(directory) ? readdirSync(directory).filter(file => file.endsWith('.json')).sort() : [];
  for (const reportFile of reportFiles) {
    for (const result of getBenchmarkResults(JSON.parse(readFileSync(join(directory, reportFile), 'utf8')), options)) {
      if (result.mean < (fastestByName.get(result.name)?.mean ?? Number.POSITIVE_INFINITY)) {
        fastestByName.set(result.name, result);
      }
    }
  }
  return [ ...fastestByName.values() ];
}

/**
 * Convert results to the `customSmallerIsBetter` format of github-action-benchmark.
 * @param results - The benchmark results.
 * @returns The entries to store in the performance history.
 */
export function toGithubActionBenchmark(results: BenchmarkResult[]): GithubActionBenchmarkEntry[] {
  return results.map(result => ({
    name: result.name,
    unit: 'ms',
    value: result.mean,
    range: `±${formatPercentage(result.relativeMarginOfError)}`,
  }));
}

/**
 * Render a markdown comment that compares the results of a pull request with those of its base commit.
 * @param headResults - The results of the pull request.
 * @param baseResults - The results of the base commit, empty if it has no benchmarks.
 * @param options - The commits and links to refer to.
 * @returns The comment, starting with a marker by which it can be found and updated.
 */
export function renderComparisonComment(
  headResults: BenchmarkResult[],
  baseResults: BenchmarkResult[],
  options: ComparisonOptions,
): string {
  const headByName = new Map(headResults.map(result => [ result.name, result ]));
  const baseByName = new Map(baseResults.map(result => [ result.name, result ]));
  const names = [ ...new Set([ ...headByName.keys(), ...baseByName.keys() ]) ].sort();
  let comparedCount = 0;
  let slowerCount = 0;
  const rows = names.map((name) => {
    const head = headByName.get(name);
    const base = baseByName.get(name);
    let ratio = '';
    if (head && base) {
      comparedCount++;
      // Rounded as shown, so a ratio shown as the threshold is marked as well
      const headToBaseRatio = Number((head.mean / base.mean).toFixed(2));
      ratio = headToBaseRatio.toFixed(2);
      if (headToBaseRatio >= SIGNIFICANT_RATIO) {
        slowerCount++;
        ratio += ' :warning:';
      } else if (headToBaseRatio <= 1 / SIGNIFICANT_RATIO) {
        ratio += ' :rocket:';
      }
    }
    return `| \`${name}\` | ${formatResult(head)} | ${formatResult(base)} | ${ratio} |`;
  });
  const significantPercentage = formatPercentage((SIGNIFICANT_RATIO - 1) * 100, 0);
  let summary = `No benchmark is at least ${significantPercentage} slower than on the base commit.`;
  if (comparedCount === 0) {
    summary = 'No benchmark has a result on the base commit to compare with.';
  } else if (slowerCount > 0) {
    summary = `:warning: At least ${significantPercentage} slower than on the base commit: ${slowerCount} of ${comparedCount} benchmarks.`;
  }
  return [
    '<!-- performance-comparison -->',
    '',
    '# Benchmark results',
    '',
    summary,
    '',
    `| Benchmark | Current: ${options.headSha.slice(0, 7)} | Base: ${options.baseSha.slice(0, 7)} | Ratio |`,
    '|-|-|-|-|',
    ...rows,
    '',
    `Measured by [this CI run](${options.runUrl}). See also the [history on the main branch](${options.historyUrl}).`,
    '',
  ].join('\n');
}

function formatResult(result: BenchmarkResult | undefined): string {
  return result ?
    `${Number(result.mean.toPrecision(3))} ms ±${formatPercentage(result.relativeMarginOfError)}` :
    'missing';
}

function formatPercentage(percentage: number, fractionDigits = 1): string {
  return `${percentage.toFixed(fractionDigits)}%`;
}

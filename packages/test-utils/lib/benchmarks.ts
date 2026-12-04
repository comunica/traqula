/* eslint-disable import/no-nodejs-modules */
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { readFile } from './fileUtils.js';
import { getStaticFilePath } from './generators/utils.js';

/**
 * The fixed benchmark workloads per language, as `<name>/<version>` directories in `statics/benchmarks/<language>`.
 */
export const benchmarkWorkloads = <const> {
  sparql: [ 'ldbc-snb-interactive/v1', 'sib-examples/v1', 'wikidata-logs/v1' ],
};

export type BenchmarkLanguage = keyof typeof benchmarkWorkloads;

export type BenchmarkWorkload<Language extends BenchmarkLanguage> = typeof benchmarkWorkloads[Language][number];

/**
 * Options for the regression benchmarks, measuring each for at least 1 second so slow workloads get enough samples.
 */
export const regressionBenchmarkOptions = { time: 1000 };

/**
 * Read the queries of a benchmark workload, which never change so that results stay comparable over time.
 * @param language - The language of the workload.
 * @param workload - The workload to read.
 * @returns The queries, ordered by file name.
 */
export async function readBenchmarkWorkload<Language extends BenchmarkLanguage>(
  language: Language,
  workload: BenchmarkWorkload<Language>,
): Promise<string[]> {
  const workloadDirectory = getStaticFilePath('benchmarks', language, workload);
  const queryFiles = readdirSync(workloadDirectory).sort();
  return Promise.all(queryFiles.map(file => readFile(join(workloadDirectory, file))));
}

/**
 * Keep the queries that every compared engine processes without throwing, so that they are compared on one workload.
 * @param queries - The queries to filter.
 * @param processorsOfQuery - The functions that must accept a query, one per compared engine.
 * @returns The accepted queries, in their original order.
 */
export function filterAcceptedQueries(
  queries: string[],
  processorsOfQuery: ((query: string) => unknown)[],
): string[] {
  return queries.filter((query) => {
    try {
      for (const processQuery of processorsOfQuery) {
        processQuery(query);
      }
      return true;
    } catch {
      return false;
    }
  });
}

/**
 * Create a benchmark function that processes every item of a workload.
 * @param items - The items of the workload.
 * @param processItem - The function to benchmark on each item.
 * @returns A function that calls `processItem` on every item.
 */
export function processEach<T>(items: T[], processItem: (item: T) => unknown): () => void {
  return () => {
    for (const item of items) {
      processItem(item);
    }
  };
}

/* eslint-disable import/no-nodejs-modules */
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { readFile } from './fileUtils.js';
import { getStaticFilePath } from './generators/utils.js';

/**
 * The fixed benchmark workloads, as `<name>/<version>` directories in `statics/benchmarks`.
 */
export const benchmarkWorkloads = <const> [ 'ldbc-snb-interactive/v1', 'sib-examples/v1', 'wikidata-logs/v1' ];

export type BenchmarkWorkload = typeof benchmarkWorkloads[number];

/**
 * Options for the regression benchmarks, measuring each for at least 2 seconds so slow workloads get enough samples.
 */
export const regressionBenchmarkOptions = { time: 2000 };

/**
 * Read the queries of a benchmark workload, which never change so that results stay comparable over time.
 * @param workload - The workload to read.
 * @returns The queries, ordered by file name.
 */
export async function readBenchmarkWorkload(workload: BenchmarkWorkload): Promise<string[]> {
  const workloadDirectory = getStaticFilePath('benchmarks', workload);
  const queryFiles = readdirSync(workloadDirectory).filter(file => file.endsWith('.sparql')).sort();
  return Promise.all(queryFiles.map(file => readFile(join(workloadDirectory, file))));
}

/**
 * Keep the queries that a function processes without throwing, so that compared libraries share one workload.
 * @param queries - The queries to filter.
 * @param processQuery - The function that must accept a query, such as the parser of another library.
 * @returns The accepted queries, in their original order.
 */
export function filterAcceptedQueries(queries: string[], processQuery: (query: string) => unknown): string[] {
  return queries.filter((query) => {
    try {
      processQuery(query);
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

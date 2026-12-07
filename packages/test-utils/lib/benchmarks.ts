/* eslint-disable import/no-nodejs-modules */
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { readFileSync } from './fileUtils.js';
import { getStaticFilePath } from './generators/utils.js';

/**
 * The fixed benchmark workloads per language, as `<name>/<version>` directories in `statics/benchmarks/<language>`
 * that hold one query per file with the extension of the language.
 */
export const benchmarkWorkloads = <const> {
  sparql: {
    queryFileExtension: '.sparql',
    workloads: [ 'ldbc-snb-interactive/v1', 'sib-examples/v1', 'traqula-problematic/v1', 'wikidata-logs/v1' ],
  },
};

export type BenchmarkLanguage = keyof typeof benchmarkWorkloads;

/**
 * Options for the regression benchmarks, measuring each for at least 1 second so slow workloads get enough samples.
 */
export const regressionBenchmarkOptions = { time: 1000 };

/**
 * Read the benchmark workloads of a language, which never change so that results stay comparable over time.
 * @param language - The language of the workloads.
 * @returns Each workload with its queries, ordered by file name.
 */
export function readBenchmarkWorkloads(language: BenchmarkLanguage): [string, string[]][] {
  const { queryFileExtension, workloads } = benchmarkWorkloads[language];
  return workloads.map((workload): [string, string[]] => {
    const workloadDirectory = getStaticFilePath('benchmarks', language, workload);
    const queryFiles = readdirSync(workloadDirectory).filter(file => file.endsWith(queryFileExtension)).sort();
    return [ workload, queryFiles.map(file => readFileSync(join(workloadDirectory, file))) ];
  });
}

/**
 * Create a benchmark function that processes every item of a workload, and fails on an empty workload,
 * which would only measure an empty loop.
 * @param items - The items of the workload.
 * @param processItem - The function to benchmark on each item.
 * @returns A function that calls `processItem` on every item.
 */
export function processEach<T>(items: T[], processItem: (item: T) => unknown): () => void {
  return () => {
    if (items.length === 0) {
      throw new Error('The benchmark has no items to process');
    }
    for (const item of items) {
      processItem(item);
    }
  };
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
 * Create benchmarks that compare engines on the queries that all of them accept.
 * @param queries - The queries of the workload.
 * @param processorByBenchmarkName - The function that each benchmark runs on every query, keyed by benchmark name.
 * @returns The name and function of each benchmark.
 */
export function compareOnAcceptedQueries(
  queries: string[],
  processorByBenchmarkName: Record<string, (query: string) => unknown>,
): [string, () => void][] {
  const acceptedQueries = filterAcceptedQueries(queries, Object.values(processorByBenchmarkName));
  return Object.entries(processorByBenchmarkName)
    .map(([ name, processQuery ]) => [ name, processEach(acceptedQueries, processQuery) ]);
}

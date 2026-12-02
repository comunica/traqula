/* eslint-disable import/no-nodejs-modules */
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { readFile } from './fileUtils.js';
import { getStaticFilePath } from './generators/utils.js';

/**
 * Read the query strings of all positive tests in a suite, for use as benchmark workload.
 * @param type - The test suite to read.
 * @returns The query strings.
 */
export async function readPositiveTestQueries(type: 'sparql-1-1' | 'sparql-1-2'): Promise<string[]> {
  const queryDirectory = join(getStaticFilePath('ast'), 'sparql', type);
  return Promise.all(readdirSync(queryDirectory).map(file => readFile(join(queryDirectory, file))));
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

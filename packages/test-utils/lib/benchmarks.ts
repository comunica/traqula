import { positiveTest } from './generators/generators.js';

/**
 * Read the query strings of all positive tests in a suite, for use as benchmark workload.
 * @param type - The test suite to read.
 * @returns The query strings, in test order.
 */
export async function readPositiveTestQueries(type: 'sparql-1-1' | 'sparql-1-2'): Promise<string[]> {
  return Promise.all([ ...positiveTest(type) ].map(async test => (await test.statics()).query));
}

/**
 * Keep the queries that a function processes without throwing, so that compared libraries share one workload.
 * @param queries - The queries to filter.
 * @param process - The function that must accept a query, such as the parser of another library.
 * @returns The accepted queries, in their original order.
 */
export function filterAcceptedQueries(queries: string[], process: (query: string) => unknown): string[] {
  return queries.filter((query) => {
    try {
      process(query);
      return true;
    } catch {
      return false;
    }
  });
}

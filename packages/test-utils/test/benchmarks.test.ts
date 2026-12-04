import { createHash } from 'node:crypto';
import { describe, it } from 'vitest';
import type { BenchmarkLanguage } from '../lib/index.js';
import { benchmarkWorkloads, filterAcceptedQueries, processEach, readBenchmarkWorkload } from '../lib/index.js';

// Benchmark results are only comparable over time while their workload stays the same.
// Add a new workload version instead of changing these.
const pinnedWorkloadHashes: Record<string, string> = {
  'sparql/ldbc-snb-interactive/v1': '841aa245ed4248d6574a94d4c7cdacb7b072fe8e4fc590f85aa28f182302f178',
  'sparql/sib-examples/v1': '5b9a548797d2f9729c64977d03c9c5394f5f100c51c62321a7a1b02d2a794701',
  'sparql/wikidata-logs/v1': 'f77957126936350504abc0f07ab710e8e74c562cb0131418db3dab4eaad6f1d5',
};

describe('benchmarks', () => {
  describe('readBenchmarkWorkload', () => {
    for (const language of <BenchmarkLanguage[]> Object.keys(benchmarkWorkloads)) {
      for (const workload of benchmarkWorkloads[language]) {
        it(`reads the unchanged queries of ${language}/${workload}`, async({ expect }) => {
          const hash = createHash('sha256');
          for (const query of await readBenchmarkWorkload(language, workload)) {
            hash.update(query).update('\0');
          }
          expect(hash.digest('hex')).toBe(pinnedWorkloadHashes[`${language}/${workload}`]);
        });
      }
    }
  });

  describe('filterAcceptedQueries', () => {
    it('keeps the queries that no engine throws on, in order', ({ expect }) => {
      const rejectQuery = (rejected: string) => (query: string): void => {
        if (query === rejected) {
          throw new Error('rejected');
        }
      };
      const accepted = filterAcceptedQueries([ 'a', 'x', 'b', 'y' ], [ rejectQuery('x'), rejectQuery('y') ]);
      expect(accepted).toEqual([ 'a', 'b' ]);
    });
  });

  describe('processEach', () => {
    it('processes every item when called', ({ expect }) => {
      const processed: string[] = [];
      const processAll = processEach([ 'a', 'b' ], item => processed.push(item));
      expect(processed).toEqual([]);
      processAll();
      expect(processed).toEqual([ 'a', 'b' ]);
    });
  });
});

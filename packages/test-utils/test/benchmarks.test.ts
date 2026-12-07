import { createHash } from 'node:crypto';
import { describe, it } from 'vitest';
import type { BenchmarkLanguage } from '../lib/index.js';
import {
  benchmarkWorkloads,
  compareOnAcceptedQueries,
  filterAcceptedQueries,
  processEach,
  readBenchmarkWorkloads,
} from '../lib/index.js';

// Benchmark results are only comparable over time while their workload stays the same.
// Add a new workload version instead of changing these.
const pinnedWorkloadHashes: Record<string, string> = {
  'sparql/ldbc-snb-interactive/v1': '841aa245ed4248d6574a94d4c7cdacb7b072fe8e4fc590f85aa28f182302f178',
  'sparql/sib-examples/v1': '5b9a548797d2f9729c64977d03c9c5394f5f100c51c62321a7a1b02d2a794701',
  'sparql/traqula-problematic/v1': '7cb2e523d19706030a80d9ed0198ddc94b0eb85db1e7a7f9063d6da9817d821f',
  'sparql/wikidata-logs/v1': 'f77957126936350504abc0f07ab710e8e74c562cb0131418db3dab4eaad6f1d5',
};

describe('benchmarks', () => {
  describe('readBenchmarkWorkloads', () => {
    for (const language of <BenchmarkLanguage[]> Object.keys(benchmarkWorkloads)) {
      for (const [ workload, queries ] of readBenchmarkWorkloads(language)) {
        it(`reads the unchanged queries of ${language}/${workload}`, ({ expect }) => {
          const hash = createHash('sha256');
          for (const query of queries) {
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

  describe('compareOnAcceptedQueries', () => {
    it('benchmarks every engine on the queries that all of them accept', ({ expect }) => {
      const processedQueries: string[] = [];
      const benchmarks = compareOnAcceptedQueries([ 'a', 'x', 'b', 'y' ], {
        first: (query) => {
          if (query === 'x') {
            throw new Error('rejected');
          }
        },
        second: (query) => {
          if (query === 'y') {
            throw new Error('rejected');
          }
          processedQueries.push(query);
        },
      });
      expect(benchmarks.map(([ name ]) => name)).toEqual([ 'first', 'second' ]);
      processedQueries.length = 0;
      benchmarks[1][1]();
      expect(processedQueries).toEqual([ 'a', 'b' ]);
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

    it('fails on an empty workload', ({ expect }) => {
      expect(processEach([], () => {})).toThrow('The benchmark has no items to process');
    });
  });
});

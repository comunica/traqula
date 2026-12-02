import { describe, it } from 'vitest';
import { filterAcceptedQueries, positiveTest, processEach, readPositiveTestQueries } from '../lib/index.js';

describe('benchmarks', () => {
  describe('readPositiveTestQueries', () => {
    it('reads the query of every positive test', async({ expect }) => {
      const expectedQueries = await Promise.all([ ...positiveTest('sparql-1-2') ]
        .map(async test => (await test.statics()).query));
      const queries = await readPositiveTestQueries('sparql-1-2');
      expect(queries.sort()).toEqual(expectedQueries.sort());
    });
  });

  describe('filterAcceptedQueries', () => {
    it('keeps the queries that do not throw, in order', ({ expect }) => {
      const accepted = filterAcceptedQueries([ 'a', 'reject', 'b' ], (query) => {
        if (query === 'reject') {
          throw new Error('rejected');
        }
      });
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

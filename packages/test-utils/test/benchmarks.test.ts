import { describe, it } from 'vitest';
import { filterAcceptedQueries, positiveTest, readPositiveTestQueries } from '../lib/index.js';

describe('benchmarks', () => {
  describe('readPositiveTestQueries', () => {
    it('reads the query of every positive test in order', async({ expect }) => {
      const tests = [ ...positiveTest('sparql-1-2') ];
      const queries = await readPositiveTestQueries('sparql-1-2');
      expect(queries).toHaveLength(tests.length);
      expect(queries[0]).toBe((await tests[0].statics()).query);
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
});

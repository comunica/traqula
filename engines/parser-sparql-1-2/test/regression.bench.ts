import { AstFactory } from '@traqula/rules-sparql-1-2';
import { readPositiveTestQueries } from '@traqula/test-utils';
import { bench, describe } from 'vitest';
import { Parser } from '../lib/index.js';

describe('SPARQL 1.2 parser', async() => {
  const parser = new Parser();
  const sourceTrackingParser = new Parser({
    defaultContext: { astFactory: new AstFactory() },
    lexerConfig: { positionTracking: 'full' },
  });

  for (const suite of <const> [ 'sparql-1-1', 'sparql-1-2' ]) {
    const queries = await readPositiveTestQueries(suite);

    bench(`parse ${suite} test queries`, () => {
      for (const query of queries) {
        parser.parse(query);
      }
    });

    bench(`parse ${suite} test queries with source tracking`, () => {
      for (const query of queries) {
        sourceTrackingParser.parse(query);
      }
    });
  }

  bench('construct parser', () => {
    new Parser();
  });
});

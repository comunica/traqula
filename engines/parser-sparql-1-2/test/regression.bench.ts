import { AstFactory } from '@traqula/rules-sparql-1-2';
import { processEach, readPositiveTestQueries } from '@traqula/test-utils';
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

    bench(`parse ${suite} test queries`, processEach(queries, query => parser.parse(query)));

    bench(
      `parse ${suite} test queries with source tracking`,
      processEach(queries, query => sourceTrackingParser.parse(query)),
    );
  }

  bench('construct parser', () => {
    new Parser();
  });
});

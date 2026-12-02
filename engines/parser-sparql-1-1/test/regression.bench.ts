import { AstFactory } from '@traqula/rules-sparql-1-1';
import { readPositiveTestQueries } from '@traqula/test-utils';
import { bench, describe } from 'vitest';
import { Parser } from '../lib/index.js';
import { queryLargeObjectList } from './heatmap.js';

describe('SPARQL 1.1 parser', async() => {
  const queries = await readPositiveTestQueries('sparql-1-1');
  const parser = new Parser();
  const sourceTrackingParser = new Parser({
    defaultContext: { astFactory: new AstFactory() },
    lexerConfig: { positionTracking: 'full' },
  });

  bench('parse sparql-1-1 test queries', () => {
    for (const query of queries) {
      parser.parse(query);
    }
  });

  bench('parse sparql-1-1 test queries with source tracking', () => {
    for (const query of queries) {
      sourceTrackingParser.parse(query);
    }
  });

  bench('parse large object list', () => {
    parser.parse(queryLargeObjectList);
  });

  bench('construct parser', () => {
    new Parser();
  });
});

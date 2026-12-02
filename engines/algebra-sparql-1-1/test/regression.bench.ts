import { Parser } from '@traqula/parser-sparql-1-1';
import { readPositiveTestQueries } from '@traqula/test-utils';
import { bench, describe } from 'vitest';
import { toAlgebra, toAst } from '../lib/index.js';
import { queryLargeObjectList } from './heatmap.js';

describe('SPARQL 1.1 algebra', async() => {
  const parser = new Parser();
  const asts = (await readPositiveTestQueries('sparql-1-1')).map(query => parser.parse(query));
  const operations = asts.map(ast => toAlgebra(ast, { quads: true }));
  const largeObjectListAst = parser.parse(queryLargeObjectList);

  bench('toAlgebra sparql-1-1 test queries', () => {
    for (const ast of asts) {
      toAlgebra(ast, { quads: true });
    }
  });

  bench('toAst sparql-1-1 test queries', () => {
    for (const operation of operations) {
      toAst(operation);
    }
  });

  bench('toAlgebra large object list', () => {
    toAlgebra(largeObjectListAst, { quads: true });
  });
});

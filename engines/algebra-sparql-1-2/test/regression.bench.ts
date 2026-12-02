import { Parser } from '@traqula/parser-sparql-1-2';
import { processEach, readPositiveTestQueries } from '@traqula/test-utils';
import { bench, describe } from 'vitest';
import { toAlgebra, toAst } from '../lib/index.js';

describe('SPARQL 1.2 algebra', async() => {
  const parser = new Parser();

  for (const suite of <const> [ 'sparql-1-1', 'sparql-1-2' ]) {
    const asts = (await readPositiveTestQueries(suite)).map(query => parser.parse(query));
    const operations = asts.map(ast => toAlgebra(ast, { quads: true }));

    bench(`toAlgebra ${suite} test queries`, processEach(asts, ast => toAlgebra(ast, { quads: true })));

    bench(`toAst ${suite} test queries`, processEach(operations, operation => toAst(operation)));
  }
});

import { Parser } from '@traqula/parser-sparql-1-2';
import { readPositiveTestQueries } from '@traqula/test-utils';
import { bench, describe } from 'vitest';
import { Generator } from '../lib/index.js';

describe('SPARQL 1.2 generator', async() => {
  const parser = new Parser();
  const generator = new Generator();

  for (const suite of <const> [ 'sparql-1-1', 'sparql-1-2' ]) {
    const asts = (await readPositiveTestQueries(suite)).map(query => parser.parse(query));

    bench(`generate ${suite} test queries`, () => {
      for (const ast of asts) {
        generator.generate(ast);
      }
    });
  }
});

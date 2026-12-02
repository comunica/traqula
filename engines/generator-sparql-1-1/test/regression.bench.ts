import { Parser } from '@traqula/parser-sparql-1-1';
import { readPositiveTestQueries } from '@traqula/test-utils';
import { bench, describe } from 'vitest';
import { Generator } from '../lib/index.js';

describe('SPARQL 1.1 generator', async() => {
  const parser = new Parser();
  const generator = new Generator();
  const asts = (await readPositiveTestQueries('sparql-1-1')).map(query => parser.parse(query));

  bench('generate sparql-1-1 test queries', () => {
    for (const ast of asts) {
      generator.generate(ast);
    }
  });
});

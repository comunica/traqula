import { Parser } from '@traqula/parser-sparql-1-1';
import { processEach, readBenchmarkWorkloads, regressionBenchmarkOptions } from '@traqula/test-utils';
import { bench, describe } from 'vitest';
import { toAlgebra, toAst } from '../lib/index.js';
import { queryLargeObjectList } from './heatmap.js';

describe('SPARQL 1.1 algebra', async() => {
  const parser = new Parser();

  for (const [ workload, queries ] of await readBenchmarkWorkloads('sparql')) {
    const asts = queries.map(query => parser.parse(query));
    const operations = asts.map(ast => toAlgebra(ast, { quads: true }));

    bench(
      `toAlgebra ${workload}`,
      processEach(asts, ast => toAlgebra(ast, { quads: true })),
      regressionBenchmarkOptions,
    );

    bench(`toAst ${workload}`, processEach(operations, operation => toAst(operation)), regressionBenchmarkOptions);
  }

  const largeObjectListAst = parser.parse(queryLargeObjectList);
  bench('toAlgebra large object list', () => {
    toAlgebra(largeObjectListAst, { quads: true });
  }, regressionBenchmarkOptions);
});

import * as headParser from '@traqula/parser-sparql-1-2';
import {
  benchmarkImplementations,
  prepareImplementations,
  processEach,
  readBenchmarkWorkloads,
  regressionBench,
} from '@traqula/test-utils';
import { describe } from 'vitest';
import * as headAlgebra from '../lib/index.js';

const implementations = benchmarkImplementations({ algebra: headAlgebra, parser: headParser }, '1.5.0', {
  algebra: '@traqula/algebra-sparql-1-2',
  parser: '@traqula/parser-sparql-1-2',
});

describe('SPARQL 1.2 algebra', () => {
  const engines = prepareImplementations(implementations, ({ algebra, parser }) => ({
    algebra,
    parser: new parser.Parser(),
  }));

  for (const [ workload, queries ] of readBenchmarkWorkloads('sparql')) {
    const parsedWorkload = prepareImplementations(engines, ({ algebra, parser }) => {
      const asts = queries.map(query => parser.parse(query));
      return { algebra, asts, operations: asts.map(ast => algebra.toAlgebra(ast, { quads: true })) };
    });

    regressionBench(`toAlgebra ${workload}`, parsedWorkload, ({ algebra, asts }) =>
      processEach(asts, ast => algebra.toAlgebra(ast, { quads: true })));

    regressionBench(`toAst ${workload}`, parsedWorkload, ({ algebra, operations }) =>
      processEach(operations, operation => algebra.toAst(operation)));
  }
});

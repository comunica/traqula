import * as headParser from '@traqula/parser-sparql-1-1';
import { benchmarkImplementations, processEach, readBenchmarkWorkloads, regressionBench } from '@traqula/test-utils';
import { describe } from 'vitest';
import * as headAlgebra from '../lib/index.js';

// The release that the history of the main branch measures these benchmarks against, see the README
const implementations = benchmarkImplementations({ algebra: headAlgebra, parser: headParser }, '1.5.0', {
  algebra: '@traqula/algebra-sparql-1-1',
  parser: '@traqula/parser-sparql-1-1',
});

describe('SPARQL 1.1 algebra', () => {
  for (const [ workload, queries ] of readBenchmarkWorkloads('sparql')) {
    regressionBench(`toAlgebra ${workload}`, implementations, ({ algebra, parser }) => {
      const queryParser = new parser.Parser();
      const asts = queries.map(query => queryParser.parse(query));
      return processEach(asts, ast => algebra.toAlgebra(ast, { quads: true }));
    });

    regressionBench(`toAst ${workload}`, implementations, ({ algebra, parser }) => {
      const queryParser = new parser.Parser();
      const operations = queries.map(query => algebra.toAlgebra(queryParser.parse(query), { quads: true }));
      return processEach(operations, operation => algebra.toAst(operation));
    });
  }
});

import * as headRules from '@traqula/rules-sparql-1-1';
import { benchmarkImplementations, processEach, readBenchmarkWorkloads, regressionBench } from '@traqula/test-utils';
import { describe } from 'vitest';
import * as headParser from '../lib/index.js';

// The release that the history of the main branch measures these benchmarks against, see the README
const implementations = benchmarkImplementations({ parser: headParser, rules: headRules }, '1.5.0', {
  parser: '@traqula/parser-sparql-1-1',
  rules: '@traqula/rules-sparql-1-1',
});

describe('SPARQL 1.1 parser', () => {
  for (const [ workload, queries ] of readBenchmarkWorkloads('sparql')) {
    regressionBench(`parse ${workload}`, implementations, ({ parser }) => {
      const queryParser = new parser.Parser();
      return processEach(queries, query => queryParser.parse(query));
    });

    regressionBench(`parse ${workload} with source tracking`, implementations, ({ parser, rules }) => {
      const queryParser = new parser.Parser({
        defaultContext: { astFactory: new rules.AstFactory() },
        lexerConfig: { positionTracking: 'full' },
      });
      return processEach(queries, query => queryParser.parse(query));
    });
  }

  regressionBench('construct parser', implementations, ({ parser }) => () => {
    new parser.Parser();
  });
});

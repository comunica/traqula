import * as headRules from '@traqula/rules-sparql-1-1';
import {
  benchmarkImplementations,
  prepareImplementations,
  processEach,
  readBenchmarkWorkloads,
  regressionBench,
} from '@traqula/test-utils';
import { describe } from 'vitest';
import * as headParser from '../lib/index.js';

const implementations = benchmarkImplementations({ parser: headParser, rules: headRules }, '1.5.0', {
  parser: '@traqula/parser-sparql-1-1',
  rules: '@traqula/rules-sparql-1-1',
});

describe('SPARQL 1.1 parser', () => {
  const parsers = prepareImplementations(implementations, ({ parser, rules }) => ({
    parser: new parser.Parser(),
    sourceTrackingParser: new parser.Parser({
      defaultContext: { astFactory: new rules.AstFactory() },
      lexerConfig: { positionTracking: 'full' },
    }),
  }));

  for (const [ workload, queries ] of readBenchmarkWorkloads('sparql')) {
    regressionBench(`parse ${workload}`, parsers, ({ parser }) => processEach(queries, query => parser.parse(query)));

    regressionBench(`parse ${workload} with source tracking`, parsers, ({ sourceTrackingParser }) =>
      processEach(queries, query => sourceTrackingParser.parse(query)));
  }

  regressionBench('construct parser', implementations, ({ parser }) => () => {
    new parser.Parser();
  });
});

import * as headParser from '@traqula/parser-sparql-1-1';
import * as headRules from '@traqula/rules-sparql-1-1';
import {
  benchmarkImplementations,
  prepareImplementations,
  processEach,
  readBenchmarkWorkloads,
  regressionBench,
} from '@traqula/test-utils';
import { describe } from 'vitest';
import * as headGenerator from '../lib/index.js';

const implementations = benchmarkImplementations(
  { generator: headGenerator, parser: headParser, rules: headRules },
  '1.5.0',
  {
    generator: '@traqula/generator-sparql-1-1',
    parser: '@traqula/parser-sparql-1-1',
    rules: '@traqula/rules-sparql-1-1',
  },
);

describe('SPARQL 1.1 generator', () => {
  const engines = prepareImplementations(implementations, ({ generator, parser, rules }) => ({
    generator: new generator.Generator(),
    parser: new parser.Parser(),
    // Generating from an AST with source locations copies the unchanged parts of the original query
    sourceTrackingParser: new parser.Parser({
      defaultContext: { astFactory: new rules.AstFactory() },
      lexerConfig: { positionTracking: 'full' },
    }),
  }));

  for (const [ workload, queries ] of readBenchmarkWorkloads('sparql')) {
    const parsedWorkload = prepareImplementations(engines, ({ generator, parser, sourceTrackingParser }) => ({
      generator,
      asts: queries.map(query => parser.parse(query)),
      sourceTrackingAsts: queries.map(query => sourceTrackingParser.parse(query)),
    }));

    regressionBench(`generate ${workload}`, parsedWorkload, ({ generator, asts }) =>
      processEach(asts, ast => generator.generate(ast)));

    regressionBench(`generate ${workload} with source tracking`, parsedWorkload, ({ generator, sourceTrackingAsts }) =>
      processEach(sourceTrackingAsts, ast => generator.generate(ast)));
  }
});

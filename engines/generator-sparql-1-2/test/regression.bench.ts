import * as headParser from '@traqula/parser-sparql-1-2';
import * as headRules from '@traqula/rules-sparql-1-2';
import { benchmarkImplementations, processEach, readBenchmarkWorkloads, regressionBench } from '@traqula/test-utils';
import { describe } from 'vitest';
import * as headGenerator from '../lib/index.js';

// The release that the history of the main branch measures these benchmarks against, see the README
const implementations = benchmarkImplementations(
  { generator: headGenerator, parser: headParser, rules: headRules },
  '1.5.0',
  {
    generator: '@traqula/generator-sparql-1-2',
    parser: '@traqula/parser-sparql-1-2',
    rules: '@traqula/rules-sparql-1-2',
  },
);

describe('SPARQL 1.2 generator', () => {
  for (const [ workload, queries ] of readBenchmarkWorkloads('sparql')) {
    regressionBench(`generate ${workload}`, implementations, ({ generator, parser }) => {
      const queryParser = new parser.Parser();
      const asts = queries.map(query => queryParser.parse(query));
      const queryGenerator = new generator.Generator();
      return processEach(asts, ast => queryGenerator.generate(ast));
    });

    regressionBench(`generate ${workload} with source tracking`, implementations, ({ generator, parser, rules }) => {
      // Generating from an AST with source locations copies the unchanged parts of the original query
      const queryParser = new parser.Parser({
        defaultContext: { astFactory: new rules.AstFactory() },
        lexerConfig: { positionTracking: 'full' },
      });
      const asts = queries.map(query => queryParser.parse(query));
      const queryGenerator = new generator.Generator();
      return processEach(asts, ast => queryGenerator.generate(ast));
    });
  }
});

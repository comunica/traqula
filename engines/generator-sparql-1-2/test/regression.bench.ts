import { Parser } from '@traqula/parser-sparql-1-2';
import { AstFactory } from '@traqula/rules-sparql-1-2';
import { processEach, readBenchmarkWorkloads, regressionBenchmarkOptions } from '@traqula/test-utils';
import { bench, describe } from 'vitest';
import { Generator } from '../lib/index.js';

describe('SPARQL 1.2 generator', () => {
  const parser = new Parser();
  // Generating from an AST with source locations copies the unchanged parts of the original query
  const sourceTrackingParser = new Parser({
    defaultContext: { astFactory: new AstFactory() },
    lexerConfig: { positionTracking: 'full' },
  });
  const generator = new Generator();

  for (const [ workload, queries ] of readBenchmarkWorkloads('sparql')) {
    const asts = queries.map(query => parser.parse(query));
    const sourceTrackingAsts = queries.map(query => sourceTrackingParser.parse(query));

    bench(`generate ${workload}`, processEach(asts, ast => generator.generate(ast)), regressionBenchmarkOptions);

    bench(
      `generate ${workload} with source tracking`,
      processEach(sourceTrackingAsts, ast => generator.generate(ast)),
      regressionBenchmarkOptions,
    );
  }
});

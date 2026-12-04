import { Parser } from '@traqula/parser-sparql-1-1';
import { processEach, readBenchmarkWorkloads, regressionBenchmarkOptions } from '@traqula/test-utils';
import { bench, describe } from 'vitest';
import { Generator } from '../lib/index.js';

describe('SPARQL 1.1 generator', async() => {
  const parser = new Parser();
  const generator = new Generator();

  for (const [ workload, queries ] of await readBenchmarkWorkloads('sparql')) {
    const asts = queries.map(query => parser.parse(query));

    bench(`generate ${workload}`, processEach(asts, ast => generator.generate(ast)), regressionBenchmarkOptions);
  }
});

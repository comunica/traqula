import { Parser } from '@traqula/parser-sparql-1-1';
import {
  benchmarkWorkloads,
  processEach,
  readBenchmarkWorkload,
  regressionBenchmarkOptions,
} from '@traqula/test-utils';
import { bench, describe } from 'vitest';
import { Generator } from '../lib/index.js';

describe('SPARQL 1.1 generator', async() => {
  const parser = new Parser();
  const generator = new Generator();

  for (const workload of benchmarkWorkloads.sparql) {
    const asts = (await readBenchmarkWorkload('sparql', workload)).map(query => parser.parse(query));

    bench(`generate ${workload}`, processEach(asts, ast => generator.generate(ast)), regressionBenchmarkOptions);
  }
});

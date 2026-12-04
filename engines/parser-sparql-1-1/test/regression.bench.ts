import { AstFactory } from '@traqula/rules-sparql-1-1';
import {
  benchmarkWorkloads,
  processEach,
  readBenchmarkWorkload,
  regressionBenchmarkOptions,
} from '@traqula/test-utils';
import { bench, describe } from 'vitest';
import { Parser } from '../lib/index.js';
import { queryLargeObjectList } from './heatmap.js';

describe('SPARQL 1.1 parser', async() => {
  const parser = new Parser();
  const sourceTrackingParser = new Parser({
    defaultContext: { astFactory: new AstFactory() },
    lexerConfig: { positionTracking: 'full' },
  });

  for (const workload of benchmarkWorkloads.sparql) {
    const queries = await readBenchmarkWorkload('sparql', workload);

    bench(`parse ${workload}`, processEach(queries, query => parser.parse(query)), regressionBenchmarkOptions);

    bench(
      `parse ${workload} with source tracking`,
      processEach(queries, query => sourceTrackingParser.parse(query)),
      regressionBenchmarkOptions,
    );
  }

  bench('parse large object list', () => {
    parser.parse(queryLargeObjectList);
  }, regressionBenchmarkOptions);

  bench('construct parser', () => {
    new Parser();
  }, regressionBenchmarkOptions);
});

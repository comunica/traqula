import { AstFactory } from '@traqula/rules-sparql-1-1';
import { benchmarkWorkloads, processEach, readBenchmarkWorkload } from '@traqula/test-utils';
import { bench, describe } from 'vitest';
import { Parser } from '../lib/index.js';
import { queryLargeObjectList } from './heatmap.js';

describe('SPARQL 1.1 parser', async() => {
  const parser = new Parser();
  const sourceTrackingParser = new Parser({
    defaultContext: { astFactory: new AstFactory() },
    lexerConfig: { positionTracking: 'full' },
  });

  for (const workload of benchmarkWorkloads) {
    const queries = await readBenchmarkWorkload(workload);

    bench(`parse ${workload}`, processEach(queries, query => parser.parse(query)));

    bench(
      `parse ${workload} with source tracking`,
      processEach(queries, query => sourceTrackingParser.parse(query)),
    );
  }

  bench('parse large object list', () => {
    parser.parse(queryLargeObjectList);
  });

  bench('construct parser', () => {
    new Parser();
  });
});

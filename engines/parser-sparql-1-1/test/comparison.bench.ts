import { AstFactory } from '@traqula/rules-sparql-1-1';
import { benchmarkWorkloads, filterAcceptedQueries, processEach, readBenchmarkWorkload } from '@traqula/test-utils';
import { Parser as SparqlJSparser } from 'sparqljs';
import { describe, bench } from 'vitest';
import { Parser as TraqulaParser } from '../lib/index.js';
import { queryLargeObjectList } from './heatmap.js';

describe('query 1.1, exclude construction', async() => {
  const sourceTrackingAstFactory = new AstFactory({ tracksSourceLocation: true });
  const sourceTrackingParser = new TraqulaParser({
    defaultContext: { astFactory: sourceTrackingAstFactory },
    lexerConfig: { positionTracking: 'full' },
  });
  const noSourceTrackingTraqula = new TraqulaParser();
  const sparqlJSparser = new SparqlJSparser();
  const query = queryLargeObjectList;

  describe('large objectList', () => {
    bench('traqula parse', () => {
      sourceTrackingParser.parse(query);
    });
    bench('sparqljs', () => {
      sparqlJSparser.parse(query);
    });
  });

  for (const workload of benchmarkWorkloads.sparql) {
    const queries = filterAcceptedQueries(await readBenchmarkWorkload('sparql', workload), [
      query => sourceTrackingParser.parse(query),
      query => noSourceTrackingTraqula.parse(query),
      query => sparqlJSparser.parse(query),
    ]);

    describe(`${workload} queries`, () => {
      bench('traqula parse 1.1', processEach(queries, query => sourceTrackingParser.parse(query)));
      bench('sparqljs', processEach(queries, query => sparqlJSparser.parse(query)));
      bench('traqula no-source tracking', processEach(queries, query => noSourceTrackingTraqula.parse(query)));
    });
  }
});

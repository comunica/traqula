import { AstFactory } from '@traqula/rules-sparql-1-2';
import { filterAcceptedQueries, processEach, readBenchmarkWorkloads } from '@traqula/test-utils';
import { Parser as SparqlJSparser } from 'sparqljs';
import { describe, bench } from 'vitest';
import { Parser as TraqulaParser } from '../lib/index.js';

describe('query 1.2, exclude construction', async() => {
  const traqulaParser = new TraqulaParser();
  const astFactory = new AstFactory();
  const traqulaSourceTracking = new TraqulaParser({
    lexerConfig: { positionTracking: 'full' },
    defaultContext: { astFactory },
  });
  const sparqlJSparser = new SparqlJSparser();

  for (const [ workload, workloadQueries ] of await readBenchmarkWorkloads('sparql')) {
    const queries = filterAcceptedQueries(workloadQueries, [
      query => traqulaParser.parse(query),
      query => traqulaSourceTracking.parse(query),
      query => sparqlJSparser.parse(query),
    ]);

    describe(`${workload} queries`, () => {
      bench('traqula parse 1.2 no source tracking', processEach(queries, query => traqulaParser.parse(query)));
      bench(
        'traqula parse 1.2 with source tracking',
        processEach(queries, query => traqulaSourceTracking.parse(query)),
      );
      bench('sparqljs', processEach(queries, query => sparqlJSparser.parse(query)));
    });
  }
});

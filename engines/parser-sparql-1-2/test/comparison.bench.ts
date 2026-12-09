import { AstFactory } from '@traqula/rules-sparql-1-2';
import { compareOnAcceptedQueries, readBenchmarkWorkloads } from '@traqula/test-utils';
import { Parser as SparqlJSparser } from 'sparqljs';
import { describe, bench } from 'vitest';
import { Parser as TraqulaParser } from '../lib/index.js';

describe('query 1.2, exclude construction', () => {
  const traqulaParser = new TraqulaParser();
  const astFactory = new AstFactory();
  const traqulaSourceTracking = new TraqulaParser({
    lexerConfig: { positionTracking: 'full' },
    defaultContext: { astFactory },
  });
  const sparqlJSparser = new SparqlJSparser();

  for (const [ workload, queries ] of readBenchmarkWorkloads('sparql')) {
    describe(`${workload} queries`, () => {
      for (const [ name, benchmark ] of compareOnAcceptedQueries(queries, {
        'traqula parse 1.2 no source tracking': query => traqulaParser.parse(query),
        'traqula parse 1.2 with source tracking': query => traqulaSourceTracking.parse(query),
        sparqljs: query => sparqlJSparser.parse(query),
      })) {
        bench(name, benchmark);
      }
    });
  }
});

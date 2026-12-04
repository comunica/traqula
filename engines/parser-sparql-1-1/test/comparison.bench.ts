import { AstFactory } from '@traqula/rules-sparql-1-1';
import { compareOnAcceptedQueries, readBenchmarkWorkloads } from '@traqula/test-utils';
import { Parser as SparqlJSparser } from 'sparqljs';
import { describe, bench } from 'vitest';
import { Parser as TraqulaParser } from '../lib/index.js';

describe('query 1.1, exclude construction', () => {
  const sourceTrackingAstFactory = new AstFactory({ tracksSourceLocation: true });
  const sourceTrackingParser = new TraqulaParser({
    defaultContext: { astFactory: sourceTrackingAstFactory },
    lexerConfig: { positionTracking: 'full' },
  });
  const noSourceTrackingTraqula = new TraqulaParser();
  const sparqlJSparser = new SparqlJSparser();

  for (const [ workload, queries ] of readBenchmarkWorkloads('sparql')) {
    describe(`${workload} queries`, () => {
      for (const [ name, benchmark ] of compareOnAcceptedQueries(queries, {
        'traqula parse 1.1': query => sourceTrackingParser.parse(query),
        sparqljs: query => sparqlJSparser.parse(query),
        'traqula no-source tracking': query => noSourceTrackingTraqula.parse(query),
      })) {
        bench(name, benchmark);
      }
    });
  }
});

import { AstFactory } from '@traqula/rules-sparql-1-2';
import { filterAcceptedQueries, processEach, readPositiveTestQueries } from '@traqula/test-utils';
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

  describe('general queries', async() => {
    const allQueries = filterAcceptedQueries(
      await readPositiveTestQueries('sparql-1-1'),
      query => sparqlJSparser.parse(query),
    );

    bench('traqula parse 1.2 no source tracking', processEach(allQueries, query => traqulaParser.parse(query)));

    bench(
      'traqula parse 1.2 with source tracking',
      processEach(allQueries, query => traqulaSourceTracking.parse(query)),
    );

    bench('sparqljs', processEach(allQueries, query => sparqlJSparser.parse(query)));
  });
});

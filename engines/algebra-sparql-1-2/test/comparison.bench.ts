import { Parser as TraqulaParser } from '@traqula/parser-sparql-1-2';
import { filterAcceptedQueries, processEach, readPositiveTestQueries } from '@traqula/test-utils';
import { translate } from 'sparqlalgebrajs';
import { describe, bench } from 'vitest';
import { toAlgebra } from '../lib/index.js';

describe('toAlgebra 1.2, exclude parser construction', () => {
  const traqulaParser = new TraqulaParser();

  describe('general queries', async() => {
    const allQueries = filterAcceptedQueries(
      await readPositiveTestQueries('sparql-1-1'),
      query => translate(query, { quads: true }),
    );

    bench('traqula toAlgebra 1.2', processEach(
      allQueries,
      query => toAlgebra(traqulaParser.parse(query), { quads: true }),
    ));
    bench('sparqlAlgebraJs to Algebra', processEach(allQueries, query => translate(query, { quads: true })));
  });
});

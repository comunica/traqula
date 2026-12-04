import { Parser as TraqulaParser } from '@traqula/parser-sparql-1-2';
import { benchmarkWorkloads, filterAcceptedQueries, processEach, readBenchmarkWorkload } from '@traqula/test-utils';
import { translate } from 'sparqlalgebrajs';
import { describe, bench } from 'vitest';
import { toAlgebra } from '../lib/index.js';

describe('toAlgebra 1.2, exclude parser construction', async() => {
  const traqulaParser = new TraqulaParser();

  for (const workload of benchmarkWorkloads.sparql) {
    const queries = filterAcceptedQueries(await readBenchmarkWorkload('sparql', workload), [
      query => toAlgebra(traqulaParser.parse(query), { quads: true }),
      query => translate(query, { quads: true }),
    ]);

    describe(`${workload} queries`, () => {
      bench('traqula toAlgebra 1.2', processEach(
        queries,
        query => toAlgebra(traqulaParser.parse(query), { quads: true }),
      ));
      bench('sparqlAlgebraJs to Algebra', processEach(queries, query => translate(query, { quads: true })));
    });
  }
});

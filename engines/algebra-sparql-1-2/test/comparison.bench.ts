import { Parser as TraqulaParser } from '@traqula/parser-sparql-1-2';
import { compareOnAcceptedQueries, readBenchmarkWorkloads } from '@traqula/test-utils';
import { translate } from 'sparqlalgebrajs';
import { describe, bench } from 'vitest';
import { toAlgebra } from '../lib/index.js';

describe('toAlgebra 1.2, exclude parser construction', () => {
  const traqulaParser = new TraqulaParser();

  for (const [ workload, queries ] of readBenchmarkWorkloads('sparql')) {
    describe(`${workload} queries`, () => {
      for (const [ name, benchmark ] of compareOnAcceptedQueries(queries, {
        'traqula toAlgebra 1.2': query => toAlgebra(traqulaParser.parse(query), { quads: true }),
        'sparqlAlgebraJs to Algebra': query => translate(query, { quads: true }),
      })) {
        bench(name, benchmark);
      }
    });
  }
});

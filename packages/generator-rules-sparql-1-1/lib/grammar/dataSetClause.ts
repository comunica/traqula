import type { DatasetClauses, SparqlGeneratorRule } from '@traqula/ast-sparql-1-1';
import { iri } from './literals.js';

export function datasetClauseUsingStar<RuleName extends string>(
  name: RuleName,
  fromUsing: 'FROM' | 'USING',
): SparqlGeneratorRule<RuleName, DatasetClauses> {
  return {
    name,
    gImpl: ({ SUBRULE, PRINT_WORD }) => (ast, { astFactory: F }) => {
      for (const clause of ast.clauses) {
        F.printFilter(ast, () => PRINT_WORD(fromUsing));
        if (clause.clauseType === 'named') {
          F.printFilter(ast, () => PRINT_WORD('NAMED'));
        }
        SUBRULE(iri, clause.value);
      }
    },
  };
}

export const datasetClauseStar = datasetClauseUsingStar(<const> 'datasetClauses', 'FROM');
export const usingClauseStar = datasetClauseUsingStar(<const> 'usingClauses', 'USING');

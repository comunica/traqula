import type { SparqlGeneratorRule, SparqlQuery } from '@traqula/ast-sparql-1-1';
import { query } from './queryUnit.js';
import { update } from './updateUnit.js';

export * from './queryUnit.js';
export * from './updateUnit.js';
export * from './builtIn.js';
export * from './dataSetClause.js';
export * from './expression.js';
export * from './general.js';
export * from './literals.js';
export * from './propertyPaths.js';
export * from './solutionModifier.js';
export * from './tripleBlock.js';
export * from './whereClause.js';

/**
 * Query or update.
 */
export const queryOrUpdate: SparqlGeneratorRule<'queryOrUpdate', SparqlQuery> = {
  name: 'queryOrUpdate',
  gImpl: ({ SUBRULE }) => (ast, { astFactory: F }) => {
    if (F.isQuery(ast)) {
      SUBRULE(query, ast);
    } else {
      SUBRULE(update, ast);
    }
  },
};

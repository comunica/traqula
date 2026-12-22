import type * as Algebra from '@traqula/algebra-types-sparql/sparql-1-1';
import type { Query, SparqlQuery } from '@traqula/ast-sparql-1-1';
import { types } from '../toAlgebra/core.js';
import type { AstIndir } from './core.js';
import { resetContext } from './core.js';

import { translateAlgModifiedQuery } from './pattern.js';
import { removeAlgQuads } from './quads.js';

import {
  toUpdate,
  translateAlgCompositeUpdate,
  translateAlgUpdateOperation,
} from './updateUnit.js';

/**
 * The types of the operations {@link translateAlgUpdateOperation} translates.
 */
const updateTypes: Record<Algebra.Update['type'], true> = {
  [types.DELETE_INSERT]: true,
  [types.LOAD]: true,
  [types.CLEAR]: true,
  [types.CREATE]: true,
  [types.DROP]: true,
  [types.ADD]: true,
  [types.MOVE]: true,
  [types.COPY]: true,
};

export const algToSparql: AstIndir<'algToSparql', SparqlQuery, [Algebra.Operation]> = {
  name: 'algToSparql',
  fun: ({ SUBRULE }) => (_, op) => {
    SUBRULE(resetContext);
    op = SUBRULE(removeAlgQuads, op);
    if (op.type === types.COMPOSITE_UPDATE) {
      return SUBRULE(translateAlgCompositeUpdate, op);
    }
    if (op.type === types.NOP) {
      return SUBRULE(toUpdate, []);
    }
    let queryTranslationError: unknown;
    if (!Object.hasOwn(updateTypes, op.type)) {
      try {
        const result = SUBRULE(translateAlgModifiedQuery, op);
        return <Query> result.patterns[0];
      } catch (error) {
        // Not a query, but possibly an update that a patch of translateAlgUpdateOperation supports
        queryTranslationError = error;
        // The failed query translation can leave state behind that the update translation should not see
        SUBRULE(resetContext);
      }
    }
    try {
      return SUBRULE(toUpdate, [ SUBRULE(translateAlgUpdateOperation, <Algebra.Update> op) ]);
    } catch (updateTranslationError) {
      if (queryTranslationError === undefined) {
        throw updateTranslationError;
      }
      const errors = [ queryTranslationError, updateTranslationError ];
      const reasons = errors.map(error => (<Error> error).message).join('; ');
      throw new AggregateError(errors, `Cannot translate a ${op.type} operation as a query or an update: ${reasons}`);
    }
  },
};

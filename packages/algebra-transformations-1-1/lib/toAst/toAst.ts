import type { Query, SparqlQuery } from '@traqula/rules-sparql-1-1';
import type * as Algebra from '../algebra.js';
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
 * The types of the operations {@link translateAlgUpdateOperation} translates, all other operations are queries.
 */
const updateTypes = new Set<string>([
  types.DELETE_INSERT,
  types.LOAD,
  types.CLEAR,
  types.CREATE,
  types.DROP,
  types.ADD,
  types.MOVE,
  types.COPY,
]);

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
    if (updateTypes.has(op.type)) {
      return SUBRULE(toUpdate, [ SUBRULE(translateAlgUpdateOperation, <Algebra.Update> op) ]);
    }
    const result = SUBRULE(translateAlgModifiedQuery, op);
    return <Query> result.patterns[0];
  },
};

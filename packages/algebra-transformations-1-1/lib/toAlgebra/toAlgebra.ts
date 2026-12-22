import type * as Algebra from '@traqula/algebra-types-sparql/sparql-1-1';
import type { PatternGroup, Query, SparqlQuery } from '@traqula/ast-sparql-1-1';
import { translateAggregates } from './aggregate.js';
import type { AlgebraIndir } from './core.js';
import {
  registerContextDefinitions,
  translateBlankNodesToVariables,
} from './general.js';
import {
  translateGraphPattern,
} from './patterns.js';
import {
  translateUpdate,
} from './updates.js';

/**
 * Translates a query or update.
 * Its subqueries share its variables, so fresh variables are unique in the whole query.
 */
export const translateQuery:
AlgebraIndir<'translateQuery', Algebra.Operation, [SparqlQuery, boolean | undefined, boolean | undefined]> = {
  name: 'translateQuery',
  fun: ({ SUBRULE }) => (c, sparql, quads, blankToVariable) => {
    c.variables = new Set();
    // Most queries never need a fresh variable or a variable for a blank node,
    // so their variables are only collected once one does
    c.uncollectedVariables = sparql;
    c.varCount = 0;
    c.useQuads = quads ?? false;

    let result = c.astFactory.isQuery(sparql) ?
      SUBRULE(translateQueryBody, sparql) :
      SUBRULE(translateUpdate, sparql);
    if (blankToVariable) {
      result = SUBRULE(translateBlankNodesToVariables, result);
    }
    return result;
  },
};

/**
 * Translates the patterns and solution modifiers of a query or subquery.
 */
export const translateQueryBody: AlgebraIndir<'translateQueryBody', Algebra.Operation, [Query]> = {
  name: 'translateQueryBody',
  fun: ({ SUBRULE }) => ({ astFactory: F }, query) => {
    SUBRULE(registerContextDefinitions, query.context);
    // Group and where are identical, having only 1 makes parsing easier, can be undefined in DESCRIBE
    const group: PatternGroup = query.where ?? F.patternGroup([], F.gen());
    const result = SUBRULE(translateGraphPattern, group);
    // 18.2.4 Converting Groups, Aggregates, HAVING, final VALUES clause and SELECT Expressions
    return SUBRULE(translateAggregates, query, result);
  },
};

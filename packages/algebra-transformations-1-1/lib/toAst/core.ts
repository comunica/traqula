import type * as RDF from '@rdfjs/types';
import type { IndirDef, TransformerSubTyped, VisitContext } from '@traqula/core';
import { forEveryNodeType } from '@traqula/core';
import type { Expression, PatternValues } from '@traqula/rules-sparql-1-1';
import { AstFactory, AstTransformer } from '@traqula/rules-sparql-1-1';
import * as Algebra from '../algebra.js';
import { AlgebraFactory } from '../algebraFactory.js';
import type { TransformerConfigs } from '../toAlgebra/index.js';
import { defaultAlgebraTransformer, isTerm, types } from '../toAlgebra/index.js';
import { forEachTermVariable } from '../util.js';

export interface AstContext {
  /**
   * Whether we are contained in a projection.
   * This allows us to differentiate between BIND and SELECT when translating EXTEND
   */
  project: boolean;
  /**
   * The group of the query being translated, other groups are translated in a subquery of their own.
   */
  // TODO(major): optional type can become mandatory here, as `Algebra.Group | undefined`.
  queryGroup?: Algebra.Group;
  /**
   * All extends found in our suboperations
   */
  extend: Algebra.Extend[];
  /**
   * All groups found in our suboperations
   */
  group: RDF.Variable[];
  /**
   * All aggregates found in our suboperations
   */
  aggregates: Algebra.BoundAggregate[];
  /**
   * All HAVING conditions (filters directly on top of a group) found in our suboperations
   */
  having: Expression[];
  /**
   * The VALUES joined on top of a group found in our suboperations, the query's trailing VALUES clause
   */
  values?: PatternValues;
  /**
   * All orderings found in our suboperations
   */
  order: Algebra.Expression[];
  algebraFactory: AlgebraFactory;
  astFactory: AstFactory;
  transformer: AstTransformer;
  /**
   * Transformer the rules traverse the algebra with, the default when undefined.
   */
  // TODO(major): optional type can become mandatory here.
  algebraTransformer?: TransformerSubTyped<Algebra.Operation>;
}

/**
 * Creates the context of a translation from algebra to AST.
 * @param config the transformers the rules traverse with, defaulting to ones that visit all keys.
 * @return the context to start the translation with.
 */
export function createAstContext(config: TransformerConfigs = {}): AstContext {
  return {
    project: false,
    extend: [],
    group: [],
    aggregates: [],
    having: [],
    order: [],
    algebraFactory: new AlgebraFactory(),
    astFactory: new AstFactory(),
    transformer: config.astTransformer ?? new AstTransformer(),
    algebraTransformer: config.algebraTransformer ?? defaultAlgebraTransformer,
  };
}

export type AstIndir<Name extends string, Ret, Arg extends any[]> = IndirDef<AstContext, Name, Ret, Arg>;
export const eTypes = Algebra.ExpressionTypes;

export const resetContext: AstIndir<'resetContext', void, []> = {
  name: 'resetContext',
  fun: () => (c) => {
    c.project = false;
    c.queryGroup = undefined;
    c.extend = [];
    c.group = [];
    c.aggregates = [];
    c.having = [];
    c.values = undefined;
    c.order = [];
  },
};

/**
 * Splits a join of two operands, one of them a VALUES. Join is commutative, so the VALUES can be either operand.
 * @param op - The operation to split.
 * @return the VALUES and the other operand, or undefined when the operation is no such join.
 */
export function splitAlgValuesJoin(op: Algebra.Operation):
  { values: Algebra.Values; other: Algebra.Operation } | undefined {
  if (op.type === types.JOIN && op.input.length === 2) {
    const valuesIndex = op.input.findIndex(operand => operand.type === types.VALUES);
    if (valuesIndex >= 0) {
      return { values: <Algebra.Values> op.input[valuesIndex], other: op.input[1 - valuesIndex] };
    }
  }
}

/**
 * @param group - The group whose aggregates are read.
 * @return the names of the variables the aggregates of the group are bound to.
 */
export function algAggregateVariables(group: Algebra.Group): Set<string> {
  return new Set(group.aggregates.map(aggregate => aggregate.variable.value));
}

/**
 * Collects the names of the variables in the given value, not descending into the given keys of the value itself.
 * A nested subquery only exposes the variables it projects.
 */
export const collectAlgVariables:
AstIndir<'collectVariables', Set<string>, [object, Set<string>, string[]?]> = {
  name: 'collectVariables',
  fun: () => ({ algebraTransformer = defaultAlgebraTransformer }, value, names, ignoreKeysList = []) => {
    const ignoreKeys = new Set(ignoreKeysList);
    const rootContext: VisitContext = { ignoreKeys };
    const nodeContext: VisitContext = {};
    const subqueryContext: VisitContext = { continue: false };
    const addVariables = (term: unknown): void => {
      if (isTerm(term)) {
        forEachTermVariable(term, variable => names.add(variable.value));
      }
    };
    // Callbacks only fire on typed nodes, not on terms, so the visitor of a node reads the terms it holds
    const callbacks = {
      preVisitor: (node: object) => {
        if (node === value) {
          return rootContext;
        }
        return (<Algebra.Operation> node).type === types.PROJECT ? subqueryContext : nodeContext;
      },
      visitor: (node: object) => {
        for (const [ key, held ] of Object.entries(node)) {
          if (node !== value || !ignoreKeys.has(key)) {
            for (const term of Array.isArray(held) ? held : [ held ]) {
              addVariables(term);
            }
          }
        }
      },
    };
    algebraTransformer.visitNode(value, forEveryNodeType(callbacks));
    return names;
  },
};

/**
 * Determines whether a (NOT) EXISTS in the expressions reads one of the variables.
 * Its pattern reads them through substitution, so `replaceAlgAggregatorVariables` does not replace them by aggregates.
 * @param expressions - The expressions to search.
 * @param variables - The names of the variables to find.
 * @return whether the pattern of such an EXISTS mentions one of them.
 */
export const algExistsReadsVariable: AstIndir<'existsReadsVariable', boolean, [Algebra.Expression[], Set<string>]> = {
  name: 'existsReadsVariable',
  fun: ({ SUBRULE }) => ({ algebraTransformer = defaultAlgebraTransformer }, expressions, variables) => {
    const readVariables = new Set<string>();
    algebraTransformer.visitNodeSpecific(expressions, {}, { [types.EXPRESSION]: { [eTypes.EXISTENCE]: {
      preVisitor: () => ({ continue: false }),
      visitor: existence => SUBRULE(collectAlgVariables, existence, readVariables),
    }}});
    return [ ...readVariables ].some(variable => variables.has(variable));
  },
};

/**
 * Finds the group of a query below the given operation.
 * From the top, a group can be wrapped by the extends and orderings of the projection, then the trailing VALUES clause,
 * and then the HAVING conditions. `from` tells which of these the given operation can still be.
 * A filter whose EXISTS reads an aggregate is no HAVING condition, since only the later SELECT expressions bind those.
 * The group then needs a subquery of its own, so none is found.
 */
export const findAlgGroupBelow: AstIndir<
  'findGroupBelow',
Algebra.Group | undefined,
[Algebra.Operation, 'projection' | 'values' | 'having']
> = {
  name: 'findGroupBelow',
  fun: ({ SUBRULE }) => (_, op, from) => {
    let input = op;
    if (from === 'projection') {
      while (input.type === types.EXTEND || input.type === types.ORDER_BY) {
        input = input.input;
      }
    }
    if (from !== 'having') {
      input = splitAlgValuesJoin(input)?.other ?? input;
    }
    const conditions: Algebra.Expression[] = [];
    while (input.type === types.FILTER) {
      conditions.push(input.expression);
      input = input.input;
    }
    if (input.type === types.GROUP && !SUBRULE(algExistsReadsVariable, conditions, algAggregateVariables(input))) {
      return input;
    }
  },
};

export const registerProjection: AstIndir<'registerProjection', void, [Algebra.Operation]> = {
  name: 'registerProjection',
  fun: () => (c, op) => {
    // GRAPH closes projection scope: Graph(?g, P) joins {?g} onto P's result, so an EXTEND
    // inside P must render as a BIND, not get hoisted into the outer SELECT list.
    if (op.type !== types.EXTEND && op.type !== types.ORDER_BY) {
      c.project = false;
    }
  },
};

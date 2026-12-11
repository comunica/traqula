import type { PatternGroup, SparqlQuery } from '@traqula/rules-sparql-1-1';
import type { Algebra } from '../index.js';
import { translateAggregates } from './aggregate.js';
import type { AlgebraIndir } from './core.js';
import {
  findAllVariables,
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
 * The variables of a query, collected once the set is first read.
 * Most queries never create a fresh variable, so they need not walk the whole query, nor walk subqueries again.
 */
class QueryVariables extends Set<string> {
  static {
    // Every set method reads the elements, so each collects them first, also methods of later ECMAScript versions
    for (const key of Reflect.ownKeys(Set.prototype)) {
      const setMethod = <((...args: unknown[]) => unknown) | undefined> Object
        .getOwnPropertyDescriptor(Set.prototype, key)!.value;
      if (key !== 'constructor' && typeof setMethod === 'function') {
        Object.defineProperty(QueryVariables.prototype, key, {
          value(this: QueryVariables, ...args: unknown[]): unknown {
            this.collect();
            return setMethod.apply(this, args);
          },
          writable: true,
          configurable: true,
        });
      }
    }
  }

  private pendingCollection: (() => void) | undefined;

  /**
   * @param collectVariables adds the variables of the query to this set, called once the set is first read.
   */
  public constructor(collectVariables: () => void) {
    super();
    this.pendingCollection = collectVariables;
  }

  public override get size(): number {
    this.collect();
    return super.size;
  }

  /**
   * Collects the variables, unless that already happened.
   */
  private collect(): void {
    const collectVariables = this.pendingCollection;
    if (collectVariables !== undefined) {
      this.pendingCollection = undefined;
      collectVariables();
    }
  }
}

export const translateQuery:
AlgebraIndir<'translateQuery', Algebra.Operation, [SparqlQuery, boolean | undefined, boolean | undefined]> = {
  name: 'translateQuery',
  fun: ({ SUBRULE }) => (c, sparql, quads, blankToVariable) => {
    const F = c.astFactory;
    // Find ALL variables here to fill `variables` array - needed to create fresh variables.
    // They are collected once first used, and they are collected in this set, also when the context holds another one.
    const variables = new QueryVariables(() => {
      const current = c.variables;
      c.variables = variables;
      SUBRULE(findAllVariables, sparql);
      c.variables = current;
    });
    c.variables = variables;
    c.varCount = 0;
    c.useQuads = quads ?? false;

    let result: Algebra.Operation;

    if (F.isQuery(sparql)) {
      SUBRULE(registerContextDefinitions, sparql.context);
      // Group and where are identical, having only 1 makes parsing easier, can be undefined in DESCRIBE
      const group: PatternGroup = sparql.where ?? F.patternGroup([], F.gen());
      result = SUBRULE(translateGraphPattern, group);
      // 18.2.4 Converting Groups, Aggregates, HAVING, final VALUES clause and SELECT Expressions
      result = SUBRULE(translateAggregates, sparql, result);
    } else {
      result = SUBRULE(translateUpdate, sparql);
    }
    if (blankToVariable) {
      result = SUBRULE(translateBlankNodesToVariables, result);
    }

    return result;
  },
};

import type * as RDF from '@rdfjs/types';
import type * as Algebra from '@traqula/algebra-types-sparql/sparql-1-1';
import type {
  Expression,
  ExpressionAggregate,
  ExpressionFunctionCall,
  Ordering,
  PatternBind,
  Query,
  TermIri,
  TermVariable,
  Wildcard,
} from '@traqula/ast-sparql-1-1';
import { getGroupedVariables } from '@traqula/ast-sparql-1-1';
import equal from 'fast-deep-equal';
import type { AlgebraIndir, FlattenedTriple } from './core.js';
import {
  type AstToRdfTerm,
  generateFreshVar,
  inScopeVariables,
  translateDatasetClause,
  translateInlineData,
  translateNamed,
  translateTerm,
} from './general.js';
import { simplifiedJoin, translateExpression } from './patterns.js';
import { translateBasicGraphPattern, translateQuad } from './tripleAndQuad.js';

/**
 * 18.2.4
 */
export const translateAggregates: AlgebraIndir<'translateAggregates', Algebra.Operation, [Query, Algebra.Operation]> = {
  name: 'translateAggregates',
  fun: ({ SUBRULE }) => ({ astFactory: F, algebraFactory: AF, dataFactory: DF }, query, res) => {
    const bindPatterns: PatternBind[] = [];

    const varAggrMap: Record<string, ExpressionAggregate> = Object.create(null);
    const variables = F.isQuerySelect(query) || F.isQueryDescribe(query) ?
      query.variables.map(x => SUBRULE(mapAggregate, x, varAggrMap)) :
      undefined;
    const having = query.solutionModifiers.having ?
      query.solutionModifiers.having.having.map(x => <typeof x>SUBRULE(mapAggregate, x, varAggrMap)) :
      undefined;
    const order = query.solutionModifiers.order ?
      query.solutionModifiers.order.orderDefs.map(x => <typeof x>SUBRULE(mapAggregate, x, varAggrMap)) :
      undefined;

    // Step: GROUP BY - If we found an aggregate, in group by or implicitly, do Group function.
    // 18.2.4.1 Grouping and Aggregation
    const grouped = query.solutionModifiers.group !== undefined || Object.keys(varAggrMap).length > 0;
    if (grouped) {
      const aggregates = Object.keys(varAggrMap).map(var_ =>
        SUBRULE(translateBoundAggregate, varAggrMap[var_], DF.variable(var_)));
      const vars: RDF.Variable[] = [];
      if (query.solutionModifiers.group) {
        for (const expression of query.solutionModifiers.group.groupings) {
          // https://www.w3.org/TR/sparql11-query/#rGroupCondition
          if (F.isTermVariable(expression)) {
            vars.push(<AstToRdfTerm<typeof expression>>SUBRULE(translateTerm, expression));
          } else {
            let var_: RDF.Variable;
            let expr: Expression;
            if ('variable' in expression) {
              var_ = <AstToRdfTerm<typeof expression.variable>>SUBRULE(translateTerm, expression.variable);
              expr = expression.value;
            } else {
              // Unnamed expressions, including non-variable terms like constants or (SPARQL 1.2) triple terms,
              // are bound to a fresh variable
              var_ = SUBRULE(generateFreshVar);
              expr = expression;
            }
            res = AF.createExtend(res, var_, SUBRULE(translateExpression, expr));
            vars.push(var_);
          }
        }
      }
      res = AF.createGroup(res, vars, aggregates);
    }

    // 18.2.4.2
    if (having) {
      for (const filter of having) {
        res = AF.createFilter(res, SUBRULE(translateExpression, filter));
      }
    }

    // 18.2.4.3
    if (query.values) {
      res = SUBRULE(simplifiedJoin, res, SUBRULE(translateInlineData, query.values));
    }

    // 18.2.4.4
    let PatternValues: (RDF.Variable | RDF.NamedNode)[] = [];

    if (variables) {
      // Sort variables for consistent output
      if (variables.some(wild => F.isWildcard(wild))) {
        // Grouping only keeps the variables of the group keys and the trailing VALUES clause in scope
        const inScope = grouped ?
          new Set(getGroupedVariables(query).map(variable => variable.value)) :
          SUBRULE(inScopeVariables, query);
        PatternValues = [ ...inScope.values() ].map(x => DF.variable(x))
          .sort((left, right) => left.value.localeCompare(right.value));
      } else {
        // Wildcard has been filtered out above
        for (const var_ of <(TermVariable | TermIri | PatternBind)[]> variables) {
          // Can have non-variables with DESCRIBE
          if (F.isTerm(var_)) {
            PatternValues.push(<AstToRdfTerm<typeof var_>>SUBRULE(translateTerm, var_));
          } else {
            // ... AS ?x
            PatternValues.push(<AstToRdfTerm<typeof var_.variable>>SUBRULE(translateTerm, var_.variable));
            bindPatterns.push(var_);
          }
        }
      }
    }

    // TODO: Jena simplifies by having a list of extends
    for (const bind of bindPatterns) {
      res = AF.createExtend(
        res,
        <AstToRdfTerm<typeof bind.variable>>SUBRULE(translateTerm, bind.variable),
        SUBRULE(translateExpression, bind.expression),
      );
    }

    // 18.2.5
    // not using toList and toMultiset

    // 18.2.5.1
    if (order) {
      res = AF.createOrderBy(res, order.map((expr) => {
        let result = SUBRULE(translateExpression, expr.expression);
        if (expr.descending) {
          result = AF.createOperatorExpression('desc', [ result ]);
        }
        return result;
      }));
    }

    // 18.2.5.2
    // construct does not need a project (select, ask and describe do)
    if (F.isQuerySelect(query)) {
      // Named nodes are only possible in a DESCRIBE so this cast is safe
      res = AF.createProject(res, <RDF.Variable[]> PatternValues);
    }

    // 18.2.5.3
    if ((<{ distinct?: unknown }>query).distinct) {
      res = AF.createDistinct(res);
    }

    // 18.2.5.4
    if ((<{ reduced?: unknown }>query).reduced) {
      res = AF.createReduced(res);
    }

    if (F.isQueryConstruct(query)) {
      const triples: FlattenedTriple[] = [];
      SUBRULE(translateBasicGraphPattern, query.template.triples, triples);
      res = AF.createConstruct(res, triples.map(quad => SUBRULE(translateQuad, quad)));
    } else if (F.isQueryAsk(query)) {
      res = AF.createAsk(res);
    } else if (F.isQueryDescribe(query)) {
      res = AF.createDescribe(res, PatternValues);
    }

    // Slicing needs to happen after construct/describe
    // 18.2.5.5
    const limitOffset = query.solutionModifiers.limitOffset;
    if (limitOffset?.limit !== undefined || limitOffset?.offset) {
      res = AF.createSlice(res, limitOffset.offset ?? 0, limitOffset.limit);
    }

    if (query.datasets.clauses.length > 0) {
      const clauses = SUBRULE(translateDatasetClause, query.datasets);
      res = AF.createFrom(res, clauses.default, clauses.named);
    }

    return res;
  },
};

export type MapAggregateType = Wildcard | Expression | Ordering | PatternBind;

/**
 * Below this number of aggregates in a record, an aggregate is compared to each of them,
 * which is faster than computing its key. From this number on, the aggregates are indexed by key.
 */
const indexedAggregatesMinimum = 16;

/**
 * Per record of aggregates that {@link mapAggregate} fills, the variables of its aggregates by {@link aggregateKey},
 * so an aggregate is only compared to those with the same key,
 * where comparing it to every registered aggregate took quadratic time in the number of aggregates.
 * The index holds the aggregates the record held when first indexed and those {@link mapAggregate} added since:
 * an aggregate added to the record otherwise is not found, so an equal aggregate gets a variable of its own.
 */
const aggregateIndexes = new WeakMap<Record<string, ExpressionAggregate>, Map<string, string[]>>();

/**
 * A key that is the same for deeply equal aggregates, whatever the order of their object keys.
 */
function aggregateKey(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return String(JSON.stringify(value));
  }
  if (Array.isArray(value)) {
    return `[${value.map(aggregateKey).join(',')}]`;
  }
  const record = <Record<string, unknown>> value;
  return `{${Object.keys(record).sort().map(key => `${JSON.stringify(key)}:${aggregateKey(record[key])}`).join(',')}}`;
}

/**
 * Adds a variable to an index of aggregates, under the key of its aggregate.
 */
function indexVariable(index: Map<string, string[]>, key: string, variable: string): void {
  const variables = index.get(key);
  if (variables === undefined) {
    index.set(key, [ variable ]);
  } else {
    variables.push(variable);
  }
}

/**
 * Returns the variable of the first aggregate in the record that is deeply equal to the given one,
 * or registers the aggregate in the record under a variable it creates.
 */
function aggregateVariable(
  aggregates: Record<string, ExpressionAggregate>,
  aggregate: ExpressionAggregate,
  createVariable: () => string,
): string {
  let index = aggregateIndexes.get(aggregates);
  if (index === undefined) {
    const entries = Object.entries(aggregates);
    if (entries.length < indexedAggregatesMinimum) {
      const match = entries.find(([ , registered ]) => equal(registered, aggregate));
      if (match !== undefined) {
        return match[0];
      }
      const variable = createVariable();
      aggregates[variable] = aggregate;
      return variable;
    }
    index = new Map();
    for (const [ variable, registered ] of entries) {
      indexVariable(index, aggregateKey(registered), variable);
    }
    aggregateIndexes.set(aggregates, index);
  }
  const key = aggregateKey(aggregate);
  const match = index.get(key)?.find(variable => equal(aggregates[variable], aggregate));
  if (match !== undefined) {
    return match;
  }
  const variable = createVariable();
  aggregates[variable] = aggregate;
  indexVariable(index, key, variable);
  return variable;
}

/**
 * Rewrites some of the input sparql object to make use of aggregate variables
 * It thus replaces aggregates by their representative variable and registers the mapping.
 * Custom aggregates are registered as their function call.
 * Add aggregates to the record only through this function once it was called with the record, see aggregateIndexes.
 * TODO(major): include ExpressionFunctionCall in the type of the registered aggregates.
 */
export const mapAggregate:
AlgebraIndir<'mapAggregate', MapAggregateType, [MapAggregateType, Record<string, ExpressionAggregate>]> = {
  name: 'mapAggregate',
  fun: ({ SUBRULE }) => ({ astFactory: F, transformer, namedAggregatorCallback }, thingy, aggregates):
  MapAggregateType => {
    let isCustomAggregate = false;
    if (namedAggregatorCallback !== undefined && F.isExpressionFunctionCall(thingy)) {
      const functionName = SUBRULE(translateNamed, thingy.function);
      isCustomAggregate = namedAggregatorCallback(functionName.value);
    }
    if (F.isExpressionAggregate(thingy) || isCustomAggregate) {
      // Ignore the differences in `loc` and in how IRIs are written (prefixed, relative or full),
      //  so equal aggregates share one variable, also after a round trip through toAst, which writes full IRIs.
      const canonicalAggregate = <ExpressionAggregate> transformer.transformNodeSpecific<'unsafe', object>(
        F.forcedAutoGenTree(thingy),
        {},
        { term: { namedNode: { transform: iri =>
          F.termNamed(F.gen(), SUBRULE(translateNamed, <TermIri> iri).value) }}},
      );
      const variable = aggregateVariable(aggregates, canonicalAggregate, () => SUBRULE(generateFreshVar).value);
      return F.termVariable(variable, F.sourceLocation());
    }

    if (F.isExpressionPure(thingy) && !F.isExpressionPatternOperation(thingy)) {
      return { ...thingy, args: thingy.args.map(x => <typeof x>SUBRULE(mapAggregate, x, aggregates)) };
    }
    // Non-aggregate expression
    if ('expression' in thingy && thingy.expression) {
      return { ...thingy, expression: <typeof thingy.expression>SUBRULE(mapAggregate, thingy.expression, aggregates) };
    }
    return thingy;
  },
};

/**
 * Translates an aggregate registered by {@link mapAggregate}, bound to the given variable.
 * TODO(major): include ExpressionFunctionCall in the input type and BoundNamedAggregate in the output type.
 */
export const translateBoundAggregate:
AlgebraIndir<'translateBoundAggregate', Algebra.BoundAggregate, [ExpressionAggregate, RDF.Variable]> = {
  name: 'translateBoundAggregate',
  fun: ({ SUBRULE }) => ({ astFactory: F, algebraFactory: AF }, thingy, variable) => {
    const aggregate = <ExpressionAggregate | ExpressionFunctionCall> thingy;
    if (F.isExpressionFunctionCall(aggregate)) {
      const named = <Algebra.NamedExpression> SUBRULE(translateExpression, aggregate);
      return <Algebra.BoundAggregate> <unknown>
        AF.createBoundNamedAggregate(variable, named.name, named.args, aggregate.distinct);
    }
    const A = <Algebra.AggregateExpression> SUBRULE(translateExpression, aggregate);
    return { ...A, variable };
  },
};

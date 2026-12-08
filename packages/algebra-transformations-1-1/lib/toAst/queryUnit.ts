import type * as RDF from '@rdfjs/types';
import type { PreOrderMappingReturn } from '@traqula/core';
import type {
  BasicGraphPattern,
  Expression,
  Ordering,
  Pattern,
  PatternBind,
  PatternGroup,
  QueryBase,
  QueryConstruct,
  QuerySelect,
  SolutionModifierGroupBind,
  Sparql11Nodes,
  TermVariable,
} from '@traqula/rules-sparql-1-1';
import type { Algebra } from '../index.js';
import { defaultAlgebraTransformer, types } from '../toAlgebra/index.js';
import { inScopeVariables } from '../util.js';
import type { AstIndir } from './core.js';
import {
  algAggregateVariables,
  collectAlgAggregatesReadByExists,
  collectAlgVariables,
  findAlgGroupBelow,
  resetContext,
  splitAlgValuesJoin,
} from './core.js';
import { translateAlgExpressionOrOrdering, translateAlgPureExpression } from './expression.js';
import type { RdfTermToAst } from './general.js';
import { translateAlgPattern, translateAlgTerm } from './general.js';
import { translateAlgPatternNew } from './pattern.js';

/**
 * Only delegates to {@link translateAlgProject}, like the other query forms.
 * Kept as its own rule so overrides of `translateConstruct` keep being called.
 */
// TODO(major): remove, dispatch CONSTRUCT to translateAlgProject directly
export const translateAlgConstruct: AstIndir<'translateConstruct', PatternGroup, [Algebra.Construct]> = {
  name: 'translateConstruct',
  fun: ({ SUBRULE }) => (_, op) => SUBRULE(translateAlgProject, op, types.CONSTRUCT),
};

// Separate terms from wildcard since we handle them differently
function isSimpleTerm(term: any): term is RDF.Term {
  return term.termType !== undefined && term.termType !== 'Quad' && term.termType !== 'wildcard' &&
    term.termType !== 'Wildcard';
}

/**
 * Replaces the variables bound to aggregates by those aggregates, mutating objects in place.
 * Like toAlgebra's `mapAggregate`, it skips (NOT) EXISTS patterns, as aggregates written there would not
 * aggregate the groups of this query.
 * @param value - The translated AST value to replace in.
 * @param aggregators - The aggregate expressions, by the name of their variable.
 * @return the value with its aggregate variables replaced, mostly of the same type as the given value.
 */
export const replaceAlgAggregatorVariables:
AstIndir<'replaceAggregatorVariables', unknown, [unknown, Record<string, Expression>]> = {
  name: 'replaceAggregatorVariables',
  fun: ({ SUBRULE }) => ({ astFactory: F }, value, aggregators) => {
    const astValue: Sparql11Nodes = isSimpleTerm(value) ? SUBRULE(translateAlgTerm, value) : <Sparql11Nodes> value;

    if (F.isTermVariable(astValue)) {
      if (aggregators[astValue.value]) {
        return aggregators[astValue.value];
      }
    } else if (Array.isArray(value)) {
      value = value.map(element => SUBRULE(replaceAlgAggregatorVariables, element, aggregators));
    } else if (typeof value === 'object' && !F.isExpressionPatternOperation(astValue)) {
      const record = <Record<string, unknown>> value;
      for (const key of Object.keys(record)) {
        record[key] = SUBRULE(replaceAlgAggregatorVariables, record[key], aggregators);
      }
    }
    return value;
  },
};

/**
 * The query forms {@link translateAlgProject} translates.
 */
export type AlgQueryForm = Algebra.Project | Algebra.Ask | Algebra.Describe | Algebra.Construct;

/**
 * Where the input of a query form is cut into a SELECT subquery by {@link wrapAlgInSubquery}.
 */
export interface AlgSubqueryCut {
  /**
   * The outermost operation of the input that moves into the subquery.
   */
  start: Algebra.Operation;
  /**
   * The variables the aggregates of the group are bound to.
   */
  aggregateVariables: Set<string>;
}

/**
 * SELECT expressions are evaluated after the WHERE clause, so an extend can only become a SELECT expression
 * when all extends around it do too. From the first unprojected extend inward, extends are BINDs.
 * @return how many of the given extends, outermost first, can become SELECT expressions.
 */
function countSelectableExtends(
  outermostFirst: Algebra.Extend[],
  isProjected: (variable: RDF.Variable) => boolean,
): number {
  const firstUnprojected = outermostFirst.findIndex(extend => !isProjected(extend.variable));
  return firstUnprojected < 0 ? outermostFirst.length : firstUnprojected;
}

/**
 * Reorders the extends, orderings, and filters between a query form and its group, as far as they commute,
 * so orderings become the ORDER BY clause and filters become HAVING conditions.
 * Filters that stay above the group are left for the own subquery of the group, see {@link translateAlgPatternNew}.
 * @param op - The query form whose input is reordered.
 * @return the query form with its orderings on top and its filters on the group, or the given one if nothing moves.
 */
export const reorderAlgQueryChain: AstIndir<'reorderQueryChain', AlgQueryForm, [AlgQueryForm]> = {
  name: 'reorderQueryChain',
  fun: ({ SUBRULE }) => ({ algebraTransformer = defaultAlgebraTransformer }, op) => {
    type ChainOperation = Algebra.Extend | Algebra.OrderBy | Algebra.Filter;
    // The chain down to the HAVING conditions or the trailing VALUES, outermost first
    const chain: ChainOperation[] = [];
    let bottom = op.input;
    while (bottom.type === types.EXTEND || bottom.type === types.ORDER_BY ||
      (bottom.type === types.FILTER && !SUBRULE(findAlgGroupBelow, bottom, 'having'))) {
      chain.push(bottom);
      bottom = bottom.input;
    }
    if (chain.length === 0) {
      return op;
    }

    // Filters reading only group keys and aggregates move down onto the HAVING conditions
    const valuesJoin = splitAlgValuesJoin(bottom);
    const group = SUBRULE(findAlgGroupBelow, valuesJoin?.other ?? bottom, 'having');
    // The filters of the chain that become HAVING conditions
    const havingFilters = new Set<ChainOperation>();
    if (group) {
      const valuesVariables = new Set(valuesJoin?.values.variables.map(variable => variable.value));
      // The group keys and aggregates, except those the trailing VALUES joins on
      const groupedVariables = new Set(inScopeVariables(group, (operation, callbacks) =>
        algebraTransformer.visitNode(operation, callbacks))
        .map(variable => variable.value)
        .filter(variable => !valuesVariables.has(variable)));
      const readsOnlyGroupedVariables = (expression: Algebra.Expression): boolean =>
        [ ...SUBRULE(collectAlgVariables, expression, new Set()) ].every(variable => groupedVariables.has(variable));
      for (const operation of chain) {
        if (operation.type === types.FILTER && readsOnlyGroupedVariables(operation.expression) &&
          collectAlgAggregatesReadByExists(SUBRULE, algebraTransformer, operation.expression, group.aggregates)
            .size === 0) {
          havingFilters.add(operation);
        }
      }
    }
    if (havingFilters.size > 0) {
      const havingConditions = [ ...havingFilters ].reduceRight<Algebra.Operation>(
        (input, filter) => ({ ...filter, input }),
        valuesJoin?.other ?? bottom,
      );
      if (valuesJoin) {
        const join = <Algebra.Join> bottom;
        const operands = join.input.map(operand => operand === valuesJoin.other ? havingConditions : operand);
        bottom = { ...join, input: operands };
      } else {
        bottom = havingConditions;
      }
    }

    // Orderings move up, keeping their relative order. Filters commute with them, and so do extends,
    //  whose variable is not bound below them and can thus not affect the ordering.
    const remaining = chain.filter(operation => !havingFilters.has(operation));
    const reordered = [
      ...remaining.filter(operation => operation.type === types.ORDER_BY),
      ...remaining.filter(operation => operation.type !== types.ORDER_BY),
    ];
    if (havingFilters.size === 0 && reordered.every((operation, index) => operation === chain[index])) {
      return op;
    }
    const input = reordered.reduceRight<Algebra.Operation>((input, operation) => ({ ...operation, input }), bottom);
    return { ...op, input };
  },
};

/**
 * Determines whether the query form needs the extends and group of its input to be evaluated in a SELECT subquery.
 * Above a group, extends that are not SELECT expressions would be BINDs, evaluated before the grouping.
 * Without a SELECT clause, a query form can moreover only read the group variables of a group.
 * The group is found by {@link findAlgGroupBelow}, below the chain of extends and orderings of the input.
 * @param op - The query form whose input is cut.
 * @return the cut, or undefined when no subquery is needed.
 */
export const findAlgSubqueryCut: AstIndir<'findSubqueryCut', AlgSubqueryCut | undefined, [AlgQueryForm]> = {
  name: 'findSubqueryCut',
  fun: ({ SUBRULE }) => ({ algebraTransformer = defaultAlgebraTransformer }, op) => {
    // The extends on top of the input, outermost first, and the expressions of the orderings among them
    const chainExtends: Algebra.Extend[] = [];
    const orderingExpressions: Algebra.Expression[] = [];
    let input = op.input;
    while (input.type === types.EXTEND || input.type === types.ORDER_BY) {
      if (input.type === types.EXTEND) {
        chainExtends.push(input);
      } else {
        orderingExpressions.push(...input.expressions);
      }
      input = input.input;
    }
    const group = SUBRULE(findAlgGroupBelow, input, 'values');
    if (group) {
      const aggregateVariables = algAggregateVariables(group.aggregates);
      // Without a SELECT clause, no extend or aggregate can become a SELECT expression
      const projected = new Set(op.type === types.PROJECT ? op.variables.map(variable => variable.value) : []);
      const readsUnprojectedAggregate = (expressions: Algebra.Expression | Algebra.Expression[]): boolean =>
        [ ...collectAlgAggregatesReadByExists(SUBRULE, algebraTransformer, expressions, group.aggregates) ]
          .some(variable => !projected.has(variable));
      // An EXISTS can only read an aggregate that a SELECT expression binds. The orderings and the extends
      //  down to the last one whose EXISTS reads an unprojected aggregate thus stay above the subquery.
      const outerExtendCount = chainExtends.reduce((count, extend, index) =>
        readsUnprojectedAggregate(extend.expression) ? index + 1 : count, 0);
      if (outerExtendCount > 0 || readsUnprojectedAggregate(orderingExpressions)) {
        return { start: chainExtends[outerExtendCount] ?? input, aggregateVariables };
      }
      const selectable = countSelectableExtends(chainExtends, variable => projected.has(variable.value));
      if (selectable < chainExtends.length) {
        return { start: chainExtends[selectable], aggregateVariables };
      }
      if (op.type !== types.PROJECT) {
        // Without a SELECT clause, the aggregate variables are only visible from a subquery
        const formVariables = SUBRULE(collectAlgVariables, op, new Set(), [ 'input' ]);
        const readsAggregate = [ ...aggregateVariables ].some(variable => formVariables.has(variable));
        return readsAggregate ? { start: input, aggregateVariables } : undefined;
      }
    }
  },
};

/**
 * Moves the input of a query form, from the cut's `start` inward,
 * into a SELECT subquery projecting everything it binds.
 * Orderings are already above that part, moved there by {@link reorderAlgQueryChain}.
 * Aggregate variables are only projected when the outer query references them.
 */
export const wrapAlgInSubquery: AstIndir<'wrapInSubquery', AlgQueryForm, [AlgQueryForm, AlgSubqueryCut]> = {
  name: 'wrapInSubquery',
  fun: ({ SUBRULE }) => ({
    algebraFactory: AF,
    algebraTransformer = defaultAlgebraTransformer,
  }, op, { start, aggregateVariables }) => {
    // Only steps into the operations a callback asks to continue into
    const chainTransformer = algebraTransformer.clone({ continue: false });
    const outerVariables = new Set<string>();
    // Walk down from the query form to the start of the subquery, through the orderings and extends that stay outside
    const step = (operation: AlgQueryForm | Algebra.Extend | Algebra.OrderBy): PreOrderMappingReturn => {
      SUBRULE(collectAlgVariables, operation, outerVariables, [ 'input' ]);
      if (operation.input === start) {
        const projection = inScopeVariables(
          start,
          (subqueryOperation, callbacks) => algebraTransformer.visitNode(subqueryOperation, callbacks),
        ).filter(variable => !aggregateVariables.has(variable.value) || outerVariables.has(variable.value));
        return { newValue: { ...operation, input: AF.createProject(start, projection) }};
      }
      return { newValue: operation, continue: true };
    };
    return chainTransformer.transformNodePreOrder<'unsafe', typeof op>(op, {
      [types.PROJECT]: step,
      [types.ASK]: step,
      [types.DESCRIBE]: step,
      [types.CONSTRUCT]: step,
      [types.EXTEND]: step,
      [types.ORDER_BY]: step,
    });
  },
};

export const translateAlgProject:
AstIndir<
  'translateProject',
PatternGroup,
[AlgQueryForm, string]
> = {
  name: 'translateProject',
  fun: ({ SUBRULE }) => (c, op, type) => {
    op = SUBRULE(reorderAlgQueryChain, op);
    const cut = SUBRULE(findAlgSubqueryCut, op);
    if (cut) {
      op = SUBRULE(wrapAlgInSubquery, op, cut);
    }
    const F = c.astFactory;
    const result: QueryBase = <any> {
      type: 'query',
      solutionModifiers: {},
      loc: F.gen(),
      datasets: F.datasetClauses([], F.gen()),
      context: [],
    } satisfies Partial<QueryBase>;

    // Makes typing easier in some places
    const select = <QuerySelect> result;
    let variables: RDF.Variable[] | undefined;

    if (type === types.PROJECT) {
      result.subType = 'select';
      variables = (<Algebra.Project>op).variables;
    } else if (type === types.ASK) {
      result.subType = 'ask';
    } else if (type === types.CONSTRUCT) {
      result.subType = 'construct';
      (<QueryConstruct> result).template = F.patternBgp(
        <BasicGraphPattern> (<Algebra.Construct>op).template.map(x => SUBRULE(translateAlgPattern, x)),
        F.gen(),
      );
    } else {
      result.subType = 'describe';
      variables = <RDF.Variable[]>(<Algebra.Describe>op).terms;
    }

    // Backup values in case of nested queries
    // everything in extend, group, etc. is irrelevant for this project call
    const queryGroup = c.queryGroup;
    const extend = c.extend;
    const group = c.group;
    const aggregates = c.aggregates;
    const having = c.having;
    const values = c.values;
    const order = c.order;
    SUBRULE(resetContext);
    c.project = true;
    c.queryGroup = SUBRULE(findAlgGroupBelow, op.input, 'projection');

    // TranslateOperation could give an array.
    let input = [ SUBRULE(translateAlgPatternNew, op.input) ].flat();
    if (input.length === 1 && F.isPatternGroup(input[0])) {
      input = (input[0]).patterns;
    }
    result.where = F.patternGroup(input, F.gen());

    // Map from variable to what agg it represents
    const aggregators: Record<string, Expression> = Object.create(null);
    // These can not reference each other
    for (const agg of c.aggregates) {
      aggregators[(<RdfTermToAst<typeof agg.variable>>SUBRULE(translateAlgTerm, agg.variable)).value] =
        SUBRULE(translateAlgPureExpression, agg);
    }

    // Do these in reverse order since variables in one extend might apply to an expression in another extend
    const extensions: Record<string, Expression> = Object.create(null);
    for (const e of [ ...c.extend ].reverse()) {
      const expr = SUBRULE(translateAlgPureExpression, e.expression);
      extensions[(<RdfTermToAst<typeof e.variable>>SUBRULE(translateAlgTerm, e.variable)).value] =
        <typeof expr>SUBRULE(replaceAlgAggregatorVariables, expr, aggregators);
    }
    // SPARQL can only select an aggregate as `(aggregate AS ?variable)`,
    //  so a SELECT of an aggregate's variable needs the aggregate as its projection expression.
    // SELECT expressions are bound before ORDER BY, so ORDER BY can keep referencing selected aggregates by variable.
    const unselectedAggregators: Record<string, Expression> = Object.assign(Object.create(null), aggregators);
    if (type === types.PROJECT) {
      for (const variable of (<Algebra.Project>op).variables) {
        if (aggregators[variable.value]) {
          extensions[variable.value] = aggregators[variable.value];
          delete unselectedAggregators[variable.value];
        }
      }
    }
    // `DESCRIBE *` of a grouped query describes its named group keys,
    //  so a DESCRIBE without terms can only be written with unnamed group keys.
    SUBRULE(registerAlgGroupBy, result, extensions, type === types.DESCRIBE && variables!.length === 0);
    SUBRULE(registerOrderBy, result, unselectedAggregators);
    // DESCRIBE can only list terms, not `(expr AS ?variable)`, so its extends stay BINDs in the WHERE clause.
    SUBRULE(registerVariables, select, variables, type === types.DESCRIBE ? Object.create(null) : extensions);
    SUBRULE(putExtensionsInGroup, result, extensions);

    // Filters on top of the group are HAVING conditions, they can reference the aggregators
    if (c.having.length > 0) {
      select.solutionModifiers.having = F.solutionModifierHaving(
        c.having.map(expr => <typeof expr> SUBRULE(replaceAlgAggregatorVariables, expr, aggregators)),
        F.gen(),
      );
    }
    SUBRULE(registerValues, result);

    // Recover state
    c.queryGroup = queryGroup;
    c.extend = extend;
    c.group = group;
    c.aggregates = aggregates;
    c.having = having;
    c.values = values;
    c.order = order;

    // Subqueries need to be in a group! Top level grouping is removed at toAst function
    return F.patternGroup([ select ], F.gen());
  },
};

/**
 * Registers the GROUP BY clause, placing the expressions of the extensions binding its keys.
 * @param unnamedKeys - Whether keys bound by an extension become unnamed group expressions
 *  instead of `(expression AS ?key)`.
 */
export const registerAlgGroupBy:
AstIndir<'registerGroupBy', void, [QueryBase, Record<string, Expression>, boolean?]> = {
  name: 'registerGroupBy',
  fun: ({ SUBRULE }) => ({ astFactory: F, group }, result, extensions, unnamedKeys = false) => {
    if (group.length > 0) {
      result.solutionModifiers.group = F.solutionModifierGroup(
        group.map((variable) => {
          const v = <RdfTermToAst<typeof variable>>SUBRULE(translateAlgTerm, variable);
          if (extensions[v.value]) {
            const result = extensions[v.value];
            // Make sure there is only 1 'AS' statement
            delete extensions[v.value];
            if (unnamedKeys) {
              return result;
            }
            return {
              variable: v,
              value: result,
              loc: F.gen(),
            } satisfies SolutionModifierGroupBind;
          }
          return v;
        }),
        F.gen(),
      );
    }
  },
};

/**
 * Aggregators used in an ordering are bound to a variable by the group operation.
 * Such variables are replaced by the aggregator they represent.
 */
export const registerOrderBy:
AstIndir<'registerOrderBy', void, [QueryBase, Record<string, Expression>?]> = {
  name: 'registerOrderBy',
  fun: ({ SUBRULE }) => ({ astFactory: F, order }, result, aggregators = Object.create(null)) => {
    if (order.length > 0) {
      result.solutionModifiers.order = F.solutionModifierOrder(
        order
          .map(x => SUBRULE(translateAlgExpressionOrOrdering, x))
          .map(x => <typeof x>SUBRULE(replaceAlgAggregatorVariables, x, aggregators))
          .map((o: Ordering | Expression) =>
            F.isExpression(o) ?
                ({
                  expression: o,
                  descending: false,
                  loc: F.gen(),
                } satisfies Ordering) :
              o),
        F.gen(),
      );
    }
  },
};

/**
 * The query's trailing VALUES clause is registered by translateAlgJoin, it is consumed here.
 */
export const registerValues: AstIndir<'registerValues', void, [QueryBase]> = {
  name: 'registerValues',
  fun: () => (c, result) => {
    if (c.values) {
      result.values = c.values;
      c.values = undefined;
    }
  },
};

/**
 * Registers the SELECT clause, turning the selected extends and projected aggregates into SELECT expressions.
 * @param select - The query to register the clause on.
 * @param variables - The projected variables, or undefined when the query form has no SELECT clause.
 * @param unplacedExpressions - The expressions not yet placed, by variable name, from which placed ones are removed.
 */
export const registerVariables:
AstIndir<'registerVariables', void, [QuerySelect, RDF.Variable[] | undefined, Record<string, Expression>]> = {
  name: 'registerVariables',
  fun: ({ SUBRULE }) => ({
    astFactory: F,
    algebraTransformer = defaultAlgebraTransformer,
    extend,
    aggregates,
  }, select, variables, unplacedExpressions) => {
    if (variables) {
      // Extends whose expression GROUP BY did not place yet, from outermost to innermost.
      const unplacedExtends = extend.filter(extend => unplacedExpressions[extend.variable.value]);
      const isProjected = (variable: RDF.Variable): boolean => variables.some(term => term.value === variable.value);

      const selectedExtends = unplacedExtends.slice(0, countSelectableExtends(unplacedExtends, isProjected));
      const extendsKeptAsBind = new Set(
        unplacedExtends.slice(selectedExtends.length).map(extend => extend.variable.value),
      );

      // SELECT expressions are evaluated left to right, so an extend must come after the extends it wraps,
      //  and after the aggregates its EXISTS reads. The projection is a set, so the SELECT expressions
      //  can fill their positions in that order: those aggregates, then extends innermost first.
      const aggregatesReadByExists = collectAlgAggregatesReadByExists(
        SUBRULE,
        algebraTransformer,
        selectedExtends.map(extend => extend.expression),
        aggregates,
      );
      const evaluationOrder = [
        ...variables.filter(variable => aggregatesReadByExists.has(variable.value)),
        ...selectedExtends.map(extend => extend.variable).reverse(),
      ];
      const selectedVariables = new Set(evaluationOrder.map(variable => variable.value));
      const orderedVariables = variables.map(variable =>
        selectedVariables.has(variable.value) ? evaluationOrder.shift()! : variable);

      select.variables = orderedVariables.map((term): TermVariable | PatternBind => {
        const v = <RdfTermToAst<typeof term>>SUBRULE(translateAlgTerm, term);
        // Selected extends and projected aggregates become SELECT expressions
        if (unplacedExpressions[v.value] && !extendsKeptAsBind.has(v.value)) {
          const result: Expression = unplacedExpressions[v.value];
          // Remove placed expressions so only unplaced ones remain
          delete unplacedExpressions[v.value];
          return F.patternBind(result, v, F.gen());
        }
        return v;
      });
      // If the * didn't match any variables this would be empty
      if (select.variables.length === 0) {
        select.variables = [ F.wildcard(F.gen()) ];
      }
    }
  },
};

/**
 * It is possible that at this point some extensions have not yet been resolved.
 * These would be bind operations that are not used in a GROUP BY or SELECT body.
 * We still need to add them though, as they could be relevant to the other extensions.
 */
export const putExtensionsInGroup: AstIndir<'putExtensionsInGroup', void, [QueryBase, Record<string, Expression>]> = {
  name: 'putExtensionsInGroup',
  fun: () => ({ astFactory: F }, result, extensions) => {
    const extensionEntries = Object.entries(extensions);
    if (extensionEntries.length > 0) {
      result.where = result.where ?? F.patternGroup([], F.gen());
      // A subquery is only allowed as the entire content of a group, and a FILTER constrains its entire group.
      //  Giving them siblings thus requires them to get a group of their own.
      const patterns = result.where.patterns;
      if ((patterns.length === 1 && F.isQuery(patterns[0])) || patterns.some(pattern => F.isPatternFilter(pattern))) {
        result.where = F.patternGroup([ F.patternGroup(result.where.patterns, F.gen()) ], F.gen());
      }
      for (const [ key, value ] of extensionEntries) {
        result.where.patterns.push(
          F.patternBind(
            value,
            F.termVariable(key, F.gen()),
            F.gen(),
          ),
        );
      }
    }
  },
};

/**
 * If second arg is a Group, we will return a group.
 * @deprecated No longer used: HAVING conditions are now collected by `translateAlgFilter`
 * in `AstContext.having` and emitted by {@link translateAlgProject}.
 */
// TODO(major): remove
export const filterReplace: AstIndir<
  'filterReplace',
PatternGroup | Pattern,
[PatternGroup | Pattern, Record<string, Expression>, Expression[]]
> = {
  name: 'filterReplace',
  fun: ({ SUBRULE }) => ({ astFactory: F }, group, aggregators, havings) => {
    if (!F.isPatternGroup(group)) {
      return group;
    }
    const patterns = group.patterns
      .map(x => SUBRULE(filterReplace, x, aggregators, havings))
      .flatMap((pattern) => {
        if (F.isPatternFilter(pattern) && SUBRULE(objectContainsVariable, pattern, Object.keys(aggregators))) {
          havings.push(
            <typeof pattern.expression>SUBRULE(replaceAlgAggregatorVariables, pattern.expression, aggregators),
          );
          return [];
        }
        return [ pattern ];
      });
    return F.patternGroup(patterns, F.gen());
  },
};

/**
 * @deprecated No longer used, only served {@link filterReplace}.
 */
// TODO(major): remove
export const objectContainsVariable: AstIndir<'objectContainsVariable', boolean, [any, string[]]> = {
  name: 'objectContainsVariable',
  fun: ({ SUBRULE }) => ({ astFactory: F }, o, vals) => {
    const casted = <Sparql11Nodes> o;
    if (F.isTermVariable(casted)) {
      return vals.includes(casted.value);
    }
    if (Array.isArray(o)) {
      return o.some(e => SUBRULE(objectContainsVariable, e, vals));
    }
    if (o === Object(o)) {
      return Object.keys(o).some(key => SUBRULE(objectContainsVariable, o[key], vals));
    }
    return false;
  },
};

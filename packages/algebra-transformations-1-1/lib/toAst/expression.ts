import type * as Algebra from '@traqula/algebra-types-sparql/sparql-1-1';
import type {
  Expression,
  ExpressionAggregate,
  ExpressionFunctionCall,
  ExpressionOperation,
  ExpressionPatternOperation,
  Ordering,
  Wildcard,
} from '@traqula/ast-sparql-1-1';
import type { AstIndir } from './core.js';
import { eTypes } from './core.js';
import { type RdfTermToAst, translateAlgTerm } from './general.js';
import { translateAlgPatternNew } from './pattern.js';

export const translateAlgPureExpression: AstIndir<'translatePureExpression', Expression, [Algebra.Expression]> = {
  name: 'translatePureExpression',
  fun: ({ SUBRULE }) => (_, expr) => {
    switch (expr.subType) {
      case eTypes.AGGREGATE:
        return SUBRULE(translateAlgAggregateExpression, expr);
      case eTypes.EXISTENCE:
        return SUBRULE(translateAlgExistenceExpression, expr);
      case eTypes.NAMED:
        return SUBRULE(translateAlgNamedExpression, expr);
      case eTypes.OPERATOR:
        return SUBRULE(translateAlgPureOperatorExpression, expr);
      case eTypes.TERM:
        return <Expression> SUBRULE(translateAlgTerm, expr.term);
      default:
        throw new Error(`Unknown Expression Operation type ${expr.subType}`);
    }
  },
};

export const translateAlgExpressionOrWild:
AstIndir<'translateExpressionOrWild', Expression | Wildcard, [Algebra.Expression]> = {
  name: 'translateExpressionOrWild',
  fun: ({ SUBRULE }) => (_, expr) => expr.subType === eTypes.WILDCARD ?
    SUBRULE(translateAlgWildcardExpression, expr) :
    SUBRULE(translateAlgPureExpression, expr),
};

export const translateAlgExpressionOrOrdering:
AstIndir<'translateExpressionOrOrdering', Expression | Ordering, [Algebra.Expression]> = {
  name: 'translateExpressionOrOrdering',
  fun: ({ SUBRULE }) => (_, expr) =>
    expr.subType === eTypes.OPERATOR ?
      SUBRULE(translateAlgOperatorExpression, expr) :
      SUBRULE(translateAlgPureExpression, expr),
};

export const translateAlgAnyExpression:
AstIndir<'translateAnyExpression', Expression | Ordering | Wildcard, [Algebra.Expression]> = {
  name: 'translateAnyExpression',
  fun: ({ SUBRULE }) => (_, expr) => expr.subType === eTypes.OPERATOR ?
    SUBRULE(translateAlgOperatorExpression, expr) :
    SUBRULE(translateAlgExpressionOrWild, expr),
};

export const translateAlgAggregateExpression:
AstIndir<'translateAggregateExpression', ExpressionAggregate, [Algebra.AggregateExpression]> = {
  name: 'translateAggregateExpression',
  fun: ({ SUBRULE }) => ({ astFactory: F }, expr) =>
    F.aggregate(
      expr.aggregator,
      expr.distinct,
      SUBRULE(translateAlgExpressionOrWild, expr.expression),
      expr.separator,
      F.gen(),
    ),
};

/**
 * The pattern of an EXISTS is not part of the query holding it, so a group within it is translated in a subquery
 * of its own, also when it is the very group of that query, as it can be in algebra not made by the parser.
 */
export const translateAlgExistenceExpression:
AstIndir<'translateExistenceExpression', ExpressionPatternOperation, [Algebra.ExistenceExpression]> = {
  name: 'translateExistenceExpression',
  fun: ({ SUBRULE }) => (c, expr) => {
    const F = c.astFactory;
    const queryGroup = c.queryGroup;
    c.queryGroup = undefined;
    // TranslateOperation can give an array
    const patterns = [ SUBRULE(translateAlgPatternNew, expr.input) ].flat();
    c.queryGroup = queryGroup;
    return F.expressionPatternOperation(expr.not ? 'notexists' : 'exists', F.patternGroup(patterns, F.gen()), F.gen());
  },
};

/**
 * Translates a named expression, including a custom aggregate, to a function call.
 */
export const translateAlgNamedExpression:
AstIndir<'translateNamedExpression', ExpressionFunctionCall, [Algebra.NamedExpression]> = {
  name: 'translateNamedExpression',
  fun: ({ SUBRULE }) => ({ astFactory: F }, expr) =>
    F.expressionFunctionCall(
      <RdfTermToAst<typeof expr.name>> SUBRULE(translateAlgTerm, expr.name),
      expr.args.map(x => SUBRULE(translateAlgPureExpression, x)),
      expr.distinct === true,
      F.gen(),
    ),
};

export const translateAlgPureOperatorExpression:
AstIndir<'translatePureOperatorExpression', ExpressionOperation, [Algebra.OperatorExpression]> = {
  name: 'translatePureOperatorExpression',
  fun: ({ SUBRULE }) => ({ astFactory: F }, expr) =>
    F.expressionOperation(
      expr.operator,
      expr.args.map(x => SUBRULE(translateAlgPureExpression, x)),
      F.gen(),
    ),
};

export const translateAlgOperatorExpression:
AstIndir<'translateOperatorExpression', Ordering | ExpressionOperation, [Algebra.OperatorExpression]> = {
  name: 'translateOperatorExpression',
  fun: ({ SUBRULE }) => ({ astFactory: F }, expr) => {
    if (expr.operator === 'desc') {
      return { expression: SUBRULE(translateAlgPureExpression, expr.args[0]), descending: true, loc: F.gen() };
    }
    return SUBRULE(translateAlgPureOperatorExpression, expr);
  },
};

export const translateAlgWildcardExpression:
AstIndir<'translateWildcardExpression', Wildcard, [ Algebra.WildcardExpression ]> = {
  name: 'translateWildcardExpression',
  fun: () => ({ astFactory: F }, _) =>
    F.wildcard(F.gen()),
};

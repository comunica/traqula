import type {
  Expression,
  ExpressionAggregateDefault,
  ExpressionOperation,
  ExpressionPatternOperation,
  TermVariable,
} from '@traqula/ast-sparql-1-1';
import type { TokenType } from '@traqula/chevrotain';
import { unCapitalize } from '@traqula/core';
import { var_, expression, expressionList, groupGraphPattern } from './grammar/index.js';
import * as l from './lexer/index.js';
import type { SparqlGrammarRule } from './sparql11HelperTypes.js';

export type ExpressionFunctionX<U extends Expression[]> = ExpressionOperation & {
  args: U;
};

export type RuleDefExpressionFunctionX<T extends string, U extends Expression[]>
  = SparqlGrammarRule<T, ExpressionFunctionX<U>>;

/**
 * Create a grammar rule for a SPARQL built-in function that takes exactly one expression argument.
 * The rule name is derived from the token name (uncapitalized).
 * @param func - The lexer token for the built-in function keyword.
 */
export function funcExpr1<T extends string>(func: TokenType & { name: T }):
RuleDefExpressionFunctionX<Uncapitalize<T>, [Expression]> {
  return {
    name: unCapitalize(func.name),
    impl: ({ ACTION, SUBRULE, CONSUME }) => (C) => {
      const operator = CONSUME(func);
      CONSUME(l.symbols.LParen);
      const arg = SUBRULE(expression);
      const close = CONSUME(l.symbols.RParen);
      return ACTION(() =>
        C.astFactory.expressionOperation(operator.image, [ arg ], C.astFactory.sourceLocation(operator, close)));
    },
  };
}

/**
 * Create a grammar rule for a SPARQL built-in function that takes exactly two expression arguments.
 * @param func - The lexer token for the built-in function keyword.
 */
export function funcExpr2<T extends string>(func: TokenType & { name: T }):
RuleDefExpressionFunctionX<Uncapitalize<T>, [Expression, Expression]> {
  return {
    name: unCapitalize(func.name),
    impl: ({ ACTION, CONSUME, SUBRULE1, SUBRULE2 }) => (C) => {
      const operator = CONSUME(func);
      CONSUME(l.symbols.LParen);
      const arg1 = SUBRULE1(expression);
      CONSUME(l.symbols.comma);
      const arg2 = SUBRULE2(expression);
      const close = CONSUME(l.symbols.RParen);
      return ACTION(() =>
        C.astFactory.expressionOperation(operator.image, [ arg1, arg2 ], C.astFactory.sourceLocation(operator, close)));
    },
  };
}

/**
 * Create a grammar rule for a SPARQL built-in function that takes exactly three expression arguments.
 * @param func - The lexer token for the built-in function keyword.
 */
export function funcExpr3<T extends string>(func: TokenType & { name: T }):
RuleDefExpressionFunctionX<Uncapitalize<T>, [Expression, Expression, Expression]> {
  return {
    name: unCapitalize(func.name),
    impl: ({ ACTION, CONSUME, CONSUME1, CONSUME2, SUBRULE1, SUBRULE2, SUBRULE3 }) => (C) => {
      const operator = CONSUME(func);
      CONSUME(l.symbols.LParen);
      const arg1 = SUBRULE1(expression);
      CONSUME1(l.symbols.comma);
      const arg2 = SUBRULE2(expression);
      CONSUME2(l.symbols.comma);
      const arg3 = SUBRULE3(expression);
      const close = CONSUME(l.symbols.RParen);

      return ACTION(() =>
        C.astFactory.expressionOperation(
          operator.image,
          [ arg1, arg2, arg3 ],
          C.astFactory.sourceLocation(operator, close),
        ));
    },
  };
}

/**
 * Create a grammar rule for a SPARQL built-in function that takes exactly one variable argument.
 * @param func - The lexer token for the built-in function keyword.
 */
export function funcVar1<T extends string>(func: TokenType & { name: T }):
RuleDefExpressionFunctionX<Uncapitalize<T>, [TermVariable]> {
  return {
    name: unCapitalize(func.name),
    impl: ({ ACTION, SUBRULE, CONSUME }) => (C) => {
      const operator = CONSUME(func);
      CONSUME(l.symbols.LParen);
      const arg = SUBRULE(var_);
      const close = CONSUME(l.symbols.RParen);
      return ACTION(() =>
        C.astFactory.expressionOperation(operator.image, [ arg ], C.astFactory.sourceLocation(operator, close)));
    },
  };
}

/**
 * Create a grammar rule for a SPARQL built-in function that takes zero or one expression argument.
 * Supports both `FUNC(expr)` and `FUNC NIL` syntax.
 * @param func - The lexer token for the built-in function keyword.
 */
export function funcExprOrNil1<T extends string>(func: TokenType & { name: T }):
RuleDefExpressionFunctionX<Uncapitalize<T>, [] | [Expression]> {
  return {
    name: unCapitalize(func.name),
    impl: ({ ACTION, CONSUME, OR, SUBRULE }) => (C) => {
      const operator = CONSUME(func);
      return OR<ExpressionFunctionX<[] | [Expression]>>([
        { ALT: () => {
          CONSUME(l.symbols.LParen);
          const arg = SUBRULE(expression);
          const close = CONSUME(l.symbols.RParen);
          return ACTION(() =>
            C.astFactory.expressionOperation(operator.image, [ arg ], C.astFactory.sourceLocation(operator, close)));
        } },
        { ALT: () => {
          const nil = CONSUME(l.terminals.nil);
          return ACTION(() =>
            C.astFactory.expressionOperation(operator.image, [], C.astFactory.sourceLocation(operator, nil)));
        } },
      ]);
    },
  };
}

/**
 * Create a grammar rule for a SPARQL built-in function that takes no arguments (NIL syntax only).
 * @param func - The lexer token for the built-in function keyword.
 */
export function funcNil1<T extends string>(func: TokenType & { name: T }):
RuleDefExpressionFunctionX<Uncapitalize<T>, []> {
  return {
    name: unCapitalize(func.name),
    impl: ({ ACTION, CONSUME }) => (C) => {
      const operator = CONSUME(func);
      const nil = CONSUME(l.terminals.nil);
      return ACTION(() =>
        C.astFactory.expressionOperation(operator.image, [], C.astFactory.sourceLocation(operator, nil)));
    },
  };
}

/**
 * Create a grammar rule for a SPARQL built-in function that takes an expression list argument.
 * @param func - The lexer token for the built-in function keyword.
 */
export function funcExprList1<T extends string>(func: TokenType & { name: T }):
RuleDefExpressionFunctionX<Uncapitalize<T>, Expression[]> {
  return {
    name: unCapitalize(func.name),
    impl: ({ ACTION, CONSUME, SUBRULE }) => (C) => {
      const operator = CONSUME(func);
      const args = SUBRULE(expressionList);
      return ACTION(() =>
        C.astFactory.expressionOperation(operator.image, args.val, C.astFactory.sourceLocation(operator, args)));
    },
  };
}

/**
 * Create a grammar rule for a SPARQL built-in function that takes two or three expression arguments.
 * @param func - The lexer token for the built-in function keyword.
 */
export function funcExpr2or3<T extends string>(func: TokenType & { name: T }):
RuleDefExpressionFunctionX<Uncapitalize<T>, [Expression, Expression] | [Expression, Expression, Expression]> {
  return {
    name: unCapitalize(func.name),
    impl: ({ ACTION, CONSUME, SUBRULE1, SUBRULE2, SUBRULE3, CONSUME1, OPTION, CONSUME2 }) =>
      (C) => {
        const operator = CONSUME(func);
        CONSUME(l.symbols.LParen);
        const arg1 = SUBRULE1(expression);
        CONSUME1(l.symbols.comma);
        const arg2 = SUBRULE2(expression);
        const arg3 = OPTION(() => {
          CONSUME2(l.symbols.comma);
          return SUBRULE3(expression);
        });
        const close = CONSUME(l.symbols.RParen);
        return ACTION(() => C.astFactory.expressionOperation(
          operator.image,
          arg3 ? <const> [ arg1, arg2, arg3 ] : <const> [ arg1, arg2 ],
          C.astFactory.sourceLocation(operator, close),
        ));
      },
  };
}

/**
 * Create a grammar rule for a SPARQL built-in function that takes three or four expression arguments.
 * @param func - The lexer token for the built-in function keyword.
 */
export function funcExpr3or4<T extends string>(func: TokenType & { name: T }):
RuleDefExpressionFunctionX<
  Uncapitalize<T>,
    [Expression, Expression, Expression] | [Expression, Expression, Expression, Expression]
> {
  return {
    name: unCapitalize(func.name),
    impl: ({
      ACTION,
      CONSUME,
      SUBRULE1,
      SUBRULE2,
      SUBRULE3,
      SUBRULE4,
      CONSUME1,
      OPTION,
      CONSUME2,
      CONSUME3,
    }) =>
      (C) => {
        const operator = CONSUME(func);
        CONSUME(l.symbols.LParen);
        const arg1 = SUBRULE1(expression);
        CONSUME1(l.symbols.comma);
        const arg2 = SUBRULE2(expression);
        CONSUME2(l.symbols.comma);
        const arg3 = SUBRULE3(expression);
        const arg4 = OPTION(() => {
          CONSUME3(l.symbols.comma);
          return SUBRULE4(expression);
        });
        const close = CONSUME(l.symbols.RParen);
        return ACTION(() => C.astFactory.expressionOperation(
          operator.image,
          arg4 ? <const> [ arg1, arg2, arg3, arg4 ] : <const> [ arg1, arg2, arg3 ],
          C.astFactory.sourceLocation(operator, close),
        ));
      },
  };
}

/**
 * Create a grammar rule for a SPARQL built-in function that takes a GroupGraphPattern argument
 * (e.g. EXISTS, NOT EXISTS).
 * @param func - The lexer token for the built-in function keyword.
 */
export function funcGroupGraphPattern<T extends string>(func: TokenType & { name: T }):
SparqlGrammarRule<Uncapitalize<T>, ExpressionPatternOperation> {
  return {
    name: unCapitalize(func.name),
    impl: ({ ACTION, SUBRULE, CONSUME }) => (C) => {
      const operator = CONSUME(func);
      const group = SUBRULE(groupGraphPattern);
      return ACTION(() => C.astFactory.expressionPatternOperation(
        operator.image,
        group,
        C.astFactory.sourceLocation(operator, group),
      ));
    },
  };
}

export type RuleDefExpressionAggregatorX<T extends string> = SparqlGrammarRule<T, ExpressionAggregateDefault>;

/**
 * Create a grammar rule for a SPARQL aggregate function (e.g. SUM, AVG, MIN, MAX)
 * that takes a single expression with an optional DISTINCT modifier.
 * @param func - The lexer token for the aggregate function keyword.
 */
export function baseAggregateFunc<T extends string>(func: TokenType & { name: T }):
RuleDefExpressionAggregatorX<Uncapitalize<T>> {
  return {
    name: unCapitalize(func.name),
    impl: ({ ACTION, CONSUME, SUBRULE, OPTION }) => (C) => {
      const operator = CONSUME(func);
      CONSUME(l.symbols.LParen);
      const distinct = OPTION(() => CONSUME(l.distinct));
      const expr1 = SUBRULE(expression);
      const close = CONSUME(l.symbols.RParen);

      return ACTION(() => C.astFactory.aggregate(
        operator.image,
        distinct !== undefined,
        expr1,
        undefined,
        C.astFactory.sourceLocation(operator, close),
      ));
    },
  };
}

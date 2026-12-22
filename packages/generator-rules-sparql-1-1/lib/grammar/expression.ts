import type {
  IArgList,
  Expression,
  ExpressionFunctionCall,
  TermIri,
  SparqlGeneratorRule,
} from '@traqula/ast-sparql-1-1';
import type { Wrap } from '@traqula/core-ast';
import { aggregate } from './builtIn.js';
import {
  varOrTerm,
} from './general.js';
import {
  iri,
} from './literals.js';
import { groupGraphPattern } from './whereClause.js';

/**
 * [[71]](https://www.w3.org/TR/sparql11-query/#rArgList)
 */
export const argList: SparqlGeneratorRule<'argList', Wrap<IArgList>> = <const> {
  name: 'argList',
  gImpl: ({ SUBRULE, PRINT_WORD }) => (ast, { astFactory: F }) => {
    F.printFilter(ast, () => {
      PRINT_WORD('(');
      if (ast.val.distinct) {
        PRINT_WORD('DISTINCT');
      }
    });
    const [ head, ...tail ] = ast.val.args;
    if (head) {
      SUBRULE(expression, head);
    }
    for (const expr of tail) {
      F.printFilter(ast, () => PRINT_WORD(','));
      SUBRULE(expression, expr);
    }
    F.printFilter(ast, () => PRINT_WORD(')'));
  },
};

const binaryInfixOperators = new Set([ '||', '&&', '=', '!=', '<', '>', '<=', '>=', '+', '-', '*', '/' ]);

export type { IArgList } from '@traqula/ast-sparql-1-1';

/**
 * The prefix operators of an expression operation, mapped to the symbol they are generated as.
 */
export const prefixOperators: ReadonlyMap<string, string> = new Map([
  [ '!', '!' ],
  [ 'uplus', '+' ],
  [ 'uminus', '-' ],
]);

/**
 * [[110]](https://www.w3.org/TR/sparql11-query/#rExpression)
 */
export const expression: SparqlGeneratorRule<'expression', Expression> = <const> {
  name: 'expression',
  gImpl: ({ SUBRULE, PRINT_WORD }) => (ast, { astFactory: F }) => {
    if (F.isTerm(ast)) {
      SUBRULE(varOrTerm, ast);
    } else if (F.isExpressionPatternOperation(ast)) {
      const patterns = ast.args;
      F.printFilter(ast, () => PRINT_WORD(ast.operator === 'exists' ? 'EXISTS' : 'NOT EXISTS'));
      SUBRULE(groupGraphPattern, patterns);
    } else if (F.isExpressionFunctionCall(ast)) {
      SUBRULE(iriOrFunction, ast);
    } else if (F.isExpressionAggregate(ast)) {
      SUBRULE(aggregate, ast);
    } else if (ast.operator === 'in' || ast.operator === 'notin') {
      // Always bracketed: HAVING and GROUP BY generation relies on this
      const [ left, ...right ] = ast.args;
      F.printFilter(ast, () => PRINT_WORD('('));
      SUBRULE(expression, left);
      F.printFilter(ast, () => PRINT_WORD(ast.operator === 'in' ? 'IN' : 'NOT IN'));
      SUBRULE(argList, F.wrap({ args: right, distinct: false }, ast.loc));
      F.printFilter(ast, () => PRINT_WORD(')'));
    } else if (binaryInfixOperators.has(ast.operator)) {
      // Always bracketed. More than two operands are chained, which parses left-deep: ( ?a || ?b || ?c )
      const [ firstOperand, ...otherOperands ] = ast.args;
      F.printFilter(ast, () => PRINT_WORD('('));
      SUBRULE(expression, firstOperand);
      for (const operand of otherOperands) {
        F.printFilter(ast, () => PRINT_WORD(ast.operator));
        SUBRULE(expression, operand);
      }
      F.printFilter(ast, () => PRINT_WORD(')'));
    } else if (prefixOperators.has(ast.operator)) {
      const [ expr ] = <[Expression]>ast.args;
      F.printFilter(ast, () => PRINT_WORD(prefixOperators.get(ast.operator)!));
      // A prefix operator only accepts a primary expression: `- ( - ?x )`, not `- - ?x`
      const addBrackets = F.isExpressionOperator(expr) && prefixOperators.has(expr.operator);
      if (addBrackets) {
        F.printFilter(ast, () => PRINT_WORD('('));
      }
      SUBRULE(expression, expr);
      if (addBrackets) {
        F.printFilter(ast, () => PRINT_WORD(')'));
      }
    } else {
      F.printFilter(ast, () => PRINT_WORD(ast.operator.toUpperCase(), '('));
      const [ head, ...tail ] = ast.args;
      if (head) {
        SUBRULE(expression, head);
      }
      for (const arg of tail) {
        F.printFilter(ast, () => PRINT_WORD(','));
        SUBRULE(expression, arg);
      }
      F.printFilter(ast, () => PRINT_WORD(')'));
    }
  },
};

/**
 * [[128]](https://www.w3.org/TR/sparql11-query/#ririOrFunction)
 */
export const iriOrFunction: SparqlGeneratorRule<'iriOrFunction', TermIri | ExpressionFunctionCall> = <const> {
  name: 'iriOrFunction',
  gImpl: ({ SUBRULE }) => (ast, { astFactory: F }) => {
    if (F.isTermNamed(ast)) {
      SUBRULE(iri, ast);
    } else {
      SUBRULE(iri, ast.function);
      SUBRULE(argList, F.wrap({ args: ast.args, distinct: ast.distinct }, ast.loc));
    }
  },
};

import type {
  SolutionModifierGroup,
  SolutionModifierHaving,
  SolutionModifierOrder,
  SolutionModifierLimitOffset,
  SolutionModifiers,
  SparqlGeneratorRule,
} from '@traqula/ast-sparql-1-1';
import { expression, prefixOperators } from './expression.js';
import { var_ } from './general.js';

/**
 * [[18]](https://www.w3.org/TR/sparql11-query/#rSolutionModifier)
 */
export const solutionModifier: SparqlGeneratorRule<'solutionModifier', SolutionModifiers> = <const> {
  name: 'solutionModifier',
  gImpl: ({ SUBRULE }) => (ast) => {
    if (ast.group) {
      SUBRULE(groupClause, ast.group);
    }
    if (ast.having) {
      SUBRULE(havingClause, ast.having);
    }
    if (ast.order) {
      SUBRULE(orderClause, ast.order);
    }
    if (ast.limitOffset) {
      SUBRULE(limitOffsetClauses, ast.limitOffset);
    }
  },
};

// HAVING and GROUP BY conditions must be a call or bracketed (GROUP BY also allows a variable).
// `expression` brackets infix operators itself, so only terms and prefix operators need added brackets.

/**
 * [[19]](https://www.w3.org/TR/sparql11-query/#rGroupClause)
 */
export const groupClause: SparqlGeneratorRule<'groupClause', SolutionModifierGroup> = <const> {
  name: 'groupClause',
  gImpl: ({ PRINT_WORDS, SUBRULE, PRINT_ON_EMPTY }) => (ast, { astFactory: F }) => {
    F.printFilter(ast, () => {
      PRINT_ON_EMPTY('GROUP BY ');
    });
    for (const grouping of ast.groupings) {
    // Separate the conditions, otherwise `GROUP BY ?a ex:f(?b)` would be generated as `GROUP BY ?aex:f(?b)`
      F.printFilter(ast, () => PRINT_WORDS(''));
      if (F.isExpression(grouping)) {
      // `GROUP BY (!?a)`, not `GROUP BY ! ?a`
        const addBrackets = (F.isTerm(grouping) && !F.isTermVariable(grouping)) ||
        (F.isExpressionOperator(grouping) && prefixOperators.has(grouping.operator));
        if (addBrackets) {
          F.printFilter(grouping, () => PRINT_WORDS('('));
        }
        SUBRULE(expression, grouping);
        if (addBrackets) {
          F.printFilter(grouping, () => PRINT_WORDS(')'));
        }
      } else {
        F.printFilter(ast, () => PRINT_WORDS('('));
        SUBRULE(expression, grouping.value);
        F.printFilter(ast, () => PRINT_WORDS('AS'));
        SUBRULE(var_, grouping.variable);
        F.printFilter(ast, () => PRINT_WORDS(')'));
      }
    }
  },
};

/**
 * [[21]](https://www.w3.org/TR/sparql11-query/#rHavingClause)
 */
export const havingClause: SparqlGeneratorRule<'havingClause', SolutionModifierHaving> = <const> {
  name: 'havingClause',
  gImpl: ({ PRINT_ON_EMPTY, PRINT_WORD, SUBRULE }) => (ast, { astFactory: F }) => {
    F.printFilter(ast, () => {
      PRINT_ON_EMPTY('HAVING ');
    });
    for (const having of ast.having) {
    // `HAVING (!BOUND(?o))`, not `HAVING ! BOUND( ?o )`
      const addBrackets = F.isTerm(having) ||
      (F.isExpressionOperator(having) && prefixOperators.has(having.operator));
      if (addBrackets) {
        F.printFilter(having, () => PRINT_WORD('('));
      }
      SUBRULE(expression, having);
      if (addBrackets) {
        F.printFilter(having, () => PRINT_WORD(')'));
      }
    }
  },
};

/**
 * [[23]](https://www.w3.org/TR/sparql11-query/#rOrderClause)
 */
export const orderClause: SparqlGeneratorRule<'orderClause', SolutionModifierOrder> = <const> {
  name: 'orderClause',
  gImpl: ({ PRINT_WORDS, PRINT_ON_EMPTY, SUBRULE }) => (ast, { astFactory: F }) => {
    F.printFilter(ast, () => {
      PRINT_ON_EMPTY('ORDER BY ');
    });
    for (const ordering of ast.orderDefs) {
      if (ordering.descending) {
        F.printFilter(ast, () => PRINT_WORDS('DESC'));
      } else {
        F.printFilter(ast, () => PRINT_WORDS('ASC'));
      }
      F.printFilter(ast, () => PRINT_WORDS('('));
      SUBRULE(expression, ordering.expression);
      F.printFilter(ast, () => PRINT_WORDS(')'));
    }
  },
};

/**
 * Parses limit and or offset in any order.
 * [[25]](https://www.w3.org/TR/sparql11-query/#rLimitOffsetClauses)
 */
export const limitOffsetClauses: SparqlGeneratorRule<'limitOffsetClauses', SolutionModifierLimitOffset> = <const> {
  name: 'limitOffsetClauses',
  gImpl: ({ PRINT_WORDS, NEW_LINE }) => (ast, { astFactory: F }) => {
    F.printFilter(ast, () => {
      NEW_LINE();
      if (ast.limit !== undefined) {
        PRINT_WORDS('LIMIT', String(ast.limit));
      }
      if (ast.offset) {
        PRINT_WORDS('OFFSET', String(ast.offset));
      }
    });
  },
};

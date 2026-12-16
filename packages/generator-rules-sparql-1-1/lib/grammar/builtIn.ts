import type {
  ExpressionAggregate,
  SparqlGeneratorRule,
} from '@traqula/ast-sparql-1-1';

import { expression } from './expression.js';
import { stringEscapedLexical } from './literals.js';

/**
 * [[127]](https://www.w3.org/TR/sparql11-query/#rBuiltInCall)
 */
export const aggregate: SparqlGeneratorRule<'aggregate', ExpressionAggregate> = <const> {
  name: 'aggregate',
  gImpl: ({ SUBRULE, PRINT_WORD }) => (ast, { astFactory: F }) => {
    F.printFilter(ast, () => {
      PRINT_WORD(ast.aggregation.toUpperCase(), '(');
      if (ast.distinct) {
        PRINT_WORD('DISTINCT');
      }
    });
    const arg = ast.expression[0];
    if (F.isWildcard(arg)) {
      F.printFilter(ast, () => PRINT_WORD('*'));
    } else {
      SUBRULE(expression, arg);
    }
    if (F.isExpressionAggregateSeparator(ast)) {
      F.printFilter(ast, () => PRINT_WORD(';', 'SEPARATOR', '=', stringEscapedLexical(ast.separator)));
    }
    F.printFilter(ast, () => PRINT_WORD(')'));
  },
};

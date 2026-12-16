import type {
  HandledByBase,
  Query,
  QueryAsk,
  QueryConstruct,
  QueryDescribe,
  QuerySelect,
  Wildcard,
  SparqlGeneratorRule,
} from '@traqula/ast-sparql-1-1';
import type { Wrap } from '@traqula/core-ast';
import { traqulaIndentation } from '@traqula/core-ast';
import { datasetClauseStar } from './dataSetClause.js';
import { expression } from './expression.js';
import { prologue, var_, varOrTerm } from './general.js';
import { solutionModifier } from './solutionModifier.js';
import { triplesBlock } from './tripleBlock.js';
import { inlineData, whereClause } from './whereClause.js';

export type { HandledByBase } from '@traqula/ast-sparql-1-1';

/**
 * [[2]](https://www.w3.org/TR/sparql11-query/#rQuery)
 */
export const query: SparqlGeneratorRule<'query', Query> = <const> {
  name: 'query',
  gImpl: ({ SUBRULE }) => (ast, { astFactory: F }) => {
    SUBRULE(prologue, ast.context);
    if (F.isQuerySelect(ast)) {
      SUBRULE(selectQuery, ast);
    } else if (F.isQueryConstruct(ast)) {
      SUBRULE(constructQuery, ast);
    } else if (F.isQueryDescribe(ast)) {
      SUBRULE(describeQuery, ast);
    } else {
      SUBRULE(askQuery, ast);
    }
    if (ast.values) {
      SUBRULE(inlineData, ast.values);
    }
  },
};

/**
 * [[7]](https://www.w3.org/TR/sparql11-query/#rSelectQuery)
 * Does not validate the projection: that depends on the trailing VALUES clause (18.2.4.3),
 * so {@link query} and `queryOrUpdate` validate it once that clause is parsed, see {@link validateQuery}.
 * Callers that invoke this rule directly should invoke `validateSelectQuery` on its result,
 * including the trailing VALUES clause, themselves.
 */
export const selectQuery: SparqlGeneratorRule<'selectQuery', Omit<QuerySelect, HandledByBase>> = <const> {
  name: 'selectQuery',
  gImpl: ({ SUBRULE }) => (ast, { astFactory: F }) => {
    SUBRULE(selectClause, F.wrap({
      variables: ast.variables,
      distinct: ast.distinct,
      reduced: ast.reduced,
    }, F.sourceLocation(...ast.variables)));
    SUBRULE(datasetClauseStar, ast.datasets);
    SUBRULE(whereClause, F.wrap(ast.where, ast.where.loc));
    SUBRULE(solutionModifier, ast.solutionModifiers);
  },
};

/**
 * [[9]](https://www.w3.org/TR/sparql11-query/#rSelectClause)
 */
export const selectClause: SparqlGeneratorRule<
  'selectClause',
  Wrap<Pick<QuerySelect, 'variables' | 'distinct' | 'reduced'>>
> = {
  name: 'selectClause',
  gImpl: ({ SUBRULE, PRINT_WORD, PRINT_ON_EMPTY }) => (ast, { astFactory: F }) => {
    F.printFilter(ast, () => {
      PRINT_ON_EMPTY('SELECT ');
      if (ast.val.distinct) {
        PRINT_WORD('DISTINCT');
      } else if (ast.val.reduced) {
        PRINT_WORD('REDUCED');
      }
    });
    for (const variable of ast.val.variables) {
      if (F.isWildcard(variable)) {
        F.printFilter(ast, () => PRINT_WORD('*'));
      } else if (F.isTerm(variable)) {
        SUBRULE(var_, variable);
      } else {
        F.printFilter(ast, () => PRINT_WORD('('));
        SUBRULE(expression, variable.expression);
        F.printFilter(ast, () => PRINT_WORD('AS'));
        SUBRULE(var_, variable.variable);
        F.printFilter(ast, () => PRINT_WORD(')'));
      }
      F.printFilter(ast, () => PRINT_WORD(''));
    }
    F.printFilter(ast, () => PRINT_WORD(''));
  },
};

/**
 * [[10]](https://www.w3.org/TR/sparql11-query/#rConstructQuery)
 */
export const constructQuery: SparqlGeneratorRule<'constructQuery', Omit<QueryConstruct, HandledByBase>> = <const> {
  name: 'constructQuery',
  gImpl: ({ SUBRULE, PRINT_WORD, PRINT_ON_EMPTY, PRINT_ON_OWN_LINE, NEW_LINE }) => (ast, C) => {
    const { astFactory: F, indentInc } = C;
    F.printFilter(ast, () => PRINT_ON_EMPTY('CONSTRUCT '));
    if (!F.isSourceLocationNoMaterialize(ast.where.loc)) {
    // You are NOT in second case construct
      F.printFilter(ast, () => {
        C[traqulaIndentation] += indentInc;
        PRINT_WORD('{');
        NEW_LINE();
      });
      SUBRULE(triplesBlock, ast.template);
      F.printFilter(ast, () => {
        C[traqulaIndentation] -= indentInc;
        PRINT_ON_OWN_LINE('}');
      });
    }
    SUBRULE(datasetClauseStar, ast.datasets);
    if (F.isSourceLocationNoMaterialize(ast.where.loc)) {
      SUBRULE(whereClause, F.wrap(F.patternGroup([ ast.template ], ast.template.loc), ast.template.loc));
    } else {
      SUBRULE(whereClause, F.wrap(ast.where, ast.where.loc));
    }
    SUBRULE(solutionModifier, ast.solutionModifiers);
  },
};

/**
 * [[11]](https://www.w3.org/TR/sparql11-query/#rDescribeQuery)
 */
export const describeQuery: SparqlGeneratorRule<'describeQuery', Omit<QueryDescribe, HandledByBase>> = <const> {
  name: 'describeQuery',
  gImpl: ({ SUBRULE, PRINT_WORD, PRINT_ON_EMPTY }) => (ast, { astFactory: F }) => {
    F.printFilter(ast, () => PRINT_ON_EMPTY('DESCRIBE '));
    if (F.isWildcard(ast.variables[0])) {
      F.printFilter(ast, () => PRINT_WORD('*'));
    } else {
      for (const variable of (<Exclude<QueryDescribe['variables'], [Wildcard]>> ast.variables)) {
      // Separate the targets, otherwise `DESCRIBE ?s ex:a` would be generated as `DESCRIBE ?sex:a`
        F.printFilter(ast, () => PRINT_WORD(''));
        SUBRULE(varOrTerm, variable);
      }
    }
    SUBRULE(datasetClauseStar, ast.datasets);
    if (ast.where) {
      SUBRULE(whereClause, F.wrap(ast.where, ast.loc));
    }
    SUBRULE(solutionModifier, ast.solutionModifiers);
  },
};

/**
 * [[12]](https://www.w3.org/TR/sparql11-query/#rAskQuery)
 */
export const askQuery: SparqlGeneratorRule<'askQuery', Omit<QueryAsk, HandledByBase>> = <const> {
  name: 'askQuery',
  gImpl: ({ SUBRULE, PRINT_ON_EMPTY }) => (ast, { astFactory: F }) => {
    F.printFilter(ast, () => PRINT_ON_EMPTY('ASK '));
    SUBRULE(datasetClauseStar, ast.datasets);
    SUBRULE(whereClause, F.wrap(ast.where, ast.loc));
    SUBRULE(solutionModifier, ast.solutionModifiers);
  },
};

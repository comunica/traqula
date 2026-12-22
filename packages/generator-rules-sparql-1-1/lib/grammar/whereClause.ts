import type {
  Pattern,
  PatternBgp,
  PatternBind,
  PatternFilter,
  PatternGraph,
  PatternGroup,
  PatternMinus,
  PatternOptional,
  PatternService,
  PatternUnion,
  PatternValues,
  SubSelect,
  SparqlGeneratorRule,
} from '@traqula/ast-sparql-1-1';
import type { Wrap } from '@traqula/core-ast';
import { traqulaIndentation } from '@traqula/core-ast';
import { expression } from './expression.js';
import { var_, varOrTerm } from './general.js';
import { query } from './queryUnit.js';
import { graphNodePath, triplesBlock } from './tripleBlock.js';

/**
 * [[17]](https://www.w3.org/TR/sparql11-query/#rWhereClause)
 */
export const whereClause: SparqlGeneratorRule<'whereClause', Wrap<PatternGroup>> = <const> {
  name: 'whereClause',
  gImpl: ({ SUBRULE, PRINT_WORD }) => (ast, { astFactory: F }) => {
    F.printFilter(ast, () => PRINT_WORD('WHERE'));
    SUBRULE(groupGraphPattern, ast.val);
  },
};

/**
 * [[53]](https://www.w3.org/TR/sparql11-query/#rGroupGraphPattern)
 */
export const groupGraphPattern: SparqlGeneratorRule<'groupGraphPattern', PatternGroup> = <const> {
  name: 'groupGraphPattern',
  gImpl: ({ SUBRULE, PRINT_WORD, NEW_LINE, PRINT_ON_OWN_LINE }) => (ast, C) => {
    const { astFactory: F, indentInc } = C;
    F.printFilter(ast, () => {
      C[traqulaIndentation] += indentInc;
      PRINT_WORD('{');
      NEW_LINE();
    });

    for (const pattern of ast.patterns) {
      SUBRULE(generatePattern, pattern);
    }

    F.printFilter(ast, () => {
      C[traqulaIndentation] -= indentInc;
      PRINT_ON_OWN_LINE('}');
    });
  },
};

export const generatePattern: SparqlGeneratorRule<'generatePattern', Pattern> = {
  name: 'generatePattern',
  gImpl: ({ SUBRULE }) => (ast, { astFactory: F }) => {
    if (ast.type === 'query') {
      SUBRULE(query, F.querySelect({
        context: [],
        datasets: F.datasetClauses([], F.sourceLocation()),
        where: ast.where,
        variables: ast.variables,
        solutionModifiers: ast.solutionModifiers,
        values: ast.values,
        distinct: ast.distinct,
        reduced: ast.reduced,
      }, ast.loc));
    } else if (ast.subType === 'group') {
      SUBRULE(groupGraphPattern, ast);
    } else if (ast.subType === 'bgp') {
      SUBRULE(triplesBlock, ast);
    } else {
      SUBRULE(graphPatternNotTriples, ast);
    }
  },
};

/**
 * [[56]](https://www.w3.org/TR/sparql11-query/#rGraphPatternNotTriples)
 */
export const graphPatternNotTriples: SparqlGeneratorRule<
  'graphPatternNotTriples',
  Exclude<Pattern, SubSelect | PatternBgp>
> = {
  name: 'graphPatternNotTriples',
  gImpl: ({ SUBRULE }) => (ast) => {
    switch (ast.subType) {
      case 'group':
      case 'union':
        SUBRULE(groupOrUnionGraphPattern, ast);
        break;
      case 'optional':
        SUBRULE(optionalGraphPattern, ast);
        break;
      case 'minus':
        SUBRULE(minusGraphPattern, ast);
        break;
      case 'graph':
        SUBRULE(graphGraphPattern, ast);
        break;
      case 'service':
        SUBRULE(serviceGraphPattern, ast);
        break;
      case 'filter':
        SUBRULE(filter, ast);
        break;
      case 'bind':
        SUBRULE(bind, ast);
        break;
      case 'values':
        SUBRULE(inlineData, ast);
        break;
    }
  },
};

/**
 * [[57]](https://www.w3.org/TR/sparql11-query/#rOptionalGraphPattern)
 */
export const optionalGraphPattern: SparqlGeneratorRule<'optionalGraphPattern', PatternOptional> = <const> {
  name: 'optionalGraphPattern',
  gImpl: ({ SUBRULE, PRINT_WORD }) => (ast, { astFactory: F }) => {
    F.printFilter(ast, () => PRINT_WORD('OPTIONAL'));
    SUBRULE(groupGraphPattern, F.patternGroup(ast.patterns, ast.loc));
  },
};

/**
 * [[58]](https://www.w3.org/TR/sparql11-query/#rGraphGraphPattern)
 */
export const graphGraphPattern: SparqlGeneratorRule<'graphGraphPattern', PatternGraph> = <const> {
  name: 'graphGraphPattern',
  gImpl: ({ SUBRULE, PRINT_WORD }) => (ast, { astFactory: F }) => {
    F.printFilter(ast, () => PRINT_WORD('GRAPH'));
    SUBRULE(varOrTerm, ast.name);
    SUBRULE(groupGraphPattern, F.patternGroup(ast.patterns, ast.loc));
  },
};

/**
 * [[59]](https://www.w3.org/TR/sparql11-query/#rServiceGraphPattern)
 */
export const serviceGraphPattern: SparqlGeneratorRule<'serviceGraphPattern', PatternService> = <const> {
  name: 'serviceGraphPattern',
  gImpl: ({ SUBRULE, PRINT_WORD }) => (ast, { astFactory: F }) => {
    F.printFilter(ast, () => {
      PRINT_WORD('SERVICE');
      if (ast.silent) {
        PRINT_WORD('SILENT');
      }
    });
    SUBRULE(varOrTerm, ast.name);
    SUBRULE(groupGraphPattern, F.patternGroup(ast.patterns, ast.loc));
  },
};

/**
 * [[60]](https://www.w3.org/TR/sparql11-query/#rBind)
 */
export const bind: SparqlGeneratorRule<'bind', PatternBind> = <const> {
  name: 'bind',
  gImpl: ({ SUBRULE, PRINT_WORD, NEW_LINE }) => (ast, { astFactory: F }) => {
    F.printFilter(ast, () => PRINT_WORD('BIND', '('));
    SUBRULE(expression, ast.expression);
    F.printFilter(ast, () => PRINT_WORD('AS'));
    SUBRULE(var_, ast.variable);
    F.printFilter(ast, () => {
      PRINT_WORD(')');
      NEW_LINE();
    });
  },
};

/**
 * [[61]](https://www.w3.org/TR/sparql11-query/#rInlineData)
 */
export const inlineData: SparqlGeneratorRule<'inlineData', PatternValues> = <const> {
  name: 'inlineData',
  gImpl: ({ SUBRULE, PRINT_WORD, PRINT_ON_EMPTY, NEW_LINE, PRINT_ON_OWN_LINE }) => (ast, C) => {
    const { astFactory: F, indentInc } = C;
    const variables = ast.variables;
    const singleVar = variables.length === 1;
    F.printFilter(ast, () => {
      PRINT_ON_EMPTY('VALUES', singleVar ? '' : '( ');
    });
    for (const variable of variables) {
      F.printFilter(ast, () => PRINT_WORD(''));
      SUBRULE(varOrTerm, variable);
      F.printFilter(ast, () => PRINT_WORD(''));
    }
    F.printFilter(ast, () => {
      C[traqulaIndentation] += indentInc;
      PRINT_WORD(singleVar ? '' : ')', '{');
      NEW_LINE();
    });

    for (const mapping of ast.values) {
      F.printFilter(ast, () => !singleVar && PRINT_WORD('('));
      for (const variable of variables) {
        const var_ = variable.value;
        if (mapping[var_] === undefined) {
          F.printFilter(ast, () => PRINT_WORD('UNDEF'));
        } else {
          SUBRULE(graphNodePath, mapping[var_]);
          F.printFilter(ast, () => PRINT_WORD(''));
        }
      }
      F.printFilter(ast, () => {
        PRINT_WORD(singleVar ? '' : ')');
        NEW_LINE();
      });
    }
    F.printFilter(ast, () => {
      C[traqulaIndentation] -= indentInc;
      PRINT_ON_OWN_LINE('}');
    });
  },
};

/**
 * [[66]](https://www.w3.org/TR/sparql11-query/#rMinusGraphPattern)
 */
export const minusGraphPattern: SparqlGeneratorRule<'minusGraphPattern', PatternMinus> = <const> {
  name: 'minusGraphPattern',
  gImpl: ({ SUBRULE, PRINT_WORD }) => (ast, { astFactory: F }) => {
    F.printFilter(ast, () => PRINT_WORD('MINUS'));
    SUBRULE(groupGraphPattern, F.patternGroup(ast.patterns, ast.loc));
  },
};

/**
 * [[67]](https://www.w3.org/TR/sparql11-query/#rGroupOrUnionGraphPattern)
 */
export const groupOrUnionGraphPattern: SparqlGeneratorRule<'groupOrUnionGraphPattern', PatternGroup | PatternUnion> =
  <const> {
    name: 'groupOrUnionGraphPattern',
    gImpl: ({ SUBRULE, PRINT_WORD }) => (ast, { astFactory: F }) => {
      if (F.isPatternUnion(ast)) {
        const [ head, ...tail ] = ast.patterns;
        SUBRULE(groupGraphPattern, head);
        for (const pattern of tail) {
          F.printFilter(ast, () => PRINT_WORD('UNION'));
          SUBRULE(groupGraphPattern, pattern);
        }
      } else {
        SUBRULE(groupGraphPattern, ast);
      }
    },
  };

/**
 * [[68]](https://www.w3.org/TR/sparql11-query/#rFilter)
 */
export const filter: SparqlGeneratorRule<'filter', PatternFilter> = <const> {
  name: 'filter',
  gImpl: ({ SUBRULE, PRINT_WORD, NEW_LINE }) => (ast, { astFactory: F }) => {
    F.printFilter(ast, () => PRINT_WORD('FILTER ('));
    SUBRULE(expression, ast.expression);
    F.printFilter(ast, () => {
      PRINT_WORD(')');
      NEW_LINE();
    });
  },
};

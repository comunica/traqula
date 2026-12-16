import type {
  ContextDefinition,
  ContextDefinitionBase,
  ContextDefinitionPrefix,
  GraphTerm,
  Term,
  TermVariable,
  SparqlGeneratorRule,
} from '@traqula/ast-sparql-1-1';
import { blankNode, iri, rdfLiteral } from './literals.js';

/**
 * [[4]](https://www.w3.org/TR/sparql11-query/#rPrologue)
 */
export const prologue: SparqlGeneratorRule<'prologue', ContextDefinition[]> = <const> {
  name: 'prologue',
  gImpl: ({ SUBRULE }) => (ast, { astFactory: F }) => {
    for (const context of ast) {
      if (F.isContextDefinitionBase(context)) {
        SUBRULE(baseDecl, context);
      } else {
        SUBRULE(prefixDecl, context);
      }
    }
  },
};

/**
 * Registers base IRI in the context and returns it.
 * [[5]](https://www.w3.org/TR/sparql11-query/#rBaseDecl)
 */
export const baseDecl: SparqlGeneratorRule<'baseDecl', ContextDefinitionBase> = <const> {
  name: 'baseDecl',
  gImpl: ({ SUBRULE, PRINT_ON_EMPTY, NEW_LINE }) => (ast, { astFactory: F }) => {
    F.printFilter(ast, () => PRINT_ON_EMPTY('BASE '));
    SUBRULE(iri, ast.value);
    F.printFilter(ast, () => NEW_LINE());
  },
};

/**
 * Registers prefix in the context and returns registered key-value-pair.
 * [[6]](https://www.w3.org/TR/sparql11-query/#rPrefixDecl)
 */
export const prefixDecl: SparqlGeneratorRule<'prefixDecl', ContextDefinitionPrefix> = <const> {
  name: 'prefixDecl',
  gImpl: ({ SUBRULE, PRINT_ON_EMPTY, NEW_LINE }) => (ast, { astFactory: F }) => {
    F.printFilter(ast, () => {
      PRINT_ON_EMPTY('PREFIX ', `${ast.key}: `);
    });
    SUBRULE(iri, ast.value);
    F.printFilter(ast, () => NEW_LINE());
  },
};

/**
 * [[106]](https://www.w3.org/TR/sparql11-query/#rVarOrTerm)
 */
export const varOrTerm: SparqlGeneratorRule<'varOrTerm', Term> = <const> {
  name: 'varOrTerm',
  gImpl: ({ SUBRULE }) => (ast, { astFactory: F }) => {
    if (F.isTermVariable(ast)) {
      return SUBRULE(var_, ast);
    }
    return SUBRULE(graphTerm, ast);
  },
};

/**
 * [[108]](https://www.w3.org/TR/sparql11-query/#rVar)
 */
export const var_: SparqlGeneratorRule<'var', TermVariable> = <const> {
  name: 'var',
  gImpl: ({ PRINT }) => (ast, { astFactory: F }) => {
    F.printFilter(ast, () => PRINT(`?${ast.value}`));
  },
};

/**
 * [[109]](https://www.w3.org/TR/sparql11-query/#rGraphTerm)
 */
export const graphTerm: SparqlGeneratorRule<'graphTerm', GraphTerm> = <const> {
  name: 'graphTerm',
  gImpl: ({ SUBRULE }) => (ast, { astFactory: F }) => {
    if (F.isTermNamed(ast)) {
      SUBRULE(iri, ast);
    } else if (F.isTermLiteral(ast)) {
      SUBRULE(rdfLiteral, ast);
    } else {
      SUBRULE(blankNode, ast);
    }
  },
};

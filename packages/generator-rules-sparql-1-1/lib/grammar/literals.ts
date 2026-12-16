import type {
  TermBlank,
  TermIri,
  TermIriFull,
  TermIriPrefixed,
  TermLiteral,
  SparqlGeneratorRule,
} from '@traqula/ast-sparql-1-1';

const escapeMap: Record<string, string> = {
  '\t': '\\t',
  '\n': '\\n',
  '\r': '\\r',
  '\b': '\\b',
  '\f': '\\f',
  '"': '\\"',
  '\\': '\\\\',
};

/**
 * Escape a string so it can be generated as a SPARQL string literal surrounded by double quotes.
 * @param str the string to escape.
 * @return the quoted and escaped string literal.
 */
export function stringEscapedLexical(str: string): string {
  const lexical = str.replaceAll(/["\\\t\n\r\b\f]/gu, char => escapeMap[char]);
  return `"${lexical}"`;
}

/**
 * [[120]](https://www.w3.org/TR/sparql11-query/#rRDFLiteral)
 */
export const rdfLiteral: SparqlGeneratorRule<'rdfLiteral', TermLiteral> = <const> {
  name: 'rdfLiteral',
  gImpl: ({ SUBRULE, PRINT, PRINT_WORD }) => (ast, { astFactory }) => {
    if (!ast.langOrIri || typeof ast.langOrIri === 'string') {
    // String or langdir string - no sub loc.
      astFactory.printFilter(ast, () => {
        PRINT_WORD('');
        PRINT(stringEscapedLexical(ast.value));
      });
      if (typeof ast.langOrIri === 'string') {
        astFactory.printFilter(ast, () => PRINT('@', ast.langOrIri));
      }
    } else if (astFactory.isSourceLocationNoMaterialize(ast.langOrIri.loc)) {
    // You have a typed literal. -- If type is not materialized, print raw
      astFactory.printFilter(ast, () => {
        PRINT_WORD(ast.value);
      });
    } else {
      astFactory.printFilter(ast, () => {
        PRINT_WORD('');
        PRINT(stringEscapedLexical(ast.value), '^^');
      });
      SUBRULE(iri, ast.langOrIri);
    }
  },
};

/**
 * Parses a named node, either as an IRI or as a prefixed name.
 * [[136]](https://www.w3.org/TR/sparql11-query/#riri)
 */
export const iri: SparqlGeneratorRule<'iri', TermIri> = <const> {
  name: 'iri',
  gImpl: ({ SUBRULE }) => (ast, { astFactory: F }) =>
    F.isTermNamedPrefixed(ast) ? SUBRULE(prefixedName, ast) : SUBRULE(iriFull, ast),
};

export const iriFull: SparqlGeneratorRule<'iriFull', TermIriFull> = <const> {
  name: 'iriFull',
  gImpl: ({ PRINT }) => (ast, { astFactory: F }) => {
    F.printFilter(ast, () => PRINT('<', ast.value, '>'));
  },
};

/**
 * Parses a named node with a prefix. Looks up the prefix in the context and returns the full IRI.
 * [[137]](https://www.w3.org/TR/sparql11-query/#rPrefixedName)
 */
export const prefixedName: SparqlGeneratorRule<'prefixedName', TermIriPrefixed> = <const> {
  name: 'prefixedName',
  gImpl: ({ PRINT }) => (ast, { astFactory: F }) => {
    F.printFilter(ast, () => PRINT(ast.prefix, ':', ast.value));
  },
};

/**
 * Parses blank note and throws an error if 'canCreateBlankNodes' is not in the current parserMode.
 * [[138]](https://www.w3.org/TR/sparql11-query/#rBlankNode)
 */
export const blankNode: SparqlGeneratorRule<'blankNode', TermBlank> = <const> {
  name: 'blankNode',
  gImpl: ({ PRINT }) => (ast, { astFactory }) => {
    astFactory.printFilter(ast, () => PRINT('_:', ast.label.replace(/^e_/u, '')));
  },
};

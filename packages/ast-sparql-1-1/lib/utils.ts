import type {
  DefaultNodePreVisitor,
  KnownNodeKeys,
  TransformContext,
  Typed,
  VisitChildrenHelpers,
} from '@traqula/core-ast';
import { TransformerSubTyped, visitElementKeys, visitOnlyKnownKeys } from '@traqula/core-ast';
import { AstFactory } from './astFactory.js';
import type { Sparql11Nodes, TermIri, ValuePatternRow } from './Sparql11types.js';

/**
 * Transform input in accordance to [19.2](https://www.w3.org/TR/sparql11-query/#codepointEscape)
 * and validate unicode codepoints.
 */
export function sparqlCodepointEscape(input: string): string {
  const sanitizedInput = input.replaceAll(
    /\\u([0-9a-fA-F]{4})|\\U([0-9a-fA-F]{8})/gu,
    (_, unicode4: string, unicode8: string) => {
      if (unicode4) {
        const charCode = Number.parseInt(unicode4, 16);
        return String.fromCodePoint(charCode);
      }
      const charCode = Number.parseInt(unicode8, 16);
      if (charCode < 0xFFFF) {
        return String.fromCodePoint(charCode);
      }
      const substractedCharCode = charCode - 0x10000;
      return String.fromCodePoint(0xD800 + (substractedCharCode >> 10), 0xDC00 + (substractedCharCode & 0x3FF));
    },
  );
  // Test for invalid unicode surrogate pairs
  if (/[\uD800-\uDBFF](?:[^\uDC00-\uDFFF]|$)/u.test(sanitizedInput)) {
    throw new Error(`Invalid unicode codepoint of surrogate pair without corresponding codepoint`);
  }
  return sanitizedInput;
}

/**
 * Common IRI constants used across SPARQL parsing and generation.
 * Includes XSD datatypes (BOOLEAN, INTEGER, DECIMAL, DOUBLE, STRING)
 * and RDF vocabulary (FIRST, REST, NIL, TYPE).
 */
export enum CommonIRIs {
  // XSD
  BOOLEAN = 'http://www.w3.org/2001/XMLSchema#boolean',
  INTEGER = 'http://www.w3.org/2001/XMLSchema#integer',
  DECIMAL = 'http://www.w3.org/2001/XMLSchema#decimal',
  DOUBLE = 'http://www.w3.org/2001/XMLSchema#double',
  STRING = 'http://www.w3.org/2001/XMLSchema#string',
  // RDF
  FIRST = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#first',
  REST = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#rest',
  NIL = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#nil',
  TYPE = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type',
}

/**
 * A {@link TransformerSubTyped} specialized for the SPARQL 1.1 AST node types.
 * Provides a type-safe visitor/transformer that dispatches based on node `type` and `subType` fields.
 * Source locations hold no nodes, so it ignores the `loc` of nodes, unless the default context gives ignoreKeys.
 *
 * @example
 * ```typescript
 * const transformer = new AstTransformer();
 * transformer.transformNodeSpecific<'safe', typeof ast>(ast, {
 *   query: { select: (node) => { ... } },
 * });
 * ```
 */
export class AstTransformer extends TransformerSubTyped<Sparql11Nodes> {
  public constructor(
    defaultContext: TransformContext = {},
    defaultNodePreVisitor: DefaultNodePreVisitor<Sparql11Nodes> = {},
  ) {
    super(...astTransformerDefaults(astKnownKeys, defaultContext, defaultNodePreVisitor));
  }
}

/**
 * Completes the defaults of an AST transformer: unless the default context gives ignoreKeys, it ignores the `loc` of
 * the nodes, since source locations hold no nodes. Only objects whose `type` is a string are nodes, so the rows of
 * VALUES keep their `loc` key, also when a variable is named `type`, and a variable named `loc` is still visited.
 * @param knownKeys the known keys of the AST, whose node types skip their `loc`.
 * @param defaultContext the default context of the transformer.
 * @param defaultNodePreVisitor the per type defaults of the transformer, which replace those skipping `loc`.
 * @return the completed default context and per type defaults.
 */
export function astTransformerDefaults<Nodes extends Typed>(
  knownKeys: KnownNodeKeys<Nodes>,
  defaultContext: TransformContext,
  defaultNodePreVisitor: DefaultNodePreVisitor<Nodes>,
): [TransformContext, DefaultNodePreVisitor<Nodes>] {
  if (defaultContext.ignoreKeys) {
    return [ defaultContext, defaultNodePreVisitor ];
  }
  const skipLoc = { ignoreKeys: new Set([ 'loc' ]) };
  return [
    defaultContext,
    { ...Object.fromEntries(Object.keys(knownKeys).map(type => [ type, skipLoc ])), ...defaultNodePreVisitor },
  ];
}

/**
 * Absolute IRIs start with a scheme - [RFC 3986, section 3.1](https://www.rfc-editor.org/rfc/rfc3986#section-3.1)
 */
const absoluteIriRegex = /^[a-z][\d+.a-z-]*:/iu;

/**
 * [RFC 3986, appendix B](https://www.rfc-editor.org/rfc/rfc3986#appendix-B). Matches every string.
 */
const iriComponentsRegex = /^(?:([^:/?#]+):)?(?:\/\/([^/?#]*))?([^?#]*)(?:\?([^#]*))?(?:#(.*))?$/su;

/**
 * {@link iriComponentsRegex} without the scheme, so an invalid relative IRI like '1a:b' is kept whole as a path.
 */
const relativeIriComponentsRegex = /^(?:\/\/([^/?#]*))?([^?#]*)(?:\?([^#]*))?(?:#(.*))?$/su;

/**
 * [RFC 3986, section 5.2.4](https://www.rfc-editor.org/rfc/rfc3986#section-5.2.4)
 *
 * Reads the path from an index and keeps the output as a list of segments, which all start with '/' but a first one,
 * so removing the last segment and its preceding '/' takes constant time,
 * where removing it from an output string took time linear in the output.
 */
function removeDotSegments(path: string): string {
  // Only a segment that starts with a dot can be removed, so a path without one is returned as is
  if (!path.startsWith('.') && !path.includes('/.')) {
    return path;
  }
  const output: string[] = [];
  let index = 0;
  const isRest = (rest: string): boolean => path.length - index === rest.length && path.startsWith(rest, index);
  while (index < path.length) {
    if (path.startsWith('../', index)) {
      index += 3;
    } else if (path.startsWith('./', index) || path.startsWith('/./', index)) {
      index += 2;
    } else if (isRest('/.')) {
      // The input becomes '/', which is moved to the output
      output.push('/');
      index = path.length;
    } else if (path.startsWith('/../', index)) {
      index += 3;
      output.pop();
    } else if (isRest('/..')) {
      output.pop();
      output.push('/');
      index = path.length;
    } else if (isRest('.') || isRest('..')) {
      index = path.length;
    } else {
      // Move the first path segment (including its leading '/', if any) to the output
      const segmentEnd = path.indexOf('/', index + 1);
      const end = segmentEnd === -1 ? path.length : segmentEnd;
      output.push(path.slice(index, end));
      index = end;
    }
  }
  return output.join('');
}

/**
 * Resolves relative IRIs against the base IRI as described in the [Syntax for IRIs](https://www.w3.org/TR/sparql12-query/#QSynIRI),
 * using [RFC 3986, section 5.2](https://www.rfc-editor.org/rfc/rfc3986#section-5.2) without normalization.
 * Absolute IRIs are returned unmodified.
 */
export function resolveIRI(iri: string, base: string | undefined): string {
  if (absoluteIriRegex.test(iri)) {
    return iri;
  }
  if (!base) {
    throw new Error(`Cannot resolve relative IRI ${iri} because no base IRI was set.`);
  }
  const [ , relativeAuthority, relativePath, relativeQuery, relativeFragment ] =
    relativeIriComponentsRegex.exec(iri)!;
  const [ , baseScheme, baseAuthority, basePath, baseQuery ] = iriComponentsRegex.exec(base)!;

  // Transform references - https://www.rfc-editor.org/rfc/rfc3986#section-5.2.2
  let resolvedAuthority: string | undefined;
  let resolvedPath: string;
  let resolvedQuery: string | undefined;
  if (relativeAuthority === undefined) {
    if (relativePath === '') {
      resolvedPath = basePath;
      resolvedQuery = relativeQuery ?? baseQuery;
    } else {
      if (relativePath.startsWith('/')) {
        resolvedPath = removeDotSegments(relativePath);
      } else if (baseAuthority !== undefined && basePath === '') {
        // Merge paths - https://www.rfc-editor.org/rfc/rfc3986#section-5.2.3
        resolvedPath = removeDotSegments(`/${relativePath}`);
      } else {
        resolvedPath = removeDotSegments(basePath.slice(0, basePath.lastIndexOf('/') + 1) + relativePath);
      }
      resolvedQuery = relativeQuery;
    }
    resolvedAuthority = baseAuthority;
  } else {
    resolvedAuthority = relativeAuthority;
    resolvedPath = removeDotSegments(relativePath);
    resolvedQuery = relativeQuery;
  }

  // Component recomposition - https://www.rfc-editor.org/rfc/rfc3986#section-5.3
  // Like the RFC, a path starting with '//' is not guarded against: '..//g' against 'urn:x/y' gives 'urn://g'.
  let result = baseScheme === undefined ? '' : `${baseScheme}:`;
  if (resolvedAuthority !== undefined) {
    result += `//${resolvedAuthority}`;
  }
  result += resolvedPath;
  if (resolvedQuery !== undefined) {
    result += `?${resolvedQuery}`;
  }
  if (relativeFragment !== undefined) {
    result += `#${relativeFragment}`;
  }
  return result;
}

const F = new AstFactory();
// PN_LOCAL_ESC [173], as in the lexer patterns of @traqula/rules-sparql-1-1
const pnLocalEscGlobal = /\\[!#$%&'()*+,./;=?@_~-]/gu;

/**
 * Returns the IRI an IRI term denotes:
 * a prefixed name is expanded using the given prefixes, and a relative IRI is resolved against the base IRI.
 * Throws when the prefix is unknown, or when the IRI is relative and no base IRI is given.
 * @param term - The IRI term, either a full IRI or a prefixed name.
 * @param prefixes - The prefixes in scope, mapping each prefix to its IRI.
 * @param baseIRI - The base IRI in scope.
 */
export function resolveTermIri(term: TermIri, prefixes: Record<string, string>, baseIRI: string | undefined): string {
  let fullIri = term.value;
  if (F.isTermNamedPrefixed(term)) {
    const expanded = prefixes[term.prefix];
    if (!expanded) {
      throw new Error(`Unknown prefix: ${term.prefix}`);
    }
    // Remove the backslash of PN_LOCAL_ESC escapes, percent-encodings (PLX) are kept as is.
    // "The RDF string of the IRI is formed by unescaping the reserved characters in the second argument, PN_LOCAL,
    // and concatenating this onto the namespace." - https://www.w3.org/TR/rdf12-turtle/#sec-parsing-terms
    // Percent-encodings: "These sequences are not decoded during processing."
    // - https://www.w3.org/TR/sparql12-query/#sec-escapes
    fullIri = expanded + term.value.replaceAll(pnLocalEscGlobal, escaped => escaped.slice(1));
  }
  return resolveIRI(fullIri, baseIRI);
}

/**
 * Per node type, its keys holding objects, and whether to visit them, see {@link visitOnlyKnownKeys}.
 * The objects without a type that hold nodes are stepped into, so their unknown keys are skipped too.
 * Arrays are looped backwards, so their elements are traversed in order, like a traversal of the keys does.
 */
export const astKnownKeys = {
  path: { items: true, loc: false },
  pattern: {
    // The rows of VALUES map variable names to terms; looped backwards, so they are traversed in order
    values: (rows: ValuePatternRow[], { visitKey, stepIntoKey }: VisitChildrenHelpers) => {
      for (let index = rows.length - 1; index >= 0; index--) {
        const row = stepIntoKey(rows, index);
        for (const variable in row) {
          visitKey(row, variable);
        }
      }
    },
    name: true,
    variable: true,
    expression: true,
    variables: true,
    patterns: true,
    triples: true,
    loc: false,
  },
  update: { updates: visitElementKeys('operation', 'context'), loc: false },
  query: {
    values: true,
    template: true,
    context: true,
    solutionModifiers: (solutionModifiers, { visitKey }) => {
      visitKey(solutionModifiers, 'group');
      visitKey(solutionModifiers, 'having');
      visitKey(solutionModifiers, 'order');
      visitKey(solutionModifiers, 'limitOffset');
    },
    datasets: true,
    where: true,
    variables: true,
    loc: false,
  },
  graph: { graph: true, triples: true, loc: false },
  graphRef: { graph: true, loc: false },
  updateOperation: {
    data: true,
    source: true,
    destination: true,
    from: true,
    graph: true,
    where: true,
    delete: true,
    insert: true,
    loc: false,
  },
  datasetClauses: { clauses: visitElementKeys('value'), loc: false },
  tripleCollection: { triples: true, identifier: true, loc: false },
  triple: { object: true, subject: true, predicate: true, loc: false },
  solutionModifier: {
    having: true,
    orderDefs: visitElementKeys('expression'),
    // A grouping is an expression, or a bind without a type
    groupings: visitElementKeys('variable', 'value'),
    loc: false,
  },
  expression: { function: true, args: true, expression: true, loc: false },
  contextDef: { value: true, loc: false },
  wildcard: { loc: false },
  term: { langOrIri: true, loc: false },
} satisfies KnownNodeKeys<Sparql11Nodes>;

/**
 * Contexts per node type that only visit the {@link astKnownKeys}.
 */
export const astKnownKeysAllowlist = visitOnlyKnownKeys<Sparql11Nodes>(astKnownKeys);

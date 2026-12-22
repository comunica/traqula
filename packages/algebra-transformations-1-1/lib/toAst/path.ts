import type * as Algebra from '@traqula/algebra-types-sparql/sparql-1-1';
import type {
  AstFactory,
  Path,
  PathModified,
  PathNegated,
  PathNegatedElt,
  PropertyPathChain,
  TermIri,
} from '@traqula/ast-sparql-1-1';
import { types } from '../toAlgebra/core.js';
import type { AstIndir } from './core.js';
import type { RdfTermToAst } from './general.js';
import { translateAlgTerm } from './general.js';

/**
 * Throws when an alternative or sequence path has no inputs, since SPARQL has no syntax for it.
 * @param path - the path to check.
 */
function assertAlgPathHasInputs(path: Algebra.Alt | Algebra.Seq): void {
  if (path.input.length === 0) {
    throw new Error(`Cannot translate an empty ${path.type} path to SPARQL`);
  }
}

/**
 * Checks whether an alternative path is how SPARQL translates a negated property set of both directions,
 * `!(a|^b)` becomes `alt(NPS(a), inv(NPS(b)))`.
 * @param path - the alternative path to check.
 * @return whether the path is a forward and an inverse negated property set.
 */
function isAlgAltOfForwardAndInverseNps(path: Algebra.Alt): boolean {
  const [ forward, inverse ] = path.input;
  return path.input.length === 2 && forward.type === types.NPS &&
    inverse.type === types.INV && inverse.path.type === types.NPS;
}

/**
 * Builds the negated property set `!elt` for a single element, and `!(elt1|elt2|...)` for more.
 * Throws when there are no elements, since SPARQL has no syntax for it.
 * @param F - the AST factory.
 * @param elements - the IRIs and inverse IRIs to negate.
 * @return the negated property set.
 */
function negatedPropertySet(F: AstFactory, elements: (TermIri | PathNegatedElt)[]): PathNegated {
  if (elements.length === 0) {
    throw new Error(`Cannot translate an empty ${types.NPS} path to SPARQL`);
  }
  return F.path('!', [ elements.length === 1 ? elements[0] : F.path('|', elements, F.gen()) ], F.gen());
}

export const translateAlgPathComponent: AstIndir<'translatePathComponent', Path, [Algebra.PropertyPathSymbol]> = {
  name: 'translatePathComponent',
  fun: ({ SUBRULE }) => (_, path) => {
    switch (path.type) {
      case types.ALT: return SUBRULE(translateAlgAlt, path);
      case types.INV: return SUBRULE(translateAlgInv, path);
      case types.LINK: return SUBRULE(translateAlgLink, path);
      case types.NPS: return SUBRULE(translateAlgNps, path);
      case types.ONE_OR_MORE_PATH: return SUBRULE(translateAlgOneOrMorePath, path);
      case types.SEQ: return SUBRULE(translateAlgSeq, path);
      case types.ZERO_OR_MORE_PATH: return SUBRULE(translateAlgZeroOrMorePath, path);
      case types.ZERO_OR_ONE_PATH: return SUBRULE(translateAlgZeroOrOnePath, path);
      default:
        throw new Error(`Unknown Path type ${(<{ type: string }>path).type}`);
    }
  },
};

export const translateAlgAlt: AstIndir<'translateAlt', Path, [Algebra.Alt]> = {
  name: 'translateAlt',
  fun: ({ SUBRULE }) => ({ astFactory: F }, path) => {
    assertAlgPathHasInputs(path);
    const mapped = path.input.map(x => SUBRULE(translateAlgPathComponent, x));
    if (isAlgAltOfForwardAndInverseNps(path)) {
      return negatedPropertySet(F, mapped.flatMap(negated => F.pathNegatedElements(<PathNegated> negated)));
    }
    return F.path('|', mapped, F.gen());
  },
};

export const translateAlgInv: AstIndir<'translateInv', Path, [Algebra.Inv]> = {
  name: 'translateInv',
  fun: ({ SUBRULE }) => ({ astFactory: F }, path) => {
    if (path.path.type === types.NPS) {
      const inverseIris = path.path.iris.map(iri =>
        F.path('^', [ <RdfTermToAst<typeof iri>> SUBRULE(translateAlgTerm, iri) ], F.gen()));
      return negatedPropertySet(F, inverseIris);
    }

    return F.path('^', [ SUBRULE(translateAlgPathComponent, path.path) ], F.gen());
  },
};

export const translateAlgLink: AstIndir<'translateLink', TermIri, [Algebra.Link]> = {
  name: 'translateLink',
  fun: ({ SUBRULE }) => (_, path) =>
    <RdfTermToAst<typeof path.iri>>SUBRULE(translateAlgTerm, path.iri),
};

export const translateAlgNps: AstIndir<'translateNps', Path, [Algebra.Nps]> = {
  name: 'translateNps',
  fun: ({ SUBRULE }) => ({ astFactory: F }, path) =>
    negatedPropertySet(F, path.iris.map(iri => <RdfTermToAst<typeof iri>> SUBRULE(translateAlgTerm, iri))),
};

export const translateAlgOneOrMorePath: AstIndir<'translateOneOrMorePath', PathModified, [Algebra.OneOrMorePath]> = {
  name: 'translateOneOrMorePath',
  fun: ({ SUBRULE }) => ({ astFactory: F }, path) =>
    F.path('+', [ SUBRULE(translateAlgPathComponent, path.path) ], F.gen()),
};

export const translateAlgSeq: AstIndir<'translateSeq', PropertyPathChain, [Algebra.Seq]> = {
  name: 'translateSeq',
  fun: ({ SUBRULE }) => ({ astFactory: F }, path) => {
    assertAlgPathHasInputs(path);
    return F.path(
      '/',
      path.input.map(x => SUBRULE(translateAlgPathComponent, x)),
      F.gen(),
    );
  },
};

export const translateAlgZeroOrMorePath: AstIndir<'translateZeroOrMorePath', PathModified, [Algebra.ZeroOrMorePath]> = {
  name: 'translateZeroOrMorePath',
  fun: ({ SUBRULE }) => ({ astFactory: F }, path) =>
    F.path('*', [ SUBRULE(translateAlgPathComponent, path.path) ], F.gen()),
};

export const translateAlgZeroOrOnePath: AstIndir<'translateZeroOrOnePath', PathModified, [Algebra.ZeroOrOnePath]> = {
  name: 'translateZeroOrOnePath',
  fun: ({ SUBRULE }) => ({ astFactory: F }, path) =>
    F.path('?', [ SUBRULE(translateAlgPathComponent, path.path) ], F.gen()),
};

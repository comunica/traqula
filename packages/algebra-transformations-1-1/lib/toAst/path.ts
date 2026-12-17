import type * as RDF from '@rdfjs/types';
import type {
  AstFactory,
  Path,
  PathModified,
  PathNegated,
  PathNegatedElt,
  PropertyPathChain,
  TermIri,
} from '@traqula/rules-sparql-1-1';
import type * as Algebra from '../algebra.js';
import { types } from '../toAlgebra/core.js';
import type { AstIndir } from './core.js';
import type { RdfTermToAst } from './general.js';
import { translateAlgTerm } from './general.js';

/**
 * Throws when an alternative, sequence, or negated property set path has no inputs,
 * since SPARQL has no syntax for it.
 * @param path - the path to check.
 */
function assertAlgPathHasInputs(path: Algebra.Alt | Algebra.Seq | Algebra.Nps): void {
  const inputs = path.type === types.NPS ? path.iris : path.input;
  if (inputs.length === 0) {
    throw new Error(`Cannot translate an empty ${path.type} path to SPARQL`);
  }
}

/**
 * Checks whether an alternative path is how SPARQL translates a negated property set of both directions,
 * `!(a|^b)` becomes `alt(NPS(a), inv(NPS(b)))`.
 * @param path - the alternative path to check.
 * @return whether the path is a forward and an inverse negated property set.
 */
function isAlgAltOfNegatedPropertySets(path: Algebra.Alt): boolean {
  const [ forward, inverse ] = path.input;
  return path.input.length === 2 && forward.type === types.NPS &&
    inverse.type === types.INV && inverse.path.type === types.NPS;
}

/**
 * Builds the negated property set `!elt` for a single element, and `!(elt1|elt2|...)` for more.
 * @param F - the AST factory.
 * @param elements - the IRIs and inverse IRIs to negate.
 * @return the negated property set.
 */
function negatedPropertySet(F: AstFactory, elements: (TermIri | PathNegatedElt)[]): PathNegated {
  return F.path('!', [ elements.length === 1 ? elements[0] : F.path('|', elements, F.gen()) ], F.gen());
}

/**
 * Lists the IRIs and inverse IRIs a negated property set negates.
 * @param negated - the negated property set.
 * @return the negated elements.
 */
function negatedElements(negated: PathNegated): (TermIri | PathNegatedElt)[] {
  const [ item ] = negated.items;
  return item.subType === '|' ? item.items : [ item ];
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
    if (isAlgAltOfNegatedPropertySets(path)) {
      return negatedPropertySet(F, mapped.flatMap(negated => negatedElements(<PathNegated> negated)));
    }
    return F.path('|', mapped, F.gen());
  },
};

export const translateAlgInv: AstIndir<'translateInv', Path, [Algebra.Inv]> = {
  name: 'translateInv',
  fun: ({ SUBRULE }) => ({ astFactory: F }, path) => {
    if (path.path.type === types.NPS) {
      assertAlgPathHasInputs(path.path);
      return negatedPropertySet(F, path.path.iris.map((iri: RDF.NamedNode) => F.path(
        '^',
        [ <RdfTermToAst<typeof iri>>SUBRULE(translateAlgTerm, iri) ],
        F.gen(),
      )));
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
  fun: ({ SUBRULE }) => ({ astFactory: F }, path) => {
    assertAlgPathHasInputs(path);
    return negatedPropertySet(F, path.iris.map(iri => <RdfTermToAst<typeof iri>> SUBRULE(translateAlgTerm, iri)));
  },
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

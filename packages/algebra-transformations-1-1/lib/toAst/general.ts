import type * as RDF from '@rdfjs/types';
import * as Algebra from '@traqula/algebra-types-sparql/sparql-1-1';
import type {
  DatasetClauses,
  Pattern,
  PatternGroup,
  QuerySelect,
  Term,
  TermBlank,
  TermIri,
  TermLiteral,
  TermVariable,
  TripleNesting,
} from '@traqula/ast-sparql-1-1';
import { appendAll } from '@traqula/core-ast';
import type { AstIndir } from './core.js';
import { translateAlgPureExpression } from './expression.js';
import { translateAlgInOwnSubquery, translateAlgModifiedQuery, translateAlgPatternNew } from './pattern.js';

export type RdfTermToAst<T extends RDF.Term> = T extends RDF.Variable ? TermVariable :
  T extends RDF.BlankNode ? TermBlank :
    T extends RDF.Literal ? TermLiteral :
      T extends RDF.NamedNode ? TermIri : never;

export const translateAlgTerm: AstIndir<'translateTerm', Term, [RDF.Term]> = {
  name: 'translateTerm',
  fun: ({ SUBRULE }) => ({ astFactory: F }, term) => {
    if (term.termType === 'NamedNode') {
      return F.termNamed(F.gen(), term.value);
    }
    if (term.termType === 'BlankNode') {
      return F.termBlank(term.value, F.gen());
    }
    if (term.termType === 'Variable') {
      return F.termVariable(term.value, F.gen());
    }
    if (term.termType === 'Literal') {
      return F.termLiteral(
        F.gen(),
        term.value,
        term.language ? term.language : <RdfTermToAst<typeof term.datatype>>SUBRULE(translateAlgTerm, term.datatype),
      );
    }
    throw new Error(`invalid term type: ${term.termType}`);
  },
};

/**
 * Extend is for example a bind, or an aggregator.
 * The result is thus registered to be tackled at the project level,
 *  or if we are not in project scope, we give it as a patternBind
 *  - of course, the pattern bind is scoped with the other operations at this level
 */
export const translateAlgExtend: AstIndir<'translateExtend', Pattern | Pattern[], [Algebra.Extend]> = {
  name: 'translateExtend',
  fun: ({ SUBRULE }) => ({ astFactory: F, project, extend }, op) => {
    if (project) {
      extend.push(op);
      return SUBRULE(translateAlgPatternNew, op.input);
    }
    // Many extends can be put in a single group
    const extendsOperations: Algebra.Extend[] = [];
    function collectExtends(op: Algebra.Operation): Algebra.Operation {
      if (op.type === Algebra.Types.EXTEND) {
        extendsOperations.push(op);
        return collectExtends(op.input);
      }
      return op;
    }
    const input = collectExtends(op);
    return F.patternGroup([
      SUBRULE(translateAlgPatternNew, input),
      ...extendsOperations.reverse().map(extend => F.patternBind(
        SUBRULE(translateAlgPureExpression, extend.expression),
        <RdfTermToAst<typeof extend.variable>> SUBRULE(translateAlgTerm, extend.variable),
        F.gen(),
      )),
    ].flat(), F.gen());
  },
};

export const translateAlgDatasetClauses:
AstIndir<'translateDatasetClauses', DatasetClauses, [RDF.NamedNode[], RDF.NamedNode[]]> = {
  name: 'translateDatasetClauses',
  fun: ({ SUBRULE }) => ({ astFactory: F }, _default, named) =>
    F.datasetClauses([
      ..._default.map(x => (<const>{
        clauseType: 'default',
        value: <RdfTermToAst<typeof x>> SUBRULE(translateAlgTerm, x),
      })),
      ...named.map(x => (<const>{
        clauseType: 'named',
        value: <RdfTermToAst<typeof x>>SUBRULE(translateAlgTerm, x),
      })),
    ], F.gen()),
};

/**
 * An order by on top of a query form is registered to become the ORDER BY clause of that query.
 * Any other order by is translated in a SELECT subquery of its own.
 */
export const translateAlgOrderBy: AstIndir<'translateOrderBy', Pattern | Pattern[], [Algebra.OrderBy]> = {
  name: 'translateOrderBy',
  fun: ({ SUBRULE }) => ({ project, order }, op) => {
    if (!project) {
      return SUBRULE(translateAlgInOwnSubquery, op);
    }
    appendAll(order, op.expressions);
    return SUBRULE(translateAlgPatternNew, op.input);
  },
};

export const translateAlgPattern: AstIndir<'translatePattern', TripleNesting, [Algebra.Pattern]> = {
  name: 'translatePattern',
  fun: ({ SUBRULE }) => ({ astFactory: F }, op) =>
    F.triple(
      SUBRULE(translateAlgTerm, op.subject),
      <TripleNesting['predicate']> SUBRULE(translateAlgTerm, op.predicate),
      SUBRULE(translateAlgTerm, op.object),
    ),
};

/**
 * Makes the query its input translates into REDUCED.
 */
export const translateAlgReduced: AstIndir<'translateReduced', PatternGroup, [Algebra.Reduced]> = {
  name: 'translateReduced',
  fun: ({ SUBRULE }) => (_, op) => {
    const result = SUBRULE(translateAlgModifiedQuery, op.input, Algebra.Types.REDUCED);
    const select = <QuerySelect>result.patterns[0];
    select.reduced = true;
    return result;
  },
};

/**
 * Makes the query its input translates into DISTINCT.
 */
export const translateAlgDistinct: AstIndir<'translateDistinct', PatternGroup, [Algebra.Distinct]> = {
  name: 'translateDistinct',
  fun: ({ SUBRULE }) => (_, op) => {
    const result = SUBRULE(translateAlgModifiedQuery, op.input, Algebra.Types.DISTINCT);
    const select = <QuerySelect>result.patterns[0];
    select.distinct = true;
    return result;
  },
};

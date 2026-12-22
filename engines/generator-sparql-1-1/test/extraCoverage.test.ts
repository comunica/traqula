import type { GeneratorRule } from '@traqula/core';
import { GeneratorBuilder, traqulaIndentation } from '@traqula/core';
import { Parser } from '@traqula/parser-sparql-1-1';
import type { SparqlGeneratorContext, TermVariable } from '@traqula/rules-sparql-1-1';
import { AstFactory, completeGeneratorContext, gram } from '@traqula/rules-sparql-1-1';
import { beforeEach, describe, it } from 'vitest';
import { Generator, sparql11GeneratorBuilder } from '../lib/index.js';

// Prefer static fixtures in @traqula/test-utils over tests here.
// Add a test here only when a static fixture cannot express it, such as an expected error.
describe('extra generator coverage', () => {
  const generator = new Generator();
  const F = new AstFactory();
  const parser = new Parser({
    lexerConfig: { positionTracking: 'full' },
    defaultContext: { astFactory: F },
  });

  beforeEach(() => {
    F.resetBlankNodeCounter();
  });

  describe('argList gImpl with DISTINCT', () => {
    it('throws when DISTINCT is used in function call outside aggregate context', ({ expect }) => {
      expect(() =>
        parser.parse(
          'SELECT * WHERE { FILTER(<http://ex.org/func>(DISTINCT ?x)) }',
        )).toThrow(/DISTINCT implies/u);
    });
  });

  describe('groupOrUnionGraphPattern gImpl with non-union pattern', () => {
    it('generates a single group via graphPatternNotTriples rule', ({ expect }) => {
      const rawGenerator = sparql11GeneratorBuilder.build();
      const context = completeGeneratorContext({ astFactory: F });

      const patternGroup = F.patternGroup([
        F.patternBgp([
          F.triple(
            F.termVariable('s', F.gen()),
            F.termVariable('p', F.gen()),
            F.termVariable('o', F.gen()),
          ),
        ], F.gen()),
      ], F.gen());

      const result = rawGenerator.graphPatternNotTriples(patternGroup, context);
      expect(result).toBe(` {
  ?s ?p ?o .
}
`);
    });
  });

  describe('triplesBlock gImpl separator paths', () => {
    it('generates comma separator for same subject and predicate (different objects)', ({ expect }) => {
      const bgp = F.patternBgp([
        F.triple(
          F.termVariable('s', F.gen()),
          F.termVariable('p', F.gen()),
          F.termVariable('o1', F.gen()),
          F.gen(),
        ),
        F.triple(
          F.dematerialized(F.termVariable('s', F.gen())),
          F.dematerialized(F.termVariable('p', F.gen())),
          F.termVariable('o2', F.gen()),
          F.gen(),
        ),
      ], F.gen());

      const query = F.querySelect({
        variables: [ F.wildcard(F.gen()) ],
        datasets: F.datasetClauses([], F.sourceLocation()),
        context: [],
        where: F.patternGroup([ bgp ], F.gen()),
        solutionModifiers: {},
      }, F.gen());

      const result = generator.generate(query);
      expect(result).toBe(`SELECT * WHERE {
  ?s ?p ?o1 , ?o2 .
}`);
    });

    it('generates semicolon separator for same subject with different predicates', ({ expect }) => {
      const bgp = F.patternBgp([
        F.triple(
          F.termVariable('s', F.gen()),
          F.termVariable('p1', F.gen()),
          F.termVariable('o1', F.gen()),
          F.gen(),
        ),
        F.triple(
          F.dematerialized(F.termVariable('s', F.gen())),
          F.termVariable('p2', F.gen()),
          F.termVariable('o2', F.gen()),
          F.gen(),
        ),
      ], F.gen());

      const query = F.querySelect({
        variables: [ F.wildcard(F.gen()) ],
        datasets: F.datasetClauses([], F.sourceLocation()),
        context: [],
        where: F.patternGroup([ bgp ], F.gen()),
        solutionModifiers: {},
      }, F.gen());

      const result = generator.generate(query);
      expect(result).toBe(`SELECT * WHERE {
  ?s ?p1 ?o1 ;
  ?p2 ?o2 .
}`);
    });
  });

  describe('iriOrFunction gImpl with TermNamed', () => {
    it('generates a bare IRI via iriOrFunction rule directly', ({ expect }) => {
      const rawGenerator = sparql11GeneratorBuilder.build();
      const context = completeGeneratorContext({ astFactory: F });
      const iri = F.termNamed(F.gen(), 'http://example.org/type');
      const result = rawGenerator.iriOrFunction(iri, context);
      expect(result).toBe(`<http://example.org/type>`);
    });
  });

  describe('rdfLiteral gImpl with non-materialized type', () => {
    it('generates a typed literal where the type IRI is dematerialized (prints raw value)', ({ expect }) => {
      const rawGenerator = sparql11GeneratorBuilder.build();
      const context = completeGeneratorContext({ astFactory: F });
      const typeIri = F.dematerialized(F.termNamed(F.gen(), 'http://www.w3.org/2001/XMLSchema#integer'));
      const lit = F.termLiteral(F.gen(), '42', typeIri);
      const result = rawGenerator.rdfLiteral(lit, context);
      expect(result).toBe(' 42 ');
    });
  });

  describe('inlineData gImpl cell separators', () => {
    const autoGen = (query: string): string => generator.generate(
      F.forcedAutoGenTree(parser.parse(query)),
      { [traqulaIndentation]: -1, indentInc: 0 },
    );

    it('separates adjacent prefixed names in a multi-variable row', ({ expect }) => {
      const out = autoGen(`PREFIX ex: <http://example.org/>
SELECT * WHERE { VALUES (?s ?p ?o) { (ex:a ex:b ex:c) } ?s ?p ?o }`);
      expect(out).toContain('( ex:a ex:b ex:c )');
      expect(() => parser.parse(out)).not.toThrow();
    });

    it('round-trips a single-variable VALUES block of prefixed names', ({ expect }) => {
      const out = autoGen(`PREFIX ex: <http://example.org/>
SELECT * WHERE { VALUES ?x { ex:a ex:b ex:c } ?x ?x ?x }`);
      expect(() => parser.parse(out)).not.toThrow();
    });
  });

  it('generates the same source tracked AST alike when generating it again', ({ expect }) => {
    const query = 'SELECT * WHERE {   ?s   ?p   ?o . }  # comment';
    const ast = parser.parse(query);
    expect(generator.generate(ast)).toBe(query);
    expect(generator.generate(ast)).toBe(query);
  });

  // The grammar rules are other objects than the rules of the builder, but have the same gImpl
  describe('merging the grammar rules into the builder', () => {
    it('merges a custom rule along with the grammar rule it calls', ({ expect }) => {
      const highlight = <const> {
        name: 'highlight',
        gImpl: ({ SUBRULE, PRINT_WORD }) => (ast) => {
          PRINT_WORD('#!');
          SUBRULE(gram.var_, ast);
        },
      } satisfies GeneratorRule<SparqlGeneratorContext, 'highlight', TermVariable>;

      const rawGenerator = GeneratorBuilder.create(sparql11GeneratorBuilder)
        .merge(GeneratorBuilder.create(<const> [ gram.var_, highlight ]), <const> [])
        .build();
      const result = rawGenerator.highlight(F.termVariable('x', F.gen()), completeGeneratorContext({ astFactory: F }));
      expect(result.trim()).toBe('#! ?x');
    });

    it('has no conflict for any grammar rule', ({ expect }) => {
      const rules = Object.values<any>(gram)
        .filter(rule => rule.gImpl && sparql11GeneratorBuilder.getRule(rule.name));
      expect(rules).not.toHaveLength(0);
      for (const rule of rules) {
        expect(() => GeneratorBuilder.create(sparql11GeneratorBuilder).addRuleRedundant(rule)).not.toThrow();
        expect(() => GeneratorBuilder.create(sparql11GeneratorBuilder)
          .merge(GeneratorBuilder.create(<const> [ rule ]), <const> [])).not.toThrow();
      }
    });
  });
});

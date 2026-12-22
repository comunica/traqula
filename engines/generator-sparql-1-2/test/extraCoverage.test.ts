import { GeneratorBuilder } from '@traqula/core';
import { gram as g11 } from '@traqula/rules-sparql-1-1';
import { AstFactory, completeGeneratorContext, gram as g12 } from '@traqula/rules-sparql-1-2';
import { beforeEach, describe, it } from 'vitest';
import { Generator, sparql12GeneratorBuilder } from '../lib/index.js';

// Prefer static fixtures in @traqula/test-utils over tests here.
// Add a test here only when a static fixture cannot express it, such as an expected error.
describe('extra generator-sparql-1-2 coverage', () => {
  const F = new AstFactory();
  const generator = new Generator();

  beforeEach(() => {
    F.resetBlankNodeCounter();
  });

  describe('reifiedTriple gImpl with path predicate', () => {
    it('generates a reified triple with path predicate via direct AST construction', ({ expect }) => {
      const rawGenerator = sparql12GeneratorBuilder.build();
      const context = completeGeneratorContext({ astFactory: F });
      const s = F.termVariable('s', F.gen());
      const pathPred = F.path('*', [ F.termNamed(F.gen(), 'http://p') ], F.gen());
      const o = F.termVariable('o', F.gen());
      const reifiedTriple = F.tripleCollectionReifiedTriple(F.gen(), s, <any>pathPred, o);
      const result = rawGenerator.reifiedTriple(reifiedTriple, context);
      expect(result).toBe(` << ?s (<http://p>*) ?o >> `);
    });
  });

  describe('generateTriplesBlock separator logic', () => {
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
      expect(result).toContain(',');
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
      expect(result).toContain(';');
    });
  });

  // The grammar rules are other objects than the rules of the builder, but have the same gImpl
  describe('merging the grammar rules into the builder', () => {
    it('has no conflict for any grammar rule', ({ expect }) => {
      const rules12 = Object.values<any>(g12).filter(rule => rule.gImpl);
      const overridden = new Set(rules12.map(rule => rule.name));
      const rules = [ ...rules12, ...Object.values<any>(g11).filter(rule => rule.gImpl && !overridden.has(rule.name)) ]
        .filter(rule => sparql12GeneratorBuilder.getRule(rule.name));
      expect(rules).not.toHaveLength(0);
      for (const rule of rules) {
        expect(() => GeneratorBuilder.create(sparql12GeneratorBuilder).addRuleRedundant(rule)).not.toThrow();
        expect(() => GeneratorBuilder.create(sparql12GeneratorBuilder)
          .merge(GeneratorBuilder.create(<const> [ rule ]), <const> [])).not.toThrow();
      }
    });
  });
});

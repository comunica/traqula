import { basename } from 'node:path';
import type { Algebra } from '@traqula/algebra-transformations-1-1';
import { Canonicalizer, algebraUtils } from '@traqula/algebra-transformations-1-1';
import { Generator as Generator11 } from '@traqula/generator-sparql-1-1';
import { Parser as Parser11 } from '@traqula/parser-sparql-1-1';
import { AstFactory } from '@traqula/rules-sparql-1-1';
import { positiveTest, sparqlAlgebraOnlyTests, sparqlAlgebraTests } from '@traqula/test-utils';
import { describe, it } from 'vitest';
import { toAlgebra, toAst } from '../lib/index.js';
import { suites } from './algebra.test.js';

// https://www.w3.org/2001/sw/DataAccess/tests/r2#syntax-basic-01
// https://www.w3.org/2009/sparql/implementations/
// https://www.w3.org/2009/sparql/docs/tests/
describe('sparql algebra 1.1 output', () => {
  const canon = new Canonicalizer();
  const parser = new Parser11();
  const generator = new Generator11();

  describe('sparqlAlgebraTests', () => {
    for (const suite of suites) {
      describe(suite, () => {
        for (const test of sparqlAlgebraTests(suite, false, false)) {
          const { name, json, quads, namedAggregatorCallback } = test;
          const expected = <Algebra.Operation> json;
          it (name, ({ expect }) => {
            const genAst = toAst(expected);
            // Console.log(JSON.stringify(genAst, null, 2));
            const genQuery = generator.generate(genAst);
            // Console.log(genQuery);
            const ast = parser.parse(genQuery, { namedAggregatorCallback });
            const algebra = algebraUtils.objectify(toAlgebra(ast, { quads, namedAggregatorCallback }));
            expect(canon.canonicalizeQuery(algebra, false)).toEqual(canon.canonicalizeQuery(expected, false));
          });
        }
      });
    }
  });

  describe('sparqlAlgebraTests Canonical SPARQL', () => {
    const astFactory = new AstFactory();
    for (const suite of suites) {
      for (const blankToVariable of [ true, false ]) {
        describe(`${suite}${blankToVariable ? ' with blank to var' : ''}`, () => {
          for (const test of sparqlAlgebraTests(suite, blankToVariable, true)) {
            const { name, quads, canonicalSparql, sparql, namedAggregatorCallback } = test;
            it (name, ({ expect }) => {
              astFactory.resetBlankNodeCounter();
              const algebra = toAlgebra(
                parser.parse(sparql, { astFactory, namedAggregatorCallback }),
                { quads, blankToVariable, namedAggregatorCallback },
              );
              const canonical = generator.generate(toAst(algebra));
              expect(canonical.trim()).toEqual(canonicalSparql.trim());
            });
          }
        });
      }
    }
  });

  describe('sparqlAlgebraOnlyTests Canonical SPARQL', () => {
    // Algebra the parser can not produce: an n-ary OR, and relative graph names such as <>; updates need quads
    const noFixpoint = new Set([
      'filter-n-ary-or',
      'object-prototype-graph-names',
      'update-delete-template-equal-to-where-but-for-empty-iri-graph',
      'update-delete-template-with-only-a-graph-variable',
      'update-template-graphs-sharing-a-value',
      'update-where-in-empty-iri-graph',
    ]);
    const tests = [ ...sparqlAlgebraOnlyTests('sparql-1.1-algebra-only') ];
    for (const { name, json, canonicalSparql } of tests) {
      it (name, ({ expect }) => {
        const canonical = generator.generate(toAst(<Algebra.Operation> json));
        expect(canonical.trim()).toEqual(canonicalSparql.trim());
      });
    }
    for (const { name, canonicalSparql } of tests.filter(({ name }) => !noFixpoint.has(basename(name)))) {
      it (`${name} parses back to the same canonical SPARQL`, ({ expect }) => {
        expect(generator.generate(toAst(toAlgebra(parser.parse(canonicalSparql)))).trim())
          .toEqual(canonicalSparql.trim());
      });
    }
  });

  describe('static 11', () => {
    for (const { name, statics } of positiveTest('sparql-1-1', x => ![
      // 2x Sequence path introduces new variable that is then scoped in projection
      'sequence-paths-in-anonymous-node',
      'sparql-9-3c',
    ].includes(x))) {
      it(`can algebra circle ${name}`, async({ expect }) => {
        const { query } = await statics();
        const path = parser.parse(query);
        // Console.log(JSON.stringify(path, null, 2));
        const algebra = algebraUtils.objectify(toAlgebra(path, { quads: true }));
        // Console.log(JSON.stringify(algebra, null, 2));
        const pathFromAlg = toAst(algebra);
        // Console.log(JSON.stringify(pathFromAlg, null, 2));
        const queryGen = generator.generate(pathFromAlg);
        // Console.log(queryGen);
        const parsedGen = parser.parse(queryGen);
        const astFromGen = algebraUtils.objectify(toAlgebra(parsedGen, { quads: true }));
        expect(canon.canonicalizeQuery(astFromGen, false)).toEqual(canon.canonicalizeQuery(algebra, false));
      });
    }
  });
});

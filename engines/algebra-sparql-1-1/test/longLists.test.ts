import { Generator } from '@traqula/generator-sparql-1-1';
import { Parser } from '@traqula/parser-sparql-1-1';
import { AstFactory } from '@traqula/rules-sparql-1-1';
import { describe, it } from 'vitest';
import { toAlgebra, toAst } from '../lib/index.js';

// Lists that once exceeded the maximum call stack size, because all their elements were spread in a single call.
// Static fixtures of this size would be too large.
describe('long lists', { timeout: 30_000 }, () => {
  const parser = new Parser({
    lexerConfig: { positionTracking: 'full' },
    defaultContext: { astFactory: new AstFactory() },
  });
  const generator = new Generator();

  // Enough elements to exceed the maximum call stack size when spread in a call
  const elementCount = 150_000;
  const distinctVariables = Array.from({ length: elementCount }, (_, index) => `?v${index}`).join(' ');

  it.for([
    [ 'triples', `SELECT * WHERE { ${'?s ?p ?o . '.repeat(elementCount)} }` ],
    [ 'objects after a path', `SELECT * WHERE { ?s <x:a>|<x:b> ?x ; ?p ?o${', ?o'.repeat(elementCount)} }` ],
    [ 'nested path elements', `SELECT * WHERE { ?s ^(<x:a>${'/<x:a>'.repeat(elementCount)})/<x:b> ?o }` ],
    [ 'dataset clauses', `SELECT * ${'FROM <x:g> '.repeat(elementCount)} WHERE { ?s ?p ?o }` ],
    [ 'selected variables', `SELECT ${distinctVariables} WHERE { ?s ?p ?o }` ],
    [ 'described variables', `DESCRIBE ${'?s '.repeat(elementCount)} WHERE { ?s ?p ?o }` ],
    [ 'group conditions', `SELECT (1 AS ?x) WHERE { ?s ?p ?o } GROUP BY ${'?s '.repeat(elementCount)}` ],
    [ 'order conditions', `SELECT * WHERE { ?s ?p ?o } ORDER BY ${'?s '.repeat(elementCount)}` ],
    [ 'inserted quads', `INSERT DATA { <x:s> <x:p> <x:o>${', <x:o>'.repeat(elementCount)} }` ],
    [ 'updates', `CLEAR ALL${'; CLEAR ALL'.repeat(elementCount)}` ],
  ])('translates many %s', ([ , query ], { expect }) => {
    const ast = parser.parse(query);
    expect(() => generator.generate(ast, { origSource: query })).not.toThrow();
    expect(() => generator.generate(toAst(toAlgebra(ast, { quads: true })))).not.toThrow();
  });
});

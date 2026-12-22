import { Parser } from '@traqula/parser-sparql-1-1';
import { describe, it } from 'vitest';
import { toAlgebra } from '../lib/index.js';

// Queries that once took super-linear time to translate. Static fixtures cannot express a bound on the time.
// Bounds in milliseconds leave a wide margin: those queries took ten seconds or more. Queries that take long on a slow
// machine regardless are compared to a similar query instead.
describe('translating to algebra in linear time', () => {
  const parser = new Parser();

  /**
   * Nests the inner pattern in the given opening pattern, closed by two braces, the given number of times.
   */
  function nest(open: (index: number) => string, depth: number, inner: string): string {
    let body = inner;
    for (let index = depth - 1; index >= 0; index--) {
      body = `${open(index)} ${body} } }`;
    }
    return body;
  }

  it('binds many distinct aggregates', ({ expect }) => {
    const projection = Array.from({ length: 6_000 }, (_, index) => `(SUM(?v${index}) AS ?a${index})`).join(' ');
    const ast = parser.parse(`SELECT ${projection} { ?s ?p ?o } GROUP BY ?s`);
    const start = performance.now();
    toAlgebra(ast);
    expect(performance.now() - start).toBeLessThan(2_000);
  });

  it('translates GRAPH patterns around nested subqueries', ({ expect }) => {
    const triples = Array.from({ length: 2_000 }, (_, index) => `?s ?p ?o${index} .`).join(' ');
    function translateTime(pattern: string): number {
      const ast = parser.parse(`SELECT * WHERE { ${pattern} }`);
      const start = performance.now();
      toAlgebra(ast, { quads: true });
      return performance.now() - start;
    }
    // Visiting the nested subqueries for every GRAPH took over 10 times as long as translating them without GRAPHs.
    const withoutGraphs = translateTime(nest(() => '{ SELECT * WHERE {', 100, triples));
    const distinct = nest(index => `GRAPH ?g${index} { SELECT * WHERE {`, 100, triples);
    const projectAll = nest(() => 'GRAPH ?g { SELECT * WHERE {', 50, triples);
    const shadowed = nest(() => 'GRAPH ?g { SELECT ?x WHERE {', 50, projectAll);
    for (const pattern of [ distinct, shadowed ]) {
      expect(translateTime(pattern)).toBeLessThan(5 * withoutGraphs);
    }
  });
});

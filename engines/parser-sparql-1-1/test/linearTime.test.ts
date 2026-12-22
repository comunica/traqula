import { describe, it } from 'vitest';
import { Parser } from '../lib/index.js';

// Inputs that once took super-linear time to parse. Static fixtures cannot express a bound on the time.
// The bounds leave a wide margin: each input took ten seconds or more.
describe('parsing in linear time', () => {
  const parser = new Parser();

  it('checks many SELECT clause variables for duplicates', ({ expect }) => {
    const projection = Array.from({ length: 25_000 }, (_, index) => `(?v AS ?w${index}) ?x${index}`).join(' ');
    const start = performance.now();
    parser.parse(`SELECT ${projection} WHERE { ?s ?p ?o }`);
    expect(performance.now() - start).toBeLessThan(3_000);
  });

  it('checks the blank nodes of an object list that shares a long property path', ({ expect }) => {
    const path = Array.from({ length: 8_000 }, (_, index) => `<x:p${index}>`).join('/');
    const objects = Array.from({ length: 8_000 }, (_, index) => `?o${index}`).join(', ');
    const start = performance.now();
    parser.parse(`SELECT * WHERE { ?s (${path}) ${objects} . }`);
    expect(performance.now() - start).toBeLessThan(3_000);
  });

  it('collects the variables bound before a BIND by an object list that shares a long property path', ({ expect }) => {
    const path = Array.from({ length: 16_000 }, (_, index) => `<x:p${index}>`).join('/');
    const objects = Array.from({ length: 16_000 }, (_, index) => `?o${index}`).join(', ');
    const start = performance.now();
    parser.parse(`SELECT * WHERE { ?s (${path}) ${objects} . BIND(1 AS ?b) }`);
    expect(performance.now() - start).toBeLessThan(3_000);
  });
});

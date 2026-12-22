import { describe, it } from 'vitest';
import { Parser } from '../lib/index.js';

// Inputs that once took super-linear time to parse. Static fixtures cannot express a bound on the time.
// Bounds in milliseconds leave a wide margin: those inputs took ten seconds or more. Inputs that take long on a slow
// machine regardless are compared to a similar input instead.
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

  it('checks BINDs after nested groups without visiting the nested groups again', ({ expect }) => {
    const objects = Array.from({ length: 20_000 }, (_, index) => `?o${index}`).join(', ');
    function parseTime(afterGroup: (index: number) => string): number {
      let pattern = `?s ?p ${objects}`;
      for (let index = 0; index < 100; index++) {
        pattern = `${index % 2 === 0 ? '' : 'OPTIONAL '}{ ${pattern} } ${afterGroup(index)}`;
      }
      const start = performance.now();
      parser.parse(`SELECT * WHERE { ${pattern} }`);
      return performance.now() - start;
    }
    // Visiting the nested groups again took over 20 times as long as parsing the groups without BINDs.
    const withoutBinds = parseTime(() => 'FILTER(true)');
    expect(parseTime(index => `BIND(1 AS ?b${index})`)).toBeLessThan(8 * withoutBinds);
  });

  it('collects the variables bound before a BIND by an object list that shares a long property path', ({ expect }) => {
    const path = Array.from({ length: 16_000 }, (_, index) => `<x:p${index}>`).join('/');
    const objects = Array.from({ length: 16_000 }, (_, index) => `?o${index}`).join(', ');
    const start = performance.now();
    parser.parse(`SELECT * WHERE { ?s (${path}) ${objects} . BIND(1 AS ?b) }`);
    expect(performance.now() - start).toBeLessThan(3_000);
  });
});

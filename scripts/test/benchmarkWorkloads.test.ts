import { describe, it } from 'vitest';
import {
  instantiateLdbcQueries,
  selectSibExampleQueries,
  selectWikidataLogQueries,
  sha256,
} from '../lib/benchmarkWorkloads.ts';

describe('benchmarkWorkloads', () => {
  describe('sha256', () => {
    it('hashes text and bytes alike', ({ expect }) => {
      expect(sha256('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
      expect(sha256(new TextEncoder().encode('abc'))).toBe(sha256('abc'));
    });
  });

  describe('selectWikidataLogQueries', () => {
    it('selects the decoded unique queries with the lowest hash', ({ expect }) => {
      const queries = [ 'ASK {}', 'SELECT * {}', 'SELECT ?é {}', 'ASK { ?� }' ];
      const log = [
        'anonymizedQuery\ttimestamp',
        'ASK+%7B%7D\t2017-06-12',
        'SELECT+*+%7B%7D\t2017-06-12',
        'ASK+%7B%7D\r\n',
        'SELECT+%3F%C3%A9+%7B%7D\t2017-06-12',
        'ASK+%7B+%3F%FF+%7D\t2017-06-12',
        '',
      ].join('\n');
      const selected = [ ...queries ].sort((left, right) => sha256(left) < sha256(right) ? -1 : 1).slice(0, 3);

      expect(selectWikidataLogQueries(log, 3)).toEqual(new Map(selected
        .map(query => [ `${sha256(query).slice(0, 12)}.sparql`, query ])));
    });
  });

  describe('selectSibExampleQueries', () => {
    const turtle = (predicate: string, query: string): string =>
      `@prefix sh: <http://www.w3.org/ns/shacl#> .\n<urn:example> sh:${predicate} """${query}""" ; sh:name "name" .`;

    it('selects per endpoint the unique queries with the lowest hash, named after their first file', ({ expect }) => {
      const queries = [ 'SELECT * { ?a ?b ?c }', 'ASK {}', 'CONSTRUCT {} {}' ];
      const [ lowest, middle ] = [ ...queries ].sort((left, right) => sha256(left) < sha256(right) ? -1 : 1);
      const examples = new Map([
        [ 'Rhea/1.ttl', turtle('select', queries[0]) ],
        [ 'Rhea/2.ttl', turtle('ask', queries[1]) ],
        [ 'Rhea/3.ttl', turtle('construct', queries[2]) ],
        [ 'Rhea/4.ttl', turtle('select', lowest) ],
        [ 'UniProt/sub/1.ttl', turtle('select', lowest) ],
      ]);
      const fileNameByQuery = new Map([
        [ queries[0], 'Rhea-1.sparql' ],
        [ queries[1], 'Rhea-2.sparql' ],
        [ queries[2], 'Rhea-3.sparql' ],
      ]);

      expect(selectSibExampleQueries(examples, 2)).toEqual(new Map([
        [ fileNameByQuery.get(lowest), lowest ],
        [ fileNameByQuery.get(middle), middle ],
        [ 'UniProt-sub-1.sparql', lowest ],
      ]));
    });
  });

  describe('instantiateLdbcQueries', () => {
    it('fills the parameters and declares a missing rdfs prefix', ({ expect }) => {
      const templates = new Map([
        [ 'short-1.rq', 'SELECT * { ?p ?id %personId% ; ?name "%firstName%" ; ?date "%maxDate%" }' ],
        [ 'update-tags.rq', 'INSERT DATA { <urn:tag> rdfs:label "%tagName%" }' ],
        [ 'update-declared.rq', 'PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>\nINSERT DATA { <urn:t> rdfs:label "" }' ],
      ]);

      expect(instantiateLdbcQueries(templates)).toEqual(new Map([
        [
          'short-1.sparql',
          'SELECT * { ?p ?id 00000004398046511333 ; ?name "Jose" ; ?date "2010-06-01T00:00:00.000+00:00" }',
        ],
        [
          'update-tags.sparql',
          'PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>\nINSERT DATA { <urn:tag> rdfs:label "Mozart" }',
        ],
        [ 'update-declared.sparql', templates.get('update-declared.rq') ],
      ]));
    });

    it('throws on a parameter without value', ({ expect }) => {
      expect(() => instantiateLdbcQueries(new Map([[ 'complex-1.rq', 'SELECT * { ?s ?p %unknown% }' ]])))
        .toThrow(`No value for LDBC parameter 'unknown' in complex-1.rq`);
    });
  });
});

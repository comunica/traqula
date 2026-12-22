import { describe, it } from 'vitest';
import type { Algebra } from '../lib/index.js';
import { isTriple, AlgebraFactory, algebraUtils } from '../lib/index.js';

describe('algebraFactory edge cases', () => {
  const AF = new AlgebraFactory();

  it('createTerm handles $-prefixed variable syntax', ({ expect }) => {
    const term = AF.createTerm('$myVar');
    expect(term).toMatchObject({ termType: 'Variable', value: 'myVar' });
  });

  it('createJoin with flatten=false preserves nesting', ({ expect }) => {
    const bgp1 = AF.createBgp([]);
    const bgp2 = AF.createBgp([]);
    const innerJoin = AF.createJoin([ bgp1, bgp2 ], true);
    const outerJoin = AF.createJoin([ innerJoin, bgp2 ], false);
    expect(outerJoin.input).toHaveLength(2);
    expect(outerJoin.input[0].type).toBe('join');
  });

  it('createAlt with flatten=false preserves nesting', ({ expect }) => {
    const bgp1 = AF.createBgp([]);
    const bgp2 = AF.createBgp([]);
    const innerAlt = AF.createAlt([ bgp1, bgp2 ], true);
    const outerAlt = AF.createAlt([ innerAlt, bgp2 ], false);
    expect(outerAlt.input).toHaveLength(2);
    expect(outerAlt.input[0].type).toBe('alt');
  });

  it('createBoundAggregate wraps aggregate expression with variable', ({ expect }) => {
    const variable = AF.dataFactory.variable!('myVar');
    const expression = AF.createWildcardExpression();
    const bound = AF.createBoundAggregate(variable, 'count', expression, false);
    expect(bound).toMatchObject({ variable, type: 'expression' });
  });

  it('createBoundNamedAggregate creates a custom aggregate bound to a variable', ({ expect }) => {
    const variable = AF.dataFactory.variable!('myVar');
    const name = AF.dataFactory.namedNode('http://example.org/median');
    const args = [ AF.createTermExpression(AF.dataFactory.variable!('o')) ];
    expect(AF.createBoundNamedAggregate(variable, name, args, true)).toEqual({
      type: 'expression',
      subType: 'named',
      name,
      args,
      aggregate: true,
      distinct: true,
      variable,
    });
  });

  it('isBoundNamedAggregate only matches custom aggregates bound to a variable', ({ expect }) => {
    const variable = AF.dataFactory.variable!('myVar');
    const name = AF.dataFactory.namedNode('http://example.org/median');
    const named = AF.createNamedExpression(name, []);
    const unbound: Algebra.NamedExpression = { ...named, aggregate: true, distinct: false };
    expect(AF.isBoundNamedAggregate(AF.createBoundNamedAggregate(variable, name, [], false))).toBe(true);
    expect(AF.isBoundNamedAggregate(named)).toBe(false);
    expect(AF.isBoundNamedAggregate(unbound)).toBe(false);
    expect(AF.isBoundNamedAggregate(AF.createBoundAggregate(variable, 'count', AF.createWildcardExpression(), false)))
      .toBe(false);
    expect(AF.isBoundNamedAggregate(AF.createBgp([]))).toBe(false);
  });

  it('isBoundNamedAggregate narrows the aggregates of a group', ({ expect }) => {
    const name = AF.dataFactory.namedNode('http://example.org/median');
    const group = AF.createGroup(AF.createBgp([]), [], [
      AF.createBoundAggregate(AF.dataFactory.variable!('count'), 'count', AF.createWildcardExpression(), false),
      AF.createBoundNamedAggregate(AF.dataFactory.variable!('median'), name, [], false),
    ]);
    const aggregates: Algebra.Expression[] = group.aggregates;
    expect(aggregates.filter(x => AF.isBoundNamedAggregate(x)).map(x => x.name)).toEqual([ name ]);
  });

  describe('algebraFactory flattenMulti with matching subType', () => {
    it('flattens a Multi operation when child has the same type and subType', ({ expect }) => {
      const child = { type: 'alt', subType: 'testSub', input: []};
      const outer = { type: 'alt', subType: 'testSub', input: [ child ]};
      const result = (<any>AF).flattenMulti(outer, true);
      // Child's input should be inlined into outer
      expect(result.input).toHaveLength(0);
    });

    it('flattens a child with more inputs than fit in a single call', ({ expect }) => {
      const child = AF.createUnion(Array.from({ length: 150_000 }, () => AF.createBgp([])));
      expect(AF.createUnion([ child, AF.createBgp([]) ]).input).toHaveLength(150_001);
    });
  });

  describe('algebraUtils.inScopeVariables with PATTERN graph as Variable', () => {
    it('extracts graph variable from PATTERN with variable graph', ({ expect }) => {
      const s = AF.dataFactory.namedNode('http://s');
      const p = AF.dataFactory.namedNode('http://p');
      const o = AF.dataFactory.namedNode('http://o');
      const g = AF.dataFactory.variable!('g');
      const pattern = AF.createPattern(s, p, o, g);
      const variables = algebraUtils.inScopeVariables(AF.createProject(pattern, [ g ]));
      expect(variables.map(v => v.value)).toMatchObject([ 'g' ]);
    });
  });

  describe('algebraUtils.inScopeVariables with PATTERN graph as Quad', () => {
    it('handles PATTERN with nested quad as graph term', ({ expect }) => {
      const innerObj = AF.dataFactory.variable!('innerObj');
      const inner = AF.dataFactory.quad(
        AF.dataFactory.namedNode('http://s'),
        AF.dataFactory.namedNode('http://p'),
        innerObj,
        AF.dataFactory.defaultGraph(),
      );
      const s = AF.dataFactory.namedNode('http://s');
      const p = AF.dataFactory.namedNode('http://p');
      const o = AF.dataFactory.namedNode('http://o');
      const pattern = AF.createPattern(s, p, o, inner);
      const variables = algebraUtils.inScopeVariables(pattern);
      expect(variables.map(v => v.value)).toMatchObject([ 'innerObj' ]);
    });

    it('handles PATTERN with nested quad as subject', ({ expect }) => {
      const innerSubjectVar = AF.dataFactory.variable!('subjectVar');
      const innerQuad = AF.dataFactory.quad(
        innerSubjectVar,
        AF.dataFactory.namedNode('http://p'),
        AF.dataFactory.namedNode('http://o'),
        AF.dataFactory.defaultGraph(),
      );
      const p = AF.dataFactory.namedNode('http://p');
      const o = AF.dataFactory.namedNode('http://o');
      const pattern = AF.createPattern(innerQuad, p, o);
      const variables = algebraUtils.inScopeVariables(pattern);
      expect(variables.map(v => v.value)).toMatchObject([ 'subjectVar' ]);
    });

    it('handles PATTERN with nested quad as predicate', ({ expect }) => {
      const innerPredVar = AF.dataFactory.variable!('predVar');
      const innerQuad = AF.dataFactory.quad(
        innerPredVar,
        AF.dataFactory.namedNode('http://p2'),
        AF.dataFactory.namedNode('http://o'),
        AF.dataFactory.defaultGraph(),
      );
      const s = AF.dataFactory.namedNode('http://s');
      const o = AF.dataFactory.namedNode('http://o');
      const pattern = AF.createPattern(s, innerQuad, o);
      const variables = algebraUtils.inScopeVariables(pattern);
      expect(variables.map(v => v.value)).toMatchObject([ 'predVar' ]);
    });

    it('handles PATTERN with nested quad as object', ({ expect }) => {
      const innerObjVar2 = AF.dataFactory.variable!('objVar2');
      const innerQuad = AF.dataFactory.quad(
        innerObjVar2,
        AF.dataFactory.namedNode('http://p'),
        AF.dataFactory.namedNode('http://o2'),
        AF.dataFactory.defaultGraph(),
      );
      const s = AF.dataFactory.namedNode('http://s');
      const p = AF.dataFactory.namedNode('http://p');
      const pattern = AF.createPattern(s, p, innerQuad);
      const variables = algebraUtils.inScopeVariables(pattern);
      expect(variables.map(v => v.value)).toMatchObject([ 'objVar2' ]);
    });
  });

  describe('algebraUtils.inScopeVariables with PATH having quad subject', () => {
    it('handles PATH with nested quad as subject', ({ expect }) => {
      const innerVar = AF.dataFactory.variable!('innerVar');
      const innerQuad = AF.dataFactory.quad(
        innerVar,
        AF.dataFactory.namedNode('http://p'),
        AF.dataFactory.namedNode('http://o'),
        AF.dataFactory.defaultGraph(),
      );
      const path = AF.createPath(
        innerQuad,
        AF.createLink(AF.dataFactory.namedNode('http://link')),
        AF.dataFactory.variable!('o'),
      );
      const variables = algebraUtils.inScopeVariables(path);
      expect(variables.map(v => v.value)).toMatchObject([ 'innerVar', 'o' ]);
    });
  });

  describe('algebraUtils.inScopeVariables with PATH having quad object', () => {
    it('handles PATH with nested quad as object', ({ expect }) => {
      const innerVar = AF.dataFactory.variable!('innerObjVar');
      const innerQuad = AF.dataFactory.quad(
        innerVar,
        AF.dataFactory.namedNode('http://p'),
        AF.dataFactory.namedNode('http://o'),
        AF.dataFactory.defaultGraph(),
      );
      const path = AF.createPath(
        AF.dataFactory.namedNode('http://s'),
        AF.createLink(AF.dataFactory.namedNode('http://link')),
        innerQuad,
      );
      const variables = algebraUtils.inScopeVariables(path);
      expect(variables.map(v => v.value)).toMatchObject([ 'innerObjVar' ]);
    });
  });

  describe('algebraUtils.inScopeVariables with PATH having quad graph', () => {
    it('handles PATH with nested quad as graph', ({ expect }) => {
      const innerVar = AF.dataFactory.variable!('innerGraphVar');
      const innerQuad = AF.dataFactory.quad(
        innerVar,
        AF.dataFactory.namedNode('http://p'),
        AF.dataFactory.namedNode('http://o'),
        AF.dataFactory.defaultGraph(),
      );
      const path = AF.createPath(
        AF.dataFactory.namedNode('http://s'),
        AF.createLink(AF.dataFactory.namedNode('http://link')),
        AF.dataFactory.namedNode('http://o'),
        innerQuad,
      );
      const variables = algebraUtils.inScopeVariables(path);
      expect(variables.map(v => v.value)).toMatchObject([ 'innerGraphVar' ]);
    });
  });
});

describe('algebraUtils utility functions', () => {
  it('resolveIRI returns absolute IRIs unchanged', ({ expect }) => {
    expect(algebraUtils.resolveIRI('http://example.org/foo', 'http://base.org/')).toBe('http://example.org/foo');
    expect(algebraUtils.resolveIRI('urn:example:foo', 'http://base.org/')).toBe('urn:example:foo');
  });

  it('resolveIRI resolves empty relative IRI to base', ({ expect }) => {
    expect(algebraUtils.resolveIRI('', 'http://base.org/')).toBe('http://base.org/');
  });

  it('resolveIRI throws when no base is set and IRI is relative', ({ expect }) => {
    expect(() => algebraUtils.resolveIRI('relative/path', undefined))
      .toThrow(/Cannot resolve relative IRI/u);
  });

  it('resolveIRI resolves query string relative IRI', ({ expect }) => {
    const result = algebraUtils.resolveIRI('?query=1', 'http://base.org/path');
    expect(result).toBe('http://base.org/path?query=1');
  });

  it('resolveIRI resolves root-relative IRI', ({ expect }) => {
    const result = algebraUtils.resolveIRI('/root/path', 'http://base.org/some/path');
    expect(result).toBe('http://base.org/root/path');
  });

  describe('resolveIRI conforms to the RFC 3986 reference resolution examples', () => {
    // https://www.rfc-editor.org/rfc/rfc3986#section-5.4
    const base = 'http://a/b/c/d;p?q';
    const examples: Record<string, string> = {
      // Normal examples
      'g:h': 'g:h',
      g: 'http://a/b/c/g',
      './g': 'http://a/b/c/g',
      'g/': 'http://a/b/c/g/',
      '/g': 'http://a/g',
      '//g': 'http://g',
      '?y': 'http://a/b/c/d;p?y',
      'g?y': 'http://a/b/c/g?y',
      '#s': 'http://a/b/c/d;p?q#s',
      'g#s': 'http://a/b/c/g#s',
      'g?y#s': 'http://a/b/c/g?y#s',
      ';x': 'http://a/b/c/;x',
      'g;x': 'http://a/b/c/g;x',
      'g;x?y#s': 'http://a/b/c/g;x?y#s',
      '': 'http://a/b/c/d;p?q',
      '.': 'http://a/b/c/',
      './': 'http://a/b/c/',
      '..': 'http://a/b/',
      '../': 'http://a/b/',
      '../g': 'http://a/b/g',
      '../..': 'http://a/',
      '../../': 'http://a/',
      '../../g': 'http://a/g',
      // Abnormal examples
      '../../../g': 'http://a/g',
      '../../../../g': 'http://a/g',
      '/./g': 'http://a/g',
      '/../g': 'http://a/g',
      'g.': 'http://a/b/c/g.',
      '.g': 'http://a/b/c/.g',
      'g..': 'http://a/b/c/g..',
      '..g': 'http://a/b/c/..g',
      './../g': 'http://a/b/g',
      './g/.': 'http://a/b/c/g/',
      'g/./h': 'http://a/b/c/g/h',
      'g/../h': 'http://a/b/c/h',
      'g;x=1/./y': 'http://a/b/c/g;x=1/y',
      'g;x=1/../y': 'http://a/b/c/y',
      'g?y/./x': 'http://a/b/c/g?y/./x',
      'g?y/../x': 'http://a/b/c/g?y/../x',
      'g#s/./x': 'http://a/b/c/g#s/./x',
      'g#s/../x': 'http://a/b/c/g#s/../x',
      'http:g': 'http:g',
    };
    for (const [ relative, expected ] of Object.entries(examples)) {
      it(`resolves <${relative}>`, ({ expect }) => {
        expect(algebraUtils.resolveIRI(relative, base)).toBe(expected);
      });
    }
  });

  it('resolveIRI removes dot segments from the start and end of a path', ({ expect }) => {
    expect(algebraUtils.resolveIRI('a/..', 'urn:x')).toBe('urn:/');
    expect(algebraUtils.resolveIRI('a/../..', 'urn:x')).toBe('urn:/');
    expect(algebraUtils.resolveIRI('../a/./b/..', 'urn:x')).toBe('urn:a/');
    expect(algebraUtils.resolveIRI('/a/b/..', 'http://h')).toBe('http://h/a/');
    expect(algebraUtils.resolveIRI('/a//..', 'http://h')).toBe('http://h/a/');
    expect(algebraUtils.resolveIRI('/a/b/.', 'http://h')).toBe('http://h/a/b/');
  });

  it('resolveIRI removes many dot segments in linear time', ({ expect }) => {
    const start = performance.now();
    const result = algebraUtils.resolveIRI(`${'x/'.repeat(100_000)}${'y/../'.repeat(100_000)}z`, 'http://h/');
    // Removing each segment from an output string took about 10 seconds
    expect(performance.now() - start).toBeLessThan(1_000);
    expect(result).toBe(`http://h/${'x/'.repeat(100_000)}z`);
  });

  it('resolveIRI resolves against a base IRI whose path does not end in a slash', ({ expect }) => {
    // https://github.com/w3c/rdf-tests/pull/373
    const base = 'http://example.com/xxx/abc';
    expect(algebraUtils.resolveIRI('', base)).toBe('http://example.com/xxx/abc');
    expect(algebraUtils.resolveIRI('def', base)).toBe('http://example.com/xxx/def');
    expect(algebraUtils.resolveIRI('#ghi', base)).toBe('http://example.com/xxx/abc#ghi');
    expect(algebraUtils.resolveIRI('./jkl', base)).toBe('http://example.com/xxx/jkl');
    expect(algebraUtils.resolveIRI('../mno', base)).toBe('http://example.com/mno');
    expect(algebraUtils.resolveIRI('/pqr', base)).toBe('http://example.com/pqr');
  });

  it('resolveIRI drops the fragment of the base IRI', ({ expect }) => {
    expect(algebraUtils.resolveIRI('', 'http://ex.org/a#frag')).toBe('http://ex.org/a');
    expect(algebraUtils.resolveIRI('#x', 'http://ex.org/a#frag')).toBe('http://ex.org/a#x');
  });

  it('resolveIRI resolves against a base IRI with an authority and an empty path', ({ expect }) => {
    expect(algebraUtils.resolveIRI('g', 'http://ex.org')).toBe('http://ex.org/g');
    expect(algebraUtils.resolveIRI('g', 'http://ex.org?q')).toBe('http://ex.org/g');
  });

  it('resolveIRI resolves against a base IRI without authority', ({ expect }) => {
    expect(algebraUtils.resolveIRI('#x', 'urn:ex:a')).toBe('urn:ex:a#x');
    expect(algebraUtils.resolveIRI('b', 'urn:ex:a')).toBe('urn:b');
    expect(algebraUtils.resolveIRI('./b', 'urn:ex:a')).toBe('urn:b');
    expect(algebraUtils.resolveIRI('../b', 'urn:ex:a')).toBe('urn:b');
    expect(algebraUtils.resolveIRI('.', 'urn:ex:a')).toBe('urn:');
    expect(algebraUtils.resolveIRI('/x', 'file:///a/b')).toBe('file:///x');
  });

  it('resolveIRI resolves against a relative base IRI', ({ expect }) => {
    expect(algebraUtils.resolveIRI('../c', 'a/b/d')).toBe('a/c');
  });

  it('resolveIRI resolves relative IRIs containing non-ASCII characters and colons', ({ expect }) => {
    expect(algebraUtils.resolveIRI('é/../ü', 'http://ex.org/p/')).toBe('http://ex.org/p/ü');
    expect(algebraUtils.resolveIRI('./a:b', 'http://ex.org/p/q')).toBe('http://ex.org/p/a:b');
  });

  it('resolveIRI resolves network-path references', ({ expect }) => {
    expect(algebraUtils.resolveIRI('//', 'http://a/b')).toBe('http://');
    expect(algebraUtils.resolveIRI('//g/../h', 'http://a/b')).toBe('http://g/h');
  });

  it('resolveIRI ignores slashes in the query and fragment of the base IRI', ({ expect }) => {
    expect(algebraUtils.resolveIRI('g', 'http://a/b?c/d#e/f')).toBe('http://a/g');
  });

  it('resolveIRI does not decode percent-encoded dot segments', ({ expect }) => {
    expect(algebraUtils.resolveIRI('%2E%2E/g', 'http://a/b/c')).toBe('http://a/b/%2E%2E/g');
    expect(algebraUtils.resolveIRI('.%2E/g', 'http://a/b/c')).toBe('http://a/b/.%2E/g');
  });

  it('resolveIRI resolves against a base IRI without path', ({ expect }) => {
    expect(algebraUtils.resolveIRI('', 'http://a')).toBe('http://a');
    expect(algebraUtils.resolveIRI('?q', 'http://a')).toBe('http://a?q');
    expect(algebraUtils.resolveIRI('#f', 'http://a')).toBe('http://a#f');
  });

  it('resolveIRI only removes complete dot segments', ({ expect }) => {
    expect(algebraUtils.resolveIRI('a//b/../c', 'http://x/')).toBe('http://x/a//c');
    expect(algebraUtils.resolveIRI('/a/..', 'http://x/y')).toBe('http://x/');
    expect(algebraUtils.resolveIRI('/a/.', 'http://x/y')).toBe('http://x/a/');
  });

  it('resolveIRI may produce a path starting with // against a base IRI without authority', ({ expect }) => {
    expect(algebraUtils.resolveIRI('..//g', 'urn:x/y')).toBe('urn://g');
  });

  it('resolveIRI keeps a first segment with an invalid scheme as a path by default', ({ expect }) => {
    expect(algebraUtils.resolveIRI('1a:b', 'http://h/a/b')).toBe('http://h/a/1a:b');
    expect(algebraUtils.resolveIRI('x_y:z', 'http://h/a/b')).toBe('http://h/a/x_y:z');
    expect(algebraUtils.resolveIRI(':z', 'http://h/a/b')).toBe('http://h/a/:z');
  });

  it('isTriple identifies quad-like objects', ({ expect }) => {
    const triple = { subject: {}, predicate: {}, object: {}};
    expect(isTriple(triple)).toBeTruthy();
    expect(isTriple({ subject: {}})).toBeFalsy();
    expect(isTriple({})).toBeFalsy();
  });
});

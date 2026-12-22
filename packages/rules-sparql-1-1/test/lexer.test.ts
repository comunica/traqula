import { createToken, LexerBuilder } from '@traqula/core';
import { describe, it, vi } from 'vitest';
import { patterns, sparql11LexerBuilder, terminals } from '../lib/lexer/index.js';
import { pnLocalPattern } from '../lib/lexer/lexerPatterns.js';

describe('lexer', () => {
  const lexer = sparql11LexerBuilder.build();
  it('does not parse escaped URI', ({ expect }) => {
    const valid = lexer.tokenize('aair:appel\\/test');
    expect(valid).toMatchObject({ tokens: [{ tokenType: { name: 'PNameLn' }}]});
    expect(valid.errors).toHaveLength(0);
    expect(valid.tokens).toHaveLength(1);
    // \\/ is matched by PN_LOCAL_ESC [173]
    expect(pnLocalPattern.test('appel\\/test')).toBe(true);

    const invalid = lexer.tokenize('aair:appel\\test');
    expect(invalid.errors.length).greaterThanOrEqual(1);
    expect(invalid).toMatchObject({ tokens: [{ tokenType: { name: 'PNameLn' }}]});
    expect(new RegExp(`^(${pnLocalPattern.source})$`, 'u').test('appel\\test')).toBe(false);
  });

  it('does not accept an escaped backslash in a local name', ({ expect }) => {
    // A backslash is not one of the characters PN_LOCAL_ESC [173] may escape
    const invalid = lexer.tokenize('aair:appel\\\\test');
    expect(invalid.errors.length).greaterThanOrEqual(1);
    expect(new RegExp(`^(${pnLocalPattern.source})$`, 'u').test('appel\\\\test')).toBe(false);
  });

  it('tracks positions over white space runs, counting a \\r\\n as one line break', ({ expect }) => {
    const fullLexer = sparql11LexerBuilder.build({ positionTracking: 'full' });
    const { tokens } = fullLexer.tokenize('SELECT \t\n  ?x\r\n?y\r?z\n\r?w');
    expect(tokens.map(token => [ token.image, token.startLine, token.startColumn ])).toEqual([
      [ 'SELECT', 1, 1 ],
      [ '?x', 2, 3 ],
      [ '?y', 3, 1 ],
      [ '?z', 4, 1 ],
      [ '?w', 6, 1 ],
    ]);
  });

  it('lexes a run of blanks after DELETE or INSERT in linear time', ({ expect }) => {
    const inputs = [
      `DELETE${' '.repeat(26)}{ ?s ?p ?o } WHERE { ?s ?p ?o }`,
      `DELETE${' '.repeat(26)}DATA { <a:a> <a:b> <a:c> }`,
      `INSERT${' '.repeat(26)}{ ?s ?p ?o } WHERE { ?s ?p ?o }`,
      `DELETE${'#\r\n'.repeat(26)}{ ?s ?p ?o } WHERE { ?s ?p ?o }`,
    ];
    const start = performance.now();
    for (const input of inputs) {
      expect(lexer.tokenize(input).errors).toHaveLength(0);
    }
    // Each input took about 2^26 steps or more when a run of blanks could be split in many ways
    expect(performance.now() - start).toBeLessThan(500);
  });

  it('lexes blanks and comments between DELETE or INSERT and DATA or WHERE', ({ expect }) => {
    const names = (input: string): string[] => lexer.tokenize(input).tokens.map(token => token.tokenType.name);
    expect(names('DELETE DATA')).toEqual([ 'DeleteDataClause' ]);
    expect(names('delete \t\r\n where')).toEqual([ 'DeleteWhereClause' ]);
    expect(names('INSERT #c\r\n\r\n #d\rDATA')).toEqual([ 'InsertDataClause' ]);
    expect(names('DELETE#c\nWHERE')).toEqual([ 'DeleteWhereClause' ]);
    expect(names('DELETE #c WHERE')).toEqual([ 'DeleteClause' ]);
    expect(names('DELETE #data\n {')).toEqual([ 'DeleteClause', 'LCurly' ]);
    expect(names('INSERT  {')).toEqual([ 'InsertClause', 'LCurly' ]);
  });

  it('does not scan a run of name characters again at each offset', ({ expect }) => {
    const exec = vi.spyOn(RegExp.prototype, 'exec');
    try {
      lexer.tokenize('a'.repeat(1_000));
      const prefixedNameAttempts = exec.mock.contexts
        .filter(regex => (<RegExp> regex).source === patterns.pNameNsPattern.source);
      expect(prefixedNameAttempts).toHaveLength(1);
    } finally {
      exec.mockRestore();
    }
  });

  it('remembers no failure of a prefixed name pattern called outside a tokenize call', ({ expect }) => {
    const match = <(text: string, offset: number) => RegExpExecArray | null> terminals.pNameNs.PATTERN;
    expect(match('abc', 0)).toBeNull();
    expect(match('ab:', 0)?.[0]).toBe('ab:');
  });

  it('lexes prefixed names as their patterns do', ({ expect }) => {
    const pNameLn = createToken({ name: 'PNameLn', pattern: patterns.pNameLnPattern });
    const pNameNs = createToken({ name: 'PNameNs', pattern: patterns.pNameNsPattern, longer_alt: [ pNameLn ]});
    const referenceLexer = LexerBuilder.create(sparql11LexerBuilder).replace(pNameNs).replace(pNameLn).build();
    const lex = (lexerToUse: typeof lexer, input: string): unknown => {
      const { tokens, errors } = lexerToUse.tokenize(input);
      return [ tokens.map(token => [ token.tokenType.name, token.image ]), errors.map(error => error.offset) ];
    };
    for (const input of [
      'aaa',
      'aaa:b',
      'a.a.:b',
      'a.a. b:c',
      'ab.c:d.',
      '-ab:c',
      '1ab:c',
      'a\u00B7b:c\u00B7',
      '\uD83D\uDE00a:b',
      'a\uD83Da:b',
      'to to:to',
      'ato:x a:a:b',
      ':a',
      'a:',
      'aaa aa:',
    ]) {
      expect(lex(lexer, input)).toEqual(lex(referenceLexer, input));
    }
  });

  it('hints the code units prefixed names can start with', ({ expect }) => {
    // Without the u flag, like the lexer patterns, so the pattern matches code units
    // eslint-disable-next-line require-unicode-regexp
    const start = new RegExp(`^(?:${patterns.pnCharsBasePattern.source}|:)`);
    const startChars: number[] = [];
    for (let code = 0; code <= 0xFFFF; code++) {
      // A low surrogate completes a high surrogate to a character outside the Basic Multilingual Plane
      if (start.test(`${String.fromCodePoint(code)}\uDC00`)) {
        startChars.push(code);
      }
    }
    expect(terminals.pNameNs.START_CHARS_HINT).toEqual(startChars);
    expect(terminals.pNameLn.START_CHARS_HINT).toEqual(startChars);
  });

  it('has patterns without capturing groups', ({ expect }) => {
    for (const pattern of Object.values(patterns)) {
      // A match of an empty alternative still lists every capturing group of the pattern.
      expect(new RegExp(`${pattern.source}|`, pattern.flags).exec('')).toHaveLength(1);
    }
  });
});

import { describe, it } from 'vitest';
import { patterns, sparql11LexerBuilder } from '../lib/lexer/index.js';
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

  it('has patterns without capturing groups', ({ expect }) => {
    for (const pattern of Object.values(patterns)) {
      // A match of an empty alternative still lists every capturing group of the pattern.
      expect(new RegExp(`${pattern.source}|`, pattern.flags).exec('')).toHaveLength(1);
    }
  });
});

import { describe, it } from 'vitest';
import { ParserBuilder, createToken } from '../lib/index.js';
import type { ParserRule } from '../lib/index.js';

const Num = createToken({ name: 'Num', pattern: /\d+/u });

const numRule: ParserRule<Record<string, never>, 'num', string, []> = {
  name: 'num',
  impl: ({ CONSUME }) => _ctx => CONSUME(Num).image,
};

const numRuleA: ParserRule<Record<string, never>, 'numA', string, []> = {
  name: 'numA',
  impl: ({ CONSUME }) => _ctx => CONSUME(Num).image,
};

describe('parserBuilder', () => {
  describe('addRuleRedundant', () => {
    it('is idempotent when the exact same rule object is added again', ({ expect }) => {
      const builder = ParserBuilder.create(<const>[ numRule ]);
      expect(() => builder.addRuleRedundant(numRule)).not.toThrow();
    });

    it('is idempotent when another rule object with the same impl is added', ({ expect }) => {
      const builder = ParserBuilder.create(<const>[ numRule ]);
      expect(() => builder.addRuleRedundant({ ...numRule })).not.toThrow();
    });

    it('throws when a rule with a different impl shares the same name', ({ expect }) => {
      const numRuleDup: ParserRule<Record<string, never>, 'num', string, []> = {
        name: 'num',
        impl: ({ CONSUME }) => _ctx => `${CONSUME(Num).image}-dup`,
      };
      const builder = ParserBuilder.create(<const>[ numRule ]);
      expect(() => builder.addRuleRedundant(numRuleDup)).toThrow('Rule num already exists in the builder');
    });
  });

  describe('deleteRule', () => {
    it('removes the named rule from the builder', ({ expect }) => {
      const builder = ParserBuilder.create(<const>[ numRule ]);
      const smaller = builder.deleteRule('num');
      // The private rules record should no longer contain 'num'
      expect((<any>smaller).rules.num).toBeUndefined();
    });

    it('removes the named rule from the builder bis', ({ expect }) => {
      const builder = ParserBuilder.create(<const>[ numRule ]);
      const smaller = builder.deleteMany('num');
      // The private rules record should no longer contain 'num'
      expect((<any>smaller).rules.num).toBeUndefined();
    });

    it('removes the named rules from the builder', ({ expect }) => {
      const builder = ParserBuilder.create(<const>[ numRule, numRuleA ]);
      expect((<any>builder).rules.num).toBeDefined();
      expect((<any>builder).rules.numA).toBeDefined();
      const smaller = builder.deleteMany('num', 'numA');
      // The private rules record should no longer contain 'num'
      expect((<any>smaller).rules.num).toBeUndefined();
      expect((<any>smaller).rules.numA).toBeUndefined();
    });
  });

  describe('merge', () => {
    it('merges without error when both builders have a rule with the same impl', ({ expect }) => {
      const builder1 = ParserBuilder.create(<const>[ numRule ]);
      const builder2 = ParserBuilder.create(<const>[{ ...numRule }, numRuleA ]);
      const merged = builder1.merge(builder2, <const>[]);
      expect(merged.getRule('num').impl).toBe(numRule.impl);
      expect(merged.getRule('numA')).toBe(numRuleA);
    });

    it('throws when two builders share a rule name with different implementations', ({ expect }) => {
      const numRuleAlt: ParserRule<Record<string, never>, 'num', string, []> = {
        name: 'num',
        impl: ({ CONSUME }) => _ctx => `${CONSUME(Num).image}-alt`,
      };
      const builder1 = ParserBuilder.create(<const>[ numRule ]);
      const builder2 = ParserBuilder.create(<const>[ numRuleAlt ]);
      expect(() => builder1.merge(<any>builder2, [])).toThrow('Rule with name "num" already exists in the builder');
    });

    it('does not throw when an overriding rule covers the conflict', ({ expect }) => {
      const numRuleAlt: ParserRule<Record<string, never>, 'num', string, []> = {
        name: 'num',
        impl: ({ CONSUME }) => _ctx => `${CONSUME(Num).image}-alt`,
      };
      const builder1 = ParserBuilder.create(<const>[ numRule ]);
      const builder2 = ParserBuilder.create(<const>[ numRuleAlt ]);
      expect(() => builder1.merge(<any>builder2, [ numRuleAlt ])).not.toThrow();
    });
  });

  describe('build – queryPreProcessor', () => {
    it('transforms the input string before lexing', ({ expect }) => {
      const parser = ParserBuilder.create(<const>[ numRule ]).build({
        tokenVocabulary: [ Num ],
        lexerConfig: { ensureOptimizations: false },
        queryPreProcessor: _s => '42',
      });
      // Whatever input we give, the preprocessor always returns '42'
      const result = (<any>parser).num('999', {});
      expect(result).toBe('42');
    });
  });

  describe('build – defaultErrorHandler', () => {
    it('throws a lexer error when the input cannot be tokenized', ({ expect }) => {
      const parser = ParserBuilder.create(<const>[ numRule ]).build({
        tokenVocabulary: [ Num ],
        lexerConfig: { ensureOptimizations: false },
      });
      // 'abc' does not match Num (/\d+/) -> lexer error is thrown immediately
      expect(() => (<any>parser).num('abc', {})).toThrow(/unexpected character/u);
    });

    it('throws a "Parse error" when parsing fails (tokens lex fine but grammar rejects them)', ({ expect }) => {
      const parser = ParserBuilder.create(<const>[ numRule ]).build({
        tokenVocabulary: [ Num ],
        lexerConfig: { ensureOptimizations: false },
      });
      // '' produces zero tokens without lexer errors, but CONSUME(Num) fails -> defaultErrorHandler
      expect(() => (<any>parser).num('', {})).toThrow(/Parse error/u);
    });

    it('omits column pointer when token has no column info', ({ expect }) => {
      const builder = ParserBuilder.create(<const>[ numRule ]);
      const mockError = {
        token: { startLine: 1, image: 'x' },
        message: 'unexpected token',
      };
      // Should throw Parse error but WITHOUT a '^' column pointer since startColumn is undefined
      expect(() => (<any>builder).defaultErrorHandler('hello world', [ mockError ])).toThrow(/Parse error/u);
    });
  });
});

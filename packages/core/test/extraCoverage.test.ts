import { describe, it } from 'vitest';
import { createToken, GeneratorBuilder, ParserBuilder } from '../lib/index.js';
import type { GeneratorRule, ParserRule } from '../lib/index.js';

type GenerateContext = { origSource: string };

describe('dynamicGenerator newLine with existing newline in buffer', () => {
  it('adjusts indentation when buffer already ends with a bare newline', ({ expect }) => {
    const rule: GeneratorRule<GenerateContext, 'myRule', { val: string }, []> = {
      name: 'myRule',
      gImpl: ({ PRINT, NEW_LINE }) => (ast: { val: string }) => {
        PRINT(ast.val);
        NEW_LINE();
        PRINT('\n');
        NEW_LINE();
      },
    };
    const gen = GeneratorBuilder.create(<const>[ rule ]).build();
    const result = gen.myRule({ val: 'test' }, { origSource: '' });
    expect(result).toBe('test\n\n');
  });
});

describe('dynamicGenerator ENSURE', () => {
  it('adds nothing when the output already ends with the string', ({ expect }) => {
    const rule: GeneratorRule<GenerateContext, 'myRule', { val: string }, []> = {
      name: 'myRule',
      gImpl: ({ PRINT, ENSURE }) => (ast: { val: string }) => {
        PRINT(' ');
        ENSURE(' ');
        PRINT(ast.val);
      },
    };
    const gen = GeneratorBuilder.create(<const>[ rule ]).build();
    const result = gen.myRule({ val: 'test' }, { origSource: '' });
    expect(result).toBe(' test');
  });

  it('adds nothing when the output already ends with the string over several prints', ({ expect }) => {
    const rule: GeneratorRule<GenerateContext, 'myRule', { val: string }, []> = {
      name: 'myRule',
      gImpl: ({ PRINT, ENSURE }) => (ast: { val: string }) => {
        PRINT('a');
        PRINT('b');
        ENSURE('ab');
        PRINT(ast.val);
      },
    };
    const gen = GeneratorBuilder.create(<const>[ rule ]).build();
    expect(gen.myRule({ val: 'test' }, { origSource: '' })).toBe('abtest');
  });

  it('adds nothing when the next print starts with the string', ({ expect }) => {
    const rule: GeneratorRule<GenerateContext, 'myRule', { val: string }, []> = {
      name: 'myRule',
      gImpl: ({ PRINT, ENSURE }) => (ast: { val: string }) => {
        ENSURE(' ');
        PRINT(` ${ast.val}`);
      },
    };
    const gen = GeneratorBuilder.create(<const>[ rule ]).build();
    const result = gen.myRule({ val: 'test' }, { origSource: '' });
    expect(result).toBe(' test');
  });
});

describe('dynamicGenerator ENSURE_EITHER', () => {
  it('adds nothing when the output already ends with one of the alternatives', ({ expect }) => {
    const rule: GeneratorRule<GenerateContext, 'myRule', { val: string }, []> = {
      name: 'myRule',
      gImpl: ({ PRINT, ENSURE_EITHER }) => (ast: { val: string }) => {
        PRINT('a\n');
        ENSURE_EITHER(' ', '\n');
        PRINT(ast.val);
      },
    };
    const gen = GeneratorBuilder.create(<const>[ rule ]).build();
    expect(gen.myRule({ val: 'test' }, { origSource: '' })).toBe('a\ntest');
  });

  it('adds nothing when the next print starts with one of the alternatives', ({ expect }) => {
    const rule: GeneratorRule<GenerateContext, 'myRule', { val: string }, []> = {
      name: 'myRule',
      gImpl: ({ PRINT, ENSURE_EITHER }) => (ast: { val: string }) => {
        PRINT('a');
        ENSURE_EITHER(' ', '\n');
        PRINT(`\n${ast.val}`);
      },
    };
    const gen = GeneratorBuilder.create(<const>[ rule ]).build();
    expect(gen.myRule({ val: 'test' }, { origSource: '' })).toBe('a\ntest');
  });
});

describe('dynamicGenerator SUBRULE with multiple arguments', () => {
  it('passes every extra argument to the called rule', ({ expect }) => {
    const callee: GeneratorRule<GenerateContext, 'callee', { val: string }, [string, string]> = {
      name: 'callee',
      gImpl: ({ PRINT }) => (ast, _context, first, second) => {
        PRINT(ast.val, first, second);
      },
    };
    const caller: GeneratorRule<GenerateContext, 'caller', { val: string }, []> = {
      name: 'caller',
      gImpl: ({ SUBRULE }) => (ast) => {
        SUBRULE(callee, ast, '1', '2');
      },
    };
    const gen = GeneratorBuilder.create(<const>[ caller, callee ]).build();
    expect(gen.caller({ val: 'x' }, { origSource: '' })).toBe('x12');
  });
});

describe('parserBuilder.ts', () => {
  it('builds error without column indicator when token has no column info', ({ expect }) => {
    const Num = createToken({ name: 'Num', pattern: /\d+/u });
    const Word = createToken({ name: 'Word', pattern: /[a-z]+/u });
    const numOnlyRule: ParserRule<Record<string, never>, 'numOnly', string, []> = {
      name: 'numOnly',
      impl: ({ CONSUME }) => _ctx => CONSUME(Num).image,
    };
    const parser = ParserBuilder.create(<const>[ numOnlyRule ]).build({
      tokenVocabulary: [ Num, Word ],
      lexerConfig: { ensureOptimizations: false, positionTracking: 'onlyOffset' },
    });
    // 'hello' lexes as Word; parser expects Num -> parse error
    // With onlyOffset tracking, token has startLine but not startColumn
    expect(() => (<any>parser).numOnly('hello', {})).toThrow(/Parse error/u);
  });
});

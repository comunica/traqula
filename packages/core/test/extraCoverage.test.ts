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

describe('dynamicGenerator ENSURE already-ends-with and willPrint-starts-with', () => {
  it('skips ensure when buffer already ends with the desired string', ({ expect }) => {
    const rule: GeneratorRule<GenerateContext, 'myRule', { val: string }, []> = {
      name: 'myRule',
      gImpl: ({ PRINT, ENSURE }) => (ast: { val: string }) => {
        // Buffer ends with ' '
        PRINT(' ');
        // Already ends with ' ' -> if block is SKIPPED
        ENSURE(' ');
        PRINT(ast.val);
      },
    };
    const gen = GeneratorBuilder.create(<const>[ rule ]).build();
    const result = gen.myRule({ val: 'test' }, { origSource: '' });
    expect(result).toBe(' test');
  });

  it('skips ensure when the output ends with the desired string spread over several prints', ({ expect }) => {
    const rule: GeneratorRule<GenerateContext, 'myRule', { val: string }, []> = {
      name: 'myRule',
      gImpl: ({ PRINT, ENSURE }) => (ast: { val: string }) => {
        PRINT('a');
        PRINT('b');
        // Already ends with 'ab', over two prints -> nothing is registered
        ENSURE('ab');
        PRINT(ast.val);
      },
    };
    const gen = GeneratorBuilder.create(<const>[ rule ]).build();
    expect(gen.myRule({ val: 'test' }, { origSource: '' })).toBe('abtest');
  });

  it('skips pushing when willPrint starts with ensured string (line 174 false branch)', ({ expect }) => {
    const rule: GeneratorRule<GenerateContext, 'myRule', { val: string }, []> = {
      name: 'myRule',
      gImpl: ({ PRINT, ENSURE }) => (ast: { val: string }) => {
        // Register to ensure a space before next PRINT
        ENSURE(' ');
        // WillPrint starts with ' ' -> skip pushing space
        PRINT(` ${ast.val}`);
      },
    };
    const gen = GeneratorBuilder.create(<const>[ rule ]).build();
    const result = gen.myRule({ val: 'test' }, { origSource: '' });
    expect(result).toBe(' test');
  });
});

describe('dynamicGenerator ENSURE_EITHER already-ends-with and willPrint-starts-with', () => {
  it('skips ensure when buffer already ends with one of the alternatives', ({ expect }) => {
    const rule: GeneratorRule<GenerateContext, 'myRule', { val: string }, []> = {
      name: 'myRule',
      gImpl: ({ PRINT, ENSURE_EITHER }) => (ast: { val: string }) => {
        PRINT('a\n');
        // Already ends with '\n' -> nothing is registered
        ENSURE_EITHER(' ', '\n');
        PRINT(ast.val);
      },
    };
    const gen = GeneratorBuilder.create(<const>[ rule ]).build();
    expect(gen.myRule({ val: 'test' }, { origSource: '' })).toBe('a\ntest');
  });

  it('skips pushing when willPrint starts with one of the alternatives', ({ expect }) => {
    const rule: GeneratorRule<GenerateContext, 'myRule', { val: string }, []> = {
      name: 'myRule',
      gImpl: ({ PRINT, ENSURE_EITHER }) => (ast: { val: string }) => {
        PRINT('a');
        ENSURE_EITHER(' ', '\n');
        // WillPrint starts with '\n' -> skip pushing space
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

# Traqula Rules SPARQL 1.2 package

[![npm version](https://badge.fury.io/js/@traqula%2Frules-sparql-1-2.svg)](https://www.npmjs.com/package/@traqula/rules-sparql-1-2)

Traqula rules SPARQL 1.2 contains additional grammar rules, tokens, and AST types required for creating a parser for [SPARQL 1.2](https://www.w3.org/TR/sparql12-query/#grammar), extending the [SPARQL 1.1 rules](../rules-sparql-1-1).

The AST types, `AstFactory`, `AstTransformer`, validators and utilities live in [`@traqula/ast-sparql-1-2`](../ast-sparql-1-2),
and the generate code of the grammar rules lives in [`@traqula/generator-rules-sparql-1-2`](../generator-rules-sparql-1-2).
Neither depends on [Chevrotain](https://chevrotain.io/docs/). This package re-exports the first and uses the second in its grammar rules.
Import from them when you do not parse, so you do not load Chevrotain.

## Installation

```bash
npm install @traqula/rules-sparql-1-2
```

or

```bash
yarn add @traqula/rules-sparql-1-2
```

> [!note]
> Minor versions keep the name, signature and behavior of this package's rules,
> but can add rules or change how existing rules are implemented, such as which rules they call.
> This only affects projects that patch, delete or individually register rules.
> See [versioning](https://github.com/comunica/traqula#versioning).

## What's added over SPARQL 1.1

This package adds grammar, lexer, and AST type definitions for SPARQL 1.2 features including:

- **Reified triples** (`<<...>>` syntax) and triple terms
- **Annotations** on triples
- **VERSION declaration** (`VERSION 1.2`)
- Updated expression, pattern, and term types

## Exports

| Export | Description |
|--------|-------------|
| `gram.*` | SPARQL 1.2 grammar rule patches and additions |
| `lex.*` | SPARQL 1.2 lexer tokens and `sparql12LexerBuilder` |
| `AstFactory` | Extended factory supporting SPARQL 1.2 AST nodes |
| `Sparql12types` | TypeScript types for all SPARQL 1.2 AST nodes |
| `completeParseContext`, `copyParseContext` | Context helpers (SPARQL 1.2 version) |
| `validators` | SPARQL 1.2 specific validation functions |

## Usage

This package is primarily used by engine packages. For end-user parsing and generation, use [`@traqula/parser-sparql-1-2`](../../engines/parser-sparql-1-2) and [`@traqula/generator-sparql-1-2`](../../engines/generator-sparql-1-2).

For guidance on extending the grammar, see the [guidelines for dependent projects](../../docs/guidelines.md).

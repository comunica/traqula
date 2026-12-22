# Traqula AST SPARQL 1.2

[![npm version](https://badge.fury.io/js/@traqula%2Fast-sparql-1-2.svg)](https://www.npmjs.com/package/@traqula/ast-sparql-1-2)

Traqula AST SPARQL 1.2 contains the AST of [SPARQL 1.2](https://www.w3.org/TR/sparql12-query/#grammar),
extending [`@traqula/ast-sparql-1-1`](../ast-sparql-1-1).
[`@traqula/rules-sparql-1-2`](../rules-sparql-1-2) re-exports this package.

## Installation

```bash
npm install @traqula/ast-sparql-1-2
```

or

```bash
yarn add @traqula/ast-sparql-1-2
```

## Exports

| Export | Description |
|--------|-------------|
| `AstFactory` | Factory for creating SPARQL 1.2 AST nodes |
| `AstTransformer` | Type-safe AST visitor/transformer |
| `completeParseContext` | Helper to fill in default parse context values |
| `completeGeneratorContext` | Helper to fill in default generator context values |
| `copyParseContext` | Helper to shallow-copy a parse context |
| `validation` | Validators of the SPARQL 1.2 AST |
| Types | TypeScript types for all SPARQL 1.2 AST nodes |

## Usage

Import from this package instead of `@traqula/rules-sparql-1-2` when you do not need the grammar rules or lexer:

```typescript
import { AstFactory, AstTransformer } from '@traqula/ast-sparql-1-2';
```

See [AST structure](../../docs/usage/AST-structure.md) for documentation of the AST and its transformers.

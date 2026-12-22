# Traqula AST SPARQL 1.1

[![npm version](https://badge.fury.io/js/@traqula%2Fast-sparql-1-1.svg)](https://www.npmjs.com/package/@traqula/ast-sparql-1-1)

Traqula AST SPARQL 1.1 contains the AST of [SPARQL 1.1](https://www.w3.org/TR/sparql11-query/#grammar):
its types, factory, transformer, validators and utilities.
[`@traqula/rules-sparql-1-1`](../rules-sparql-1-1) re-exports this package.

## Installation

```bash
npm install @traqula/ast-sparql-1-1
```

or

```bash
yarn add @traqula/ast-sparql-1-1
```

## Exports

| Export | Description |
|--------|-------------|
| `AstFactory` | Factory for creating SPARQL 1.1 AST nodes |
| `AstTransformer` | Type-safe AST visitor/transformer |
| `completeParseContext` | Helper to fill in default parse context values |
| `completeGeneratorContext` | Helper to fill in default generator context values |
| `copyParseContext` | Helper to shallow-copy a parse context |
| `sparqlCodepointEscape` | SPARQL codepoint escape preprocessor |
| `validation` | Validators of the SPARQL 1.1 AST |
| `CommonIRIs` | Enum of commonly used IRI constants (XSD, RDF) |
| Types | TypeScript types for all SPARQL 1.1 AST nodes |

## Usage

Import from this package instead of `@traqula/rules-sparql-1-1` when you do not need the grammar rules or lexer:

```typescript
import { AstFactory, AstTransformer } from '@traqula/ast-sparql-1-1';
```

See [AST structure](../../docs/usage/AST-structure.md) for documentation of the AST and its transformers.

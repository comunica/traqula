# Traqula generator rules SPARQL 1.1

[![npm version](https://badge.fury.io/js/@traqula%2Fgenerator-rules-sparql-1-1.svg)](https://www.npmjs.com/package/@traqula/generator-rules-sparql-1-1)

Traqula generator rules SPARQL 1.1 contains the generator rules of [SPARQL 1.1](https://www.w3.org/TR/sparql11-query/#grammar):
the code that turns a SPARQL 1.1 AST into a query string.
It does not depend on [Chevrotain](https://chevrotain.io/docs/).

The grammar rules of [`@traqula/rules-sparql-1-1`](../rules-sparql-1-1) hold both the parse code and this generate code,
so you only need this package to generate without loading the parser.

## Installation

```bash
npm install @traqula/generator-rules-sparql-1-1
```

or

```bash
yarn add @traqula/generator-rules-sparql-1-1
```

> [!note]
> Minor versions keep the name, signature and behavior of this package's rules,
> but can add rules or change how existing rules are implemented, such as which rules they call.
> This only affects projects that patch, delete or individually register rules.
> See [versioning](https://github.com/comunica/traqula#versioning).

## Exports

| Export | Description |
|--------|-------------|
| `gram.*` | Generator rules for SPARQL 1.1, named like the grammar rules of `@traqula/rules-sparql-1-1` |

## Usage

For end-user generation, use the engine package [`@traqula/generator-sparql-1-1`](../../engines/generator-sparql-1-1).
To build your own generator, see [create a generator](../../docs/modifications/create-generator.md).

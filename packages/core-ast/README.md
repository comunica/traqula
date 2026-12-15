# Traqula core AST

[![npm version](https://badge.fury.io/js/@traqula%2Fcore-ast.svg)](https://www.npmjs.com/package/@traqula/core-ast)

Traqula core AST contains the parts of [Traqula core](../core) that do not need [Chevrotain](https://chevrotain.io/docs/):
the generic AST types, the `AstCoreFactory`, the transformers and visitors, the [generator builder](./lib/generator-builder/generatorBuilder.ts) and the [indirection builder](./lib/indirection-builder/IndirBuilder.ts).

Use this package when you only work with ASTs, transform them, or generate strings from them,
so that you do not load the parser and its Chevrotain dependency.
[`@traqula/core`](../core) re-exports everything in this package and adds the lexer and parser builders.

## Installation

```bash
npm install @traqula/core-ast
```

or

```bash
yarn add @traqula/core-ast
```

## Usage

Import from this package instead of `@traqula/core` when you do not need the lexer or parser builders:

```typescript
import { TransformerSubTyped, IndirBuilder, GeneratorBuilder } from '@traqula/core-ast';
```

See the [core package](../core) for documentation of the builders and transformers.

# Traqula core AST

[![npm version](https://badge.fury.io/js/@traqula%2Fcore-ast.svg)](https://www.npmjs.com/package/@traqula/core-ast)

Traqula core AST contains the generic AST types, the `AstCoreFactory`, the transformers and visitors,
the [generator builder](./lib/generator-builder/generatorBuilder.ts) and the [indirection builder](./lib/indirection-builder/IndirBuilder.ts).
[`@traqula/core`](../core) re-exports this package and adds the lexer and parser builders.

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

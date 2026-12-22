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

> [!note]
> The API of the builders and transformers in this package only breaks in major versions.
> In minor versions, the Traqula packages that ship rules for these builders keep the name, signature and behavior of their rules,
> but can add rules or change how existing rules are implemented, such as which rules they call.
> This only affects projects that patch, delete or individually register rules.
> See [versioning](https://github.com/comunica/traqula#versioning).

## Usage

Import from this package instead of `@traqula/core` when you do not need the lexer or parser builders:

```typescript
import { TransformerSubTyped, IndirBuilder, GeneratorBuilder } from '@traqula/core-ast';
```

See [create a generator](../../docs/modifications/create-generator.md) for documentation of the generator builder,
[create a transformer](../../docs/modifications/create-transformer.md) for the indirection builder,
and [AST structure](../../docs/usage/AST-structure.md) for the transformers.

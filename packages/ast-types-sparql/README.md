# Traqula AST types SPARQL

[![npm version](https://badge.fury.io/js/@traqula%2Fast-types-sparql.svg)](https://www.npmjs.com/package/@traqula/ast-types-sparql)

Traqula AST types SPARQL contains the TypeScript types of the [SPARQL 1.1](https://www.w3.org/TR/sparql11-query/#grammar)
and [SPARQL 1.2](https://www.w3.org/TR/sparql12-query/#grammar) AST.
[`@traqula/ast-sparql-1-1`](../ast-sparql-1-1) and [`@traqula/ast-sparql-1-2`](../ast-sparql-1-2) re-export the types of their version.

## Installation

```bash
npm install @traqula/ast-types-sparql
```

or

```bash
yarn add @traqula/ast-types-sparql
```

## Usage

Import the types of one version from its subpath, or both through the namespaces of the package root:

```typescript
import type { Query } from '@traqula/ast-types-sparql/sparql-1-2';
import type { Sparql11, Sparql12 } from '@traqula/ast-types-sparql';
```

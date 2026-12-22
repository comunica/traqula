# Traqula algebra types SPARQL

[![npm version](https://badge.fury.io/js/@traqula%2Falgebra-types-sparql.svg)](https://www.npmjs.com/package/@traqula/algebra-types-sparql)

Traqula algebra types SPARQL contains the types of the [SPARQL algebra](https://www.w3.org/TR/sparql11-query/#sparqlAlgebra)
for SPARQL 1.1 and SPARQL 1.2, and the `Types` and `ExpressionTypes` enums that identify its operations.
[`@traqula/algebra-transformations-1-1`](../algebra-transformations-1-1) and [`@traqula/algebra-transformations-1-2`](../algebra-transformations-1-2) re-export the types of their version.

## Installation

```bash
npm install @traqula/algebra-types-sparql
```

or

```bash
yarn add @traqula/algebra-types-sparql
```

## Usage

Import the algebra of one version from its subpath, or both through the namespaces of the package root:

```typescript
import { Types, type Operation } from '@traqula/algebra-types-sparql/sparql-1-2';
import { Sparql11, Sparql12 } from '@traqula/algebra-types-sparql';
```

import type * as RDF from '@rdfjs/types';
import { toAlgebra11Builder } from '@traqula/algebra-sparql-1-1';
import type {
  accumulateGroupGraphPattern,
  Algebra,
  Algebra as A,
  ContextConfigs,
  findAllVariables,
  generateFreshVar,
  queryVariables,
  mapAggregate,
  recurseGraph,
  registerContextDefinitions,
  simplifiedJoin,
  simplifyPath,
  translateAggregates,
  translateBasicGraphPattern,
  translateBgp,
  translateBlankNodesToVariables,
  translateBoundAggregate,
  translateDatasetClause,
  translateExpression,
  translateGraphPattern,
  translateGraphRef,
  translateGraphRefDefSpec,
  translateGraphRefSpecific,
  translateInlineData,
  translateInsertDelete,
  translateNamed,
  translatePath,
  translatePathPredicate,
  translateQuad,
  translateQuery,
  translateQueryBody,
  translateSingleUpdate,
  translateTerm,
  translateTripleCollection,
  translateTripleNesting,
  translateUpdate,
  translateUpdateGraphLoad,
  translateUpdateTriplesBlock,
} from '@traqula/algebra-transformations-1-1';
import type { AlgebraContext, FlattenedTriple, MapAggregateType } from '@traqula/algebra-transformations-1-2';
import {
  createAlgebraContext,
  inScopeVariables,
  translateTerm12,
  translateTripleCollection12,
  translateTripleNesting12,
} from '@traqula/algebra-transformations-1-2';
import type * as T12 from '@traqula/ast-sparql-1-2';
import { IndirBuilder } from '@traqula/core-ast';

/**
 * Pre-configured {@link IndirBuilder} for translating SPARQL 1.2 AST to SPARQL Algebra.
 * Extends the SPARQL 1.1 algebra builder with SPARQL 1.2 specific transformations
 * (e.g. triple terms, reified triples).
 * Use {@link IndirBuilder.create IndirBuilder.create(toAlgebra12Builder)} to extend it.
 */
export const toAlgebra12Builder = IndirBuilder
  .create(toAlgebra11Builder)
  .widenContext<AlgebraContext>()
  .patchRule(translateTerm12)
  .patchRule(translateTripleCollection12)
  .patchRule(translateTripleNesting12)
  .patchRule(inScopeVariables)
  .typePatch<{
    // Aggregate
    [translateAggregates.name]: [A.Operation, [T12.Query, A.Operation]];
    [mapAggregate.name]: [MapAggregateType, [MapAggregateType, Record<string, T12.ExpressionAggregate>]];
    [translateBoundAggregate.name]: [A.BoundAggregate, [T12.ExpressionAggregate, RDF.Variable]];
    // General
    [translateNamed.name]: [RDF.NamedNode, [T12.TermIri]];
    [translateTerm.name]: [RDF.Term, [T12.Term]];
    [registerContextDefinitions.name]: [void, [T12.ContextDefinition[]]];
    [translateInlineData.name]: [A.Values, [T12.PatternValues]];
    [translateDatasetClause.name]: [{ default: RDF.NamedNode[]; named: RDF.NamedNode[] }, [T12.DatasetClauses]];
    [translateBlankNodesToVariables.name]: [A.Operation, [A.Operation]];
    [findAllVariables.name]: [void, [object]];
    [inScopeVariables.name]: [
      Set<string>,
      [T12.SparqlQuery | T12.TripleNesting | T12.TripleCollection | T12.Path | T12.Term],
    ];
    [generateFreshVar.name]: [RDF.Variable, []];
    [queryVariables.name]: [Set<string>, []];
    // Path
    [translatePath.name]: [(A.Path | A.Pattern)[], [FlattenedTriple & { predicate: T12.PathPure }]];
    [translatePathPredicate.name]: [A.PropertyPathSymbol, [RDF.NamedNode | T12.Path]];
    [simplifyPath.name]: [(Algebra.Pattern | Algebra.Path)[], [RDF.Term, A.PropertyPathSymbol, RDF.Term]];
    // Patterns
    [translateExpression.name]: [A.Expression, [T12.Expression | T12.Wildcard]];
    [translateGraphPattern.name]: [A.Operation, [T12.Pattern]];
    [translateBgp.name]: [A.Operation, [T12.PatternBgp]];
    [accumulateGroupGraphPattern.name]: [A.Operation, [A.Operation, T12.Pattern]];
    [simplifiedJoin.name]: [A.Operation, [A.Operation, A.Operation]];
    // TripleAndQuad
    [translateTripleCollection.name]: [void, [T12.TripleCollection, FlattenedTriple[]]];
    [translateBasicGraphPattern.name]: [void, [T12.BasicGraphPattern, FlattenedTriple[]]];
    [translateTripleNesting.name]: [void, [T12.TripleNesting, FlattenedTriple[]]];
    [recurseGraph.name]: [A.Operation, [A.Operation, RDF.Term, RDF.Variable | undefined]];
    [translateQuad.name]: [A.Pattern, [FlattenedTriple]];
    // Updates
    [translateUpdate.name]: [A.Operation, [T12.Update]];
    [translateSingleUpdate.name]: [A.Update, [T12.UpdateOperation]];
    [translateInsertDelete.name]: [
      A.Operation,
      [T12.UpdateOperationInsertData | T12.UpdateOperationDeleteData
        | T12.UpdateOperationDeleteWhere | T12.UpdateOperationModify],
    ];
    [translateUpdateTriplesBlock.name]: [A.Pattern, [T12.PatternBgp | T12.GraphQuads, RDF.NamedNode | undefined]];
    [translateGraphRefSpecific.name]: [RDF.NamedNode, [T12.GraphRefSpecific]];
    [translateGraphRefDefSpec.name]: [RDF.NamedNode | 'DEFAULT', [T12.GraphRefSpecific | T12.GraphRefDefault]];
    [translateGraphRef.name]: ['DEFAULT' | 'NAMED' | 'ALL' | RDF.NamedNode, [T12.GraphRef]];
    [translateUpdateGraphLoad.name]: [A.Load, [T12.UpdateOperationLoad]];
    // ToAlgebra
    [translateQuery.name]: [A.Operation, [T12.SparqlQuery, boolean | undefined, boolean | undefined]];
    [translateQueryBody.name]: [A.Operation, [T12.Query]];
  }>();

const toAlgebra12Transformer = toAlgebra12Builder.build();

/**
 * Translates the given SPARQL query to SPARQL Algebra.
 * @param query - sparql 1.2 AST generated by Traqula
 * @param options - Optional options object. Current options:
 * @param options.dataFactory - The Datafactory used to generate terms. Default @rdfjs/data-model.
 * @param options.quads - Deprecated, see {@link ContextConfigs.quads}.
 *        Boolean indicating whether triples should be converted to Quads
 *        (consuming the GRAPH statements). Default false.
 *        The DELETE and INSERT templates of updates are always converted to quads.
 * @param options.prefixes - Pre-defined prefixes for the given query. Default empty.
 * @param options.baseIRI - Base IRI that should be used for the query.
 *        Default undefined (throws error if required).
 * @param options.blankToVariable - translate all blank nodes into variables
 * @returns Operation
 */
export function toAlgebra(query: T12.SparqlQuery, options: ContextConfigs = {}): A.Operation {
  const c = createAlgebraContext(options);
  return toAlgebra12Transformer.translateQuery(c, query, options.quads, options.blankToVariable);
}

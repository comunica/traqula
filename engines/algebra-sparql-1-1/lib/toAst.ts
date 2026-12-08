import type {
  Algebra,
  TransformerConfigs,
} from '@traqula/algebra-transformations-1-1';
import {
  registerProjection,
  findAlgGroupBelow,
  collectAlgVariables,
  collectAlgAggregatesReadByExists,
  isAlgHavingCondition,
  resetContext,
  translateAlgAggregateExpression,
  translateAlgAnyExpression,
  translateAlgExpressionOrOrdering,
  translateAlgExpressionOrWild,
  translateAlgPattern,
  translateAlgOrderBy,
  translateAlgPureExpression,
  translateAlgReduced,
  translateAlgPathComponent,
  translateAlgAlt,
  translateAlgInv,
  translateAlgZeroOrMorePath,
  translateAlgSeq,
  translateAlgPatternIntoGroup,
  translateAlgInOwnSubquery,
  translateAlgModifiedQuery,
  translateAlgSinglePattern,
  translateAlgPatternNew,
  translateAlgPath,
  translateAlgBgp,
  translateAlgJoin,
  translateAlgGroup,
  operationAlgInputAsPatternList,
  translateAlgService,
  translateAlgLeftJoin,
  translateAlgNamedExpression,
  translateAlgPureOperatorExpression,
  translateAlgExistenceExpression,
  translateAlgWildcardExpression,

  translateAlgExtend,
  translateAlgTerm,

  translateAlgNps,
  translateAlgBoundAggregate,
  translateAlgFrom,

  translateAlgGraph,

  translateAlgSlice,
  translateAlgValues,
  translateAlgUnion,
  translateAlgMinus,
  translateAlgOperatorExpression,
  translateAlgDatasetClauses,
  translateAlgDistinct,

  translateAlgZeroOrOnePath,
  translateAlgOneOrMorePath,
  translateAlgLink,
  translateAlgFilter,
  algWrapInPatternGroup,
  removeAlgQuads,
  removeAlgQuadsRecursive,
  splitAlgBgpToGraphs,
  algTermMentionsVariable,
  translateAlgConstruct,
  translateAlgProject,
  registerOrderBy,
  registerValues,
  registerVariables,
  putExtensionsInGroup,
  filterReplace,
  translateAlgUpdateOperation,
  translateAlgDeleteInsert,
  translateAlgCompositeUpdate,
  translateAlgLoad,
  translateAlgGraphRef,
  translateAlgClear,
  translateAlgCreate,

  translateAlgDrop,
  translateAlgMove,
  translateAlgCopy,
  translateAlgAdd,
  toUpdate,
  objectContainsVariable,
  cleanupAlgUpdateOperationModify,
  createAstContext,
  convertAlgUpdatePatterns,
  algToSparql,
  registerAlgGroupBy,
  replaceAlgAggregatorVariables,
  findAlgSubqueryCut,
  reorderAlgQueryChain,
  wrapAlgInSubquery,
} from '@traqula/algebra-transformations-1-1';
import { IndirBuilder } from '@traqula/core';
import type { SparqlQuery } from '@traqula/rules-sparql-1-1';

/**
 * Pre-configured {@link IndirBuilder} for translating SPARQL 1.1 Algebra back to SPARQL 1.1 AST.
 * Combines all SPARQL 1.1 algebra-to-AST transformation definitions.
 * Use {@link IndirBuilder.create IndirBuilder.create(toAst11Builder)} to extend it.
 */
export const toAst11Builder = IndirBuilder
  .create(<const> [
    resetContext,
    registerProjection,
    findAlgGroupBelow,
    collectAlgVariables,
    collectAlgAggregatesReadByExists,
    isAlgHavingCondition,
  ])
  .addMany(
    translateAlgPureExpression,
    translateAlgExpressionOrWild,
    translateAlgExpressionOrOrdering,
    translateAlgAnyExpression,
    translateAlgAggregateExpression,
    translateAlgExistenceExpression,
    translateAlgNamedExpression,
    translateAlgPureOperatorExpression,
    translateAlgOperatorExpression,
    translateAlgWildcardExpression,
    // General
    translateAlgTerm,
    translateAlgExtend,
    translateAlgDatasetClauses,
    translateAlgOrderBy,
    translateAlgPattern,
    translateAlgReduced,
    translateAlgDistinct,
    // Path
    translateAlgPathComponent,
    translateAlgAlt,
    translateAlgInv,
    translateAlgLink,
    translateAlgNps,
    translateAlgOneOrMorePath,
    translateAlgSeq,
    translateAlgZeroOrMorePath,
    translateAlgZeroOrOnePath,
  )
  .addMany(
    // Pattern
    translateAlgPatternIntoGroup,
    translateAlgInOwnSubquery,
    translateAlgModifiedQuery,
    translateAlgSinglePattern,
    translateAlgPatternNew,
    translateAlgBoundAggregate,
    translateAlgBgp,
    translateAlgPath,
    translateAlgFrom,
    translateAlgFilter,
    translateAlgGraph,
    translateAlgGroup,
    translateAlgJoin,
    translateAlgLeftJoin,
    translateAlgMinus,
    translateAlgService,
    operationAlgInputAsPatternList,
    translateAlgSlice,
    algWrapInPatternGroup,
    translateAlgUnion,
    translateAlgValues,
    // Quads
    removeAlgQuads,
    removeAlgQuadsRecursive,
    splitAlgBgpToGraphs,
    algTermMentionsVariable,
  )
  .addMany(
    // QueryUnit
    translateAlgConstruct,
    replaceAlgAggregatorVariables,
    reorderAlgQueryChain,
    findAlgSubqueryCut,
    wrapAlgInSubquery,
    translateAlgProject,
    registerAlgGroupBy,
    registerOrderBy,
    registerValues,
    registerVariables,
    putExtensionsInGroup,
    filterReplace,
    objectContainsVariable,
    // UpdateUnit
    translateAlgUpdateOperation,
    toUpdate,
    translateAlgCompositeUpdate,
    translateAlgDeleteInsert,
    cleanupAlgUpdateOperationModify,
    translateAlgLoad,
    translateAlgGraphRef,
    translateAlgClear,
    translateAlgCreate,
    translateAlgDrop,
    translateAlgAdd,
    translateAlgMove,
    translateAlgCopy,
    convertAlgUpdatePatterns,
    // ToAst
    algToSparql,
  );

/**
 * Transform an operation to a SPARQL 1.1 Traqula AST.
 * @param op - the operation to transform.
 * @param options - the transformers the rules traverse with, defaulting to ones that visit all keys.
 * @returns the AST of the operation.
 */
export function toAst(op: Algebra.Operation, options: TransformerConfigs = {}): SparqlQuery {
  const c = createAstContext(options);
  const transformer = toAst11Builder.build();
  return transformer.algToSparql(c, op);
}

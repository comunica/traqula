import type { GeneratorRule, ParserRule, traqulaIndentation, traqulaNewlineAlternative } from '@traqula/core';
import type { AstFactory } from './astFactory.js';
import type { AstTransformer } from './utils.js';

export interface SparqlContext {
  /**
   * Data-factoryMixins to be used when constructing rdf primitives.
   */
  astFactory: AstFactory;
  /**
   * Current scoped prefixes. Used to validate parsed prefixes are known,
   * and to resolve the IRIs of function calls for `namedAggregatorCallback`.
   */
  prefixes: Record<string, string>;
  /**
   * Currently scoped base IRI. Only used to resolve the IRIs of function calls for `namedAggregatorCallback`.
   */
  baseIRI: string | undefined;
  /**
   * Can be used to disable the validation that used variables in a select clause are in scope.
   */
  skipValidation: boolean;
  // TODO(major): make required, like skipValidation. It is optional to not break contexts built without
  //  completeParseContext.
  /**
   * Reject select expressions that use a variable bound by an earlier select expression in a grouped query,
   * like `SELECT (COUNT(?o) AS ?c) (?c + 1 AS ?d) WHERE { ?s ?p ?o }`.
   * In an ungrouped query, this reuse is always allowed:
   * https://www.w3.org/TR/sparql11-query/#selectExpressions
   * > In SELECT expressions, the variable may be used in an expression later in the same SELECT clause
   * In a grouped query, the SPARQL 1.1 text does not allow it,
   * since only aggregates, constants, and GROUP BY variables may be projected:
   * https://www.w3.org/TR/sparql11-query/#aggregateRestrictions
   * SPARQL 1.2 allows it (https://github.com/w3c/sparql-query/pull/380):
   * https://www.w3.org/TR/sparql12-query/#aggregateRestrictions
   * Defaults to false, following SPARQL 1.2 and since the algebra does not really care.
   */
  rejectGroupedSelectAliasReuse?: boolean;
  /**
   * Decides whether the function with the given full IRI is a custom aggregate.
   * Without it, validation assumes any function call might be one.
   * Can be called multiple times per function call.
   */
  namedAggregatorCallback?: (iri: string) => boolean;
  /**
   * Transformer the validations traverse the AST with. Defaults to an {@link AstTransformer}.
   */
  // TODO(major): optional type can become mandatory here.
  astTransformer?: AstTransformer;
  /**
   * Set of queryModes. Primarily used for note 8, 14.
   */
  parseMode: Set<
    'canParseVars' | 'canCreateBlankNodes' | 'inAggregate' | 'canParseAggregate' | 'inGroupGraphPattern' | string
  >;
}

export interface SparqlGeneratorContext {
  astFactory: AstFactory;
  indentInc: number;
  origSource: string;
  [traqulaIndentation]: number;
  [traqulaNewlineAlternative]: string;
}

export type SparqlRule<
  /**
   * Name of grammar rule, should be a strict subtype of string like 'myGrammarRule'.
   */
  NameType extends string = string,
  /**
   * Type that will be returned after a correct parse of this rule.
   * This type will be the return type of calling SUBRULE with this grammar rule.
   */
  ReturnType = unknown,
  GenInputType = ReturnType,
  /**
   * Function arguments that can be given to convey the state of the current parse operation.
   */
  ParamType extends any[] = [],
> = SparqlGrammarRule<NameType, ReturnType, ParamType>
  & SparqlGeneratorRule<NameType, GenInputType, ParamType>;
export type SparqlGeneratorRule<
  /**
   * Name of grammar rule, should be a strict subtype of string like 'myGrammarRule'.
   */
  NameType extends string = string,
  /**
   * Type that will be returned after a correct parse of this rule.
   * This type will be the return type of calling SUBRULE with this grammar rule.
   */
  ReturnType = unknown,
  /**
   * Function arguments that can be given to convey the state of the current parse operation.
   */
  ParamType extends any[] = [],
> = GeneratorRule<SparqlGeneratorContext, NameType, ReturnType, ParamType>;
export type SparqlGrammarRule<
  /**
   * Name of grammar rule, should be a strict subtype of string like 'myGrammarRule'.
   */
  NameType extends string = string,
  /**
   * Type that will be returned after a correct parse of this rule.
   * This type will be the return type of calling SUBRULE with this grammar rule.
   */
  ReturnType = unknown,
  /**
   * Function arguments that can be given to convey the state of the current parse operation.
   */
  ParamType extends any[] = [],
> = ParserRule<SparqlContext, NameType, ReturnType, ParamType>;

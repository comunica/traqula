import { traqulaIndentation, traqulaNewlineAlternative } from '@traqula/core-ast';
import { AstFactory } from './astFactory.js';
import type { SparqlContext, SparqlGeneratorContext } from './sparql12HelperTypes.js';
import { sparql12CodepointEscape } from './utils.js';

/**
 * Create a complete {@link SparqlContext} by filling in default values for any missing fields.
 * @param context - Partial context to complete.
 * @returns A fully populated SparqlContext.
 */
export function completeParseContext(
  context: Partial<SparqlContext>,
): SparqlContext {
  return {
    astFactory: context.astFactory ?? new AstFactory({ tracksSourceLocation: false }),
    baseIRI: context.baseIRI,
    prefixes: Object.assign(Object.create(null), context.prefixes),
    parseMode: context.parseMode ? new Set(context.parseMode) : new Set([ 'canParseVars', 'canCreateBlankNodes' ]),
    skipValidation: context.skipValidation ?? false,
    rejectGroupedSelectAliasReuse: context.rejectGroupedSelectAliasReuse ?? false,
    namedAggregatorCallback: context.namedAggregatorCallback,
    astTransformer: context.astTransformer,
    /**
     * @deprecated since it cannot be used for string decoding.
     */
    codepointEscape: context.codepointEscape ?? sparql12CodepointEscape,
  };
}

/**
 * Create a complete {@link SparqlGeneratorContext} by filling in default values for any missing fields.
 * @param context - Partial generator context to complete.
 * @returns A fully populated SparqlGeneratorContext.
 */
export function completeGeneratorContext(
  context: Partial<SparqlGeneratorContext & { offset?: number }>,
): SparqlGeneratorContext & { offset?: number } {
  return {
    astFactory: context.astFactory ?? new AstFactory(),
    origSource: context.origSource ?? '',
    offset: context.offset,
    indentInc: context.indentInc ?? 2,
    [traqulaIndentation]: context[traqulaIndentation] ?? 0,
    [traqulaNewlineAlternative]: context[traqulaNewlineAlternative] ?? ' ',
  };
}

/**
 * Create a shallow copy of a parse/generator context so that mutations
 * (e.g. adding prefixes during parsing) do not affect the original.
 * @param context - The context to copy.
 * @returns A new context with cloned `prefixes` and `parseMode`.
 */
export function copyParseContext<T extends
Partial<SparqlContext & SparqlGeneratorContext & { origSource: string; offset?: number }>>(
  context: T,
): T {
  return {
    ...context,
    prefixes: Object.assign(Object.create(null), context.prefixes),
    parseMode: new Set(context.parseMode),
  };
}

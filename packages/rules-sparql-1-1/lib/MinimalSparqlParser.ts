import type { Path, SparqlContext, TermIri } from '@traqula/ast-sparql-1-1';
import { completeParseContext, copyParseContext } from '@traqula/ast-sparql-1-1';
import type { Localized } from '@traqula/core-ast';
import { TransformerObject } from '@traqula/core-ast';

interface Parser<ParseRet> {
  queryOrUpdate: (input: string, context: SparqlContext) => ParseRet;
  path: (input: string, context: SparqlContext) => TermIri | Path;
}

/**
 * Base class for SPARQL parsers that provides {@link parse} and {@link parsePath} methods.
 * Engines typically extend this class to create pre-configured parser instances.
 * @typeParam ParseRet - The AST return type (e.g. `SparqlQuery`).
 */
export class MinimalSparqlParser<ParseRet extends Localized> {
  protected readonly defaultContext: SparqlContext;
  protected readonly coreTransformer = new TransformerObject();

  public constructor(protected readonly parser: Parser<ParseRet>, defaultContext: Partial<SparqlContext> = {}) {
    this.defaultContext = completeParseContext(defaultContext);
  }

  /**
   * Parse a query string starting from the
   * [QueryUnit](https://www.w3.org/TR/sparql11-query/#rQueryUnit)
   * or [QueryUpdate](https://www.w3.org/TR/sparql11-query/#rUpdateUnit) rules.
   * @param query
   * @param context
   */
  public parse(query: string, context: Partial<SparqlContext> = {}): ParseRet {
    const ast = this.parser.queryOrUpdate(query, copyParseContext({ ...this.defaultContext, ...context }));
    ast.loc = this.defaultContext.astFactory.sourceLocationInlinedSource(query, ast.loc, 0, Number.MAX_SAFE_INTEGER);
    return ast;
  }

  /**
   * Parse a query string starting from the [Path](https://www.w3.org/TR/sparql11-query/#rPath) grammar rule.
   * @param query
   * @param context
   */
  public parsePath(query: string, context: Partial<SparqlContext> = {}):
    (Path & { prefixes: object }) | TermIri {
    const ast = this.parser.path(query, copyParseContext({ ...this.defaultContext, ...context }));
    ast.loc = this.defaultContext.astFactory.sourceLocationInlinedSource(query, ast.loc, 0, Number.MAX_SAFE_INTEGER);
    if (this.defaultContext.astFactory.isPathPure(ast)) {
      return {
        ...ast,
        prefixes: Object.create(null),
      };
    }
    return ast;
  }
}

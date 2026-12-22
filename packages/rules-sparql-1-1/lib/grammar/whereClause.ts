import type {
  Expression,
  ExpressionFunctionCall,
  Pattern,
  PatternBgp,
  PatternBind,
  PatternFilter,
  PatternGraph,
  PatternGroup,
  PatternMinus,
  PatternOptional,
  PatternService,
  PatternUnion,
  PatternValues,
  SubSelect,
  TermIri,
  TermLiteral,
  TermVariable,
  ValuePatternRow,
} from '@traqula/ast-sparql-1-1';
import type { RuleDefReturn, Wrap } from '@traqula/core';
import { gram as generatorRules } from '@traqula/generator-rules-sparql-1-1';
import * as l from '../lexer/index.js';
import type { SparqlGrammarRule, SparqlRule } from '../sparql11HelperTypes.js';
import { builtInCall } from './builtIn.js';
import { argList, brackettedExpression, expression } from './expression.js';
import { var_, varOrIri } from './general.js';
import { booleanLiteral, iri, numericLiteral, rdfLiteral } from './literals.js';
import { subSelect } from './queryUnit.js';
import { triplesBlock } from './tripleBlock.js';
import { validateFunctionCall, validateGroupGraphPattern, validateGroupGraphPatternSub } from './validation.js';

/**
 * [[17]](https://www.w3.org/TR/sparql11-query/#rWhereClause)
 */
export const whereClause: SparqlRule<'whereClause', Wrap<PatternGroup>> = <const> {
  name: 'whereClause',
  impl: ({ ACTION, SUBRULE, CONSUME, OPTION }) => (C) => {
    const where = OPTION(() => CONSUME(l.where));
    const group = SUBRULE(groupGraphPattern);
    return ACTION(() => C.astFactory.wrap(group, C.astFactory.sourceLocation(where, group)));
  },
  gImpl: generatorRules.whereClause.gImpl,
};

/**
 * Parse modes that decide whether an aggregate is allowed.
 */
const aggregateParseModes = <const> [ 'canParseAggregate', 'inAggregate' ];

/**
 * [[53]](https://www.w3.org/TR/sparql11-query/#rGroupGraphPattern)
 */
export const groupGraphPattern: SparqlRule<'groupGraphPattern', PatternGroup> = <const> {
  name: 'groupGraphPattern',
  impl: ({ ACTION, SUBRULE, CONSUME, OR }) => (C) => {
    const open = CONSUME(l.symbols.LCurly);
    // A nested pattern (e.g. in EXISTS) does not belong to the clause around it, so it cannot contain aggregates.
    const clearedModes = ACTION(() => aggregateParseModes.filter(mode => C.parseMode.delete(mode)));
    // Only the outermost group graph pattern validates, see validateGroupGraphPattern.
    const isOutermost = ACTION(() => !C.parseMode.has('inGroupGraphPattern'));
    ACTION(() => C.parseMode.add('inGroupGraphPattern'));
    const patterns = OR<Pattern[]>([
      { ALT: () => [ SUBRULE(subSelect) ]},
      { ALT: () => SUBRULE(groupGraphPatternSub) },
    ]);
    const close = CONSUME(l.symbols.RCurly);
    ACTION(() => {
      for (const mode of clearedModes) {
        C.parseMode.add(mode);
      }
      if (isOutermost) {
        C.parseMode.delete('inGroupGraphPattern');
      }
    });

    SUBRULE(validateGroupGraphPattern, patterns);

    return ACTION(() => C.astFactory.patternGroup(patterns, C.astFactory.sourceLocation(open, close)));
  },
  gImpl: generatorRules.groupGraphPattern.gImpl,
};

/** Re-export of {@link generatorRules.generatePattern}. */
export const generatePattern = generatorRules.generatePattern;

/**
 * [[54]](https://www.w3.org/TR/sparql11-query/#rGroupGraphPatternSub)
 */
export const groupGraphPatternSub:
SparqlGrammarRule<'groupGraphPatternSub', Pattern[]> = <const> {
  name: 'groupGraphPatternSub',
  impl: ({ SUBRULE, CONSUME, MANY, SUBRULE1, SUBRULE2, OPTION1, OPTION2, OPTION3 }) => () => {
    const patterns: Pattern[] = [];

    const bgpPattern = OPTION1(() => SUBRULE1(triplesBlock));
    if (bgpPattern) {
      patterns.push(bgpPattern);
    }
    MANY(() => {
      const notTriples = SUBRULE(graphPatternNotTriples);
      patterns.push(notTriples);

      OPTION2(() => CONSUME(l.symbols.dot));

      const moreTriples = OPTION3(() => SUBRULE2(triplesBlock));
      if (moreTriples) {
        patterns.push(moreTriples);
      }
    });

    SUBRULE(validateGroupGraphPatternSub, patterns);

    return patterns;
  },
};

/**
 * [[56]](https://www.w3.org/TR/sparql11-query/#rGraphPatternNotTriples)
 */
export const graphPatternNotTriples: SparqlRule<'graphPatternNotTriples', Exclude<Pattern, SubSelect | PatternBgp>> = {
  name: 'graphPatternNotTriples',
  impl: ({ SUBRULE, OR }) => () => OR<RuleDefReturn<typeof graphPatternNotTriples>>([
    { ALT: () => SUBRULE(groupOrUnionGraphPattern) },
    { ALT: () => SUBRULE(optionalGraphPattern) },
    { ALT: () => SUBRULE(minusGraphPattern) },
    { ALT: () => SUBRULE(graphGraphPattern) },
    { ALT: () => SUBRULE(serviceGraphPattern) },
    { ALT: () => SUBRULE(filter) },
    { ALT: () => SUBRULE(bind) },
    { ALT: () => SUBRULE(inlineData) },
  ]),
  gImpl: generatorRules.graphPatternNotTriples.gImpl,
};

/**
 * [[57]](https://www.w3.org/TR/sparql11-query/#rOptionalGraphPattern)
 */
export const optionalGraphPattern: SparqlRule<'optionalGraphPattern', PatternOptional> = <const> {
  name: 'optionalGraphPattern',
  impl: ({ ACTION, SUBRULE, CONSUME }) => (C) => {
    const optional = CONSUME(l.optional);
    const group = SUBRULE(groupGraphPattern);

    return ACTION(() => C.astFactory.patternOptional(group.patterns, C.astFactory.sourceLocation(optional, group)));
  },
  gImpl: generatorRules.optionalGraphPattern.gImpl,
};

/**
 * [[58]](https://www.w3.org/TR/sparql11-query/#rGraphGraphPattern)
 */
export const graphGraphPattern: SparqlRule<'graphGraphPattern', PatternGraph> = <const> {
  name: 'graphGraphPattern',
  impl: ({ ACTION, SUBRULE, CONSUME }) => (C) => {
    const graph = CONSUME(l.graph.graph);
    const name = SUBRULE(varOrIri);
    const group = SUBRULE(groupGraphPattern);

    return ACTION(() => C.astFactory.patternGraph(name, group.patterns, C.astFactory.sourceLocation(graph, group)));
  },
  gImpl: generatorRules.graphGraphPattern.gImpl,
};

/**
 * [[59]](https://www.w3.org/TR/sparql11-query/#rServiceGraphPattern)
 */
export const serviceGraphPattern: SparqlRule<'serviceGraphPattern', PatternService> = <const> {
  name: 'serviceGraphPattern',
  impl: ({ ACTION, SUBRULE1, CONSUME, OPTION }) => (C) => {
    const service = CONSUME(l.service);
    const silent = OPTION(() => {
      CONSUME(l.silent);
      return true;
    }) ?? false;
    const name = SUBRULE1(varOrIri);
    const group = SUBRULE1(groupGraphPattern);

    return ACTION(() =>
      C.astFactory.patternService(name, group.patterns, silent, C.astFactory.sourceLocation(service, group)));
  },
  gImpl: generatorRules.serviceGraphPattern.gImpl,
};

/**
 * [[60]](https://www.w3.org/TR/sparql11-query/#rBind)
 */
export const bind: SparqlRule<'bind', PatternBind> = <const> {
  name: 'bind',
  impl: ({ ACTION, SUBRULE, CONSUME }) => (C) => {
    const bind = CONSUME(l.bind);
    CONSUME(l.symbols.LParen);
    const expressionVal = SUBRULE(expression);
    CONSUME(l.as);
    const variable = SUBRULE(var_);
    const close = CONSUME(l.symbols.RParen);

    return ACTION(() => C.astFactory.patternBind(expressionVal, variable, C.astFactory.sourceLocation(bind, close)));
  },
  gImpl: generatorRules.bind.gImpl,
};

/**
 * [[61]](https://www.w3.org/TR/sparql11-query/#rInlineData)
 */
export const inlineData: SparqlRule<'inlineData', PatternValues> = <const> {
  name: 'inlineData',
  impl: ({ ACTION, SUBRULE, CONSUME }) => (C) => {
    const values = CONSUME(l.values);
    const datablock = SUBRULE(dataBlock);

    return ACTION(() => {
      datablock.loc = C.astFactory.sourceLocation(values, datablock);
      return datablock;
    });
  },
  gImpl: generatorRules.inlineData.gImpl,
};

/**
 * [[62]](https://www.w3.org/TR/sparql11-query/#rDataBlock)
 */
export const dataBlock: SparqlGrammarRule<'dataBlock', PatternValues> = <const> {
  name: 'dataBlock',
  impl: ({ SUBRULE, OR }) => () => OR([
    { ALT: () => SUBRULE(inlineDataOneVar) },
    { ALT: () => SUBRULE(inlineDataFull) },
  ]),
};

/**
 * [[63]](https://www.w3.org/TR/sparql11-query/#rInlineDataOneVar)
 */
export const inlineDataOneVar: SparqlGrammarRule<'inlineDataOneVar', PatternValues> = <const> {
  name: 'inlineDataOneVar',
  impl: ({ ACTION, SUBRULE, CONSUME, MANY }) => (C) => {
    const res: ValuePatternRow[] = [];
    const varVal = SUBRULE(var_);
    CONSUME(l.symbols.LCurly);
    MANY(() => {
      const value = SUBRULE(dataBlockValue);
      ACTION(() => {
        res.push(Object.assign(Object.create(null), { [varVal.value]: value }));
      });
    });
    const close = CONSUME(l.symbols.RCurly);

    return ACTION(() => C.astFactory.patternValues([ varVal ], res, C.astFactory.sourceLocation(varVal, close)));
  },
};

/**
 * [[64]](https://www.w3.org/TR/sparql11-query/#rInlineDataFull)
 */
export const inlineDataFull: SparqlGrammarRule<'inlineDataFull', PatternValues> = <const> {
  name: 'inlineDataFull',
  impl: ({
    ACTION,
    OR,
    MANY1,
    MANY2,
    MANY3,
    MANY4,
    SUBRULE,
    CONSUME1,
    CONSUME2,
  }) => (C) => {
    const res: ValuePatternRow[] = [];
    const vars: TermVariable[] = [];
    return OR<RuleDefReturn<typeof inlineDataFull>>([
      { ALT: () => {
        // Grammar rule 64 together with note 11 learns us that a nil should be followed by a nil in DataBlock.
        const nil = CONSUME1(l.terminals.nil);
        CONSUME1(l.symbols.LCurly);
        MANY1(() => {
          CONSUME2(l.terminals.nil);
          res.push(Object.create(null));
        });
        const close = CONSUME1(l.symbols.RCurly);

        return ACTION(() => C.astFactory.patternValues(vars, res, C.astFactory.sourceLocation(nil, close)));
      } },
      { ALT: () => {
        const open = CONSUME1(l.symbols.LParen);
        MANY2(() => {
          vars.push(SUBRULE(var_));
        });
        CONSUME1(l.symbols.RParen);
        CONSUME2(l.symbols.LCurly);
        MANY3(() => {
          let parsedValues = 0;
          const currentRow: ValuePatternRow = Object.create(null);
          CONSUME2(l.symbols.LParen);
          MANY4(() => {
            ACTION(() => {
              if (!C.skipValidation && parsedValues >= vars.length) {
                throw new Error('Number of dataBlockValues does not match number of variables. Too much values.');
              }
            });
            const value = SUBRULE(dataBlockValue);
            ACTION(() => {
              currentRow[vars[parsedValues].value] = value;
              parsedValues++;
            });
          });
          CONSUME2(l.symbols.RParen);
          ACTION(() => {
            res.push(currentRow);
            if (!C.skipValidation && vars.length !== parsedValues) {
              throw new Error('Number of dataBlockValues does not match number of variables. Too few values.');
            }
          });
        });
        const close = CONSUME2(l.symbols.RCurly);
        return ACTION(() => C.astFactory.patternValues(vars, res, C.astFactory.sourceLocation(open, close)));
      } },
    ]);
  },
};

/**
 * [[65]](https://www.w3.org/TR/sparql11-query/#rDataBlockValue)
 */
export const dataBlockValue: SparqlGrammarRule<'dataBlockValue', TermIri | TermLiteral | undefined> = {
  name: 'dataBlockValue',
  impl: ({ SUBRULE, CONSUME, OR }) => () => OR<RuleDefReturn<typeof dataBlockValue>>([
    { ALT: () => SUBRULE(iri) },
    { ALT: () => SUBRULE(rdfLiteral) },
    { ALT: () => SUBRULE(numericLiteral) },
    { ALT: () => SUBRULE(booleanLiteral) },
    { ALT: () => {
      CONSUME(l.undef);
      // eslint-disable-next-line unicorn/no-useless-undefined
      return undefined;
    } },
  ]),
};

/**
 * [[66]](https://www.w3.org/TR/sparql11-query/#rMinusGraphPattern)
 */
export const minusGraphPattern: SparqlRule<'minusGraphPattern', PatternMinus> = <const> {
  name: 'minusGraphPattern',
  impl: ({ ACTION, SUBRULE, CONSUME }) => (C) => {
    const minus = CONSUME(l.minus);
    const group = SUBRULE(groupGraphPattern);

    return ACTION(() => C.astFactory.patternMinus(group.patterns, C.astFactory.sourceLocation(minus, group)));
  },
  gImpl: generatorRules.minusGraphPattern.gImpl,
};

/**
 * [[67]](https://www.w3.org/TR/sparql11-query/#rGroupOrUnionGraphPattern)
 */
export const groupOrUnionGraphPattern: SparqlRule<'groupOrUnionGraphPattern', PatternGroup | PatternUnion> =
  <const> {
    name: 'groupOrUnionGraphPattern',
    impl: ({ ACTION, MANY, SUBRULE1, SUBRULE2, CONSUME }) => (C) => {
      const groups: PatternGroup[] = [];

      const group = SUBRULE1(groupGraphPattern);
      groups.push(group);
      MANY(() => {
        CONSUME(l.union);
        const group = SUBRULE2(groupGraphPattern);
        groups.push(group);
      });

      return ACTION(() => groups.length === 1 ?
        groups[0] :
        C.astFactory.patternUnion(
          groups,
          C.astFactory.sourceLocation(group, groups.at(-1)),
        ));
    },
    gImpl: generatorRules.groupOrUnionGraphPattern.gImpl,
  };

/**
 * [[68]](https://www.w3.org/TR/sparql11-query/#rFilter)
 */
export const filter: SparqlRule<'filter', PatternFilter> = <const> {
  name: 'filter',
  impl: ({ ACTION, SUBRULE, CONSUME }) => (C) => {
    const filterToken = CONSUME(l.filter);
    const expression = SUBRULE(constraint);

    return ACTION(() => C.astFactory.patternFilter(expression, C.astFactory.sourceLocation(filterToken, expression)));
  },
  gImpl: generatorRules.filter.gImpl,
};

/**
 * [[69]](https://www.w3.org/TR/sparql11-query/#rConstraint)
 */
export const constraint: SparqlGrammarRule<'constraint', Expression> = <const> {
  name: 'constraint',
  impl: ({ SUBRULE, OR }) => () => OR([
    { ALT: () => SUBRULE(brackettedExpression) },
    { ALT: () => SUBRULE(builtInCall) },
    { ALT: () => SUBRULE(functionCall) },
  ]),
};

/**
 * [[70]](https://www.w3.org/TR/sparql11-query/#rFunctionCall)
 */
export const functionCall: SparqlGrammarRule<'functionCall', ExpressionFunctionCall> = <const> {
  name: 'functionCall',
  impl: ({ ACTION, SUBRULE }) => (C) => {
    const func = SUBRULE(iri);
    const args = SUBRULE(argList);
    const result = ACTION(() => C.astFactory.expressionFunctionCall(
      func,
      args.val.args,
      args.val.distinct,
      C.astFactory.sourceLocation(func, args),
    ));
    SUBRULE(validateFunctionCall, result);
    return result;
  },
};

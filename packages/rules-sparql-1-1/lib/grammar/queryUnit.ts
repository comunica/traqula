import type {
  HandledByBase,
  PatternBgp,
  PatternBind,
  PatternValues,
  Query,
  QueryAsk,
  QueryConstruct,
  QueryDescribe,
  QuerySelect,
  SubSelect,
  TermIri,
  TermVariable,
} from '@traqula/ast-sparql-1-1';
import type { IToken } from '@traqula/chevrotain';
import type { Localized, RuleDefReturn, Wrap } from '@traqula/core';
import { gram as generatorRules } from '@traqula/generator-rules-sparql-1-1';
import * as l from '../lexer/index.js';
import type { SparqlGrammarRule, SparqlRule } from '../sparql11HelperTypes.js';
import { datasetClauseStar } from './dataSetClause.js';
import { expression } from './expression.js';
import { prologue, var_, varOrIri } from './general.js';
import { solutionModifier } from './solutionModifier.js';
import { triplesTemplate } from './tripleBlock.js';
import { validateQuery, validateSubSelect } from './validation.js';
import { inlineData, whereClause } from './whereClause.js';

/**
 * [[1]](https://www.w3.org/TR/sparql11-query/#rQueryUnit)
 */
export const queryUnit: SparqlGrammarRule<'queryUnit', Query> = <const> {
  name: 'queryUnit',
  impl: ({ SUBRULE }) => () => SUBRULE(query),
};

export type { HandledByBase } from '@traqula/ast-sparql-1-1';

/**
 * [[2]](https://www.w3.org/TR/sparql11-query/#rQuery)
 */
export const query: SparqlRule<'query', Query> = <const> {
  name: 'query',
  impl: ({ ACTION, SUBRULE, OR }) => (C) => {
    const prologueValues = SUBRULE(prologue);
    const subType = OR<Omit<Query, HandledByBase>>([
      { ALT: () => SUBRULE(selectQuery) },
      { ALT: () => SUBRULE(constructQuery) },
      { ALT: () => SUBRULE(describeQuery) },
      { ALT: () => SUBRULE(askQuery) },
    ]);
    const values = SUBRULE(valuesClause);

    const result = ACTION(() => {
      const q = <Query> {
        context: prologueValues,
        ...subType,
        type: 'query',
        loc: C.astFactory.sourceLocation(
          prologueValues.at(0),
          subType,
          values,
        ),
      };
      if (values) {
        q.values = values;
      }
      return q;
    });
    SUBRULE(validateQuery, result);
    return result;
  },
  gImpl: generatorRules.query.gImpl,
};

/**
 * [[7]](https://www.w3.org/TR/sparql11-query/#rSelectQuery)
 * Does not validate the projection: that depends on the trailing VALUES clause (18.2.4.3),
 * so {@link query} and `queryOrUpdate` validate it once that clause is parsed, see {@link validateQuery}.
 * Callers that invoke this rule directly should invoke `validateSelectQuery` on its result,
 * including the trailing VALUES clause, themselves.
 */
export const selectQuery: SparqlRule<'selectQuery', Omit<QuerySelect, HandledByBase>> = <const> {
  name: 'selectQuery',
  impl: ({ ACTION, SUBRULE }) => (C) => {
    const selectVal = SUBRULE(selectClause);
    const from = SUBRULE(datasetClauseStar);
    const where = SUBRULE(whereClause);
    const modifiers = SUBRULE(solutionModifier);

    const result = ACTION(() => {
      const ret = {
        subType: 'select',
        where: where.val,
        solutionModifiers: modifiers,
        datasets: from,
        ...selectVal.val,
        loc: C.astFactory.sourceLocation(
          selectVal,
          where,
          modifiers.group,
          modifiers.having,
          modifiers.order,
          modifiers.limitOffset,
        ),
      } satisfies RuleDefReturn<typeof selectQuery>;
      return ret;
    });
    return result;
  },
  gImpl: generatorRules.selectQuery.gImpl,
};

/**
 * [[8]](https://www.w3.org/TR/sparql11-query/#rSubSelect)
 */
export const subSelect: SparqlGrammarRule<'subSelect', SubSelect> = <const> {
  name: 'subSelect',
  impl: ({ ACTION, SUBRULE }) => (C) => {
    // The blank node check of the group around a subquery skips it, so the groups of the subquery validate themselves.
    const wasInGroupGraphPattern = ACTION(() => C.parseMode.delete('inGroupGraphPattern'));
    const selectVal = SUBRULE(selectClause);
    const where = SUBRULE(whereClause);
    const modifiers = SUBRULE(solutionModifier);
    const values = SUBRULE(valuesClause);
    ACTION(() => wasInGroupGraphPattern && C.parseMode.add('inGroupGraphPattern'));

    const result = ACTION(() => C.astFactory.querySelect({
      where: where.val,
      datasets: C.astFactory.datasetClauses([], C.astFactory.sourceLocation()),
      context: [],
      solutionModifiers: modifiers,
      ...selectVal.val,
      ...(values && { values }),
    }, C.astFactory.sourceLocation(
      selectVal,
      where,
      modifiers.group,
      modifiers.having,
      modifiers.order,
      modifiers.limitOffset,
      values,
    )));
    SUBRULE(validateSubSelect, result);
    return result;
  },
};

/**
 * [[9]](https://www.w3.org/TR/sparql11-query/#rSelectClause)
 */
export const selectClause: SparqlRule<'selectClause', Wrap<Pick<QuerySelect, 'variables' | 'distinct' | 'reduced'>>> = {
  name: 'selectClause',
  impl: ({
    ACTION,
    AT_LEAST_ONE,
    SUBRULE1,
    SUBRULE2,
    CONSUME,
    OPTION,
    OR1,
    OR2,
    OR3,
  }) => (C) => {
    const select = CONSUME(l.select);
    const couldParseAgg = ACTION(() => C.parseMode.has('canParseAggregate') || !C.parseMode.add('canParseAggregate'));

    const distinctAndReduced = OPTION(() => OR1<[boolean, boolean]>([
      { ALT: () => {
        CONSUME(l.distinct);
        return <const> [ true, false ];
      } },
      { ALT: () => {
        CONSUME(l.reduced);
        return <const> [ false, true ];
      } },
    ])) ?? [ false, false ];
    const distRed = ACTION(() => {
      const [ distinct, reduced ] = distinctAndReduced;
      return {
        ...(distinct && { distinct }),
        ...(reduced && { reduced }),
      };
    });

    let last: Localized | IToken;
    const val = OR2<RuleDefReturn<typeof selectClause>['val']>([
      { ALT: () => {
        const star = CONSUME(l.symbols.star);
        return ACTION(() => {
          last = star;
          return { variables: [ C.astFactory.wildcard(C.astFactory.sourceLocation(star)) ], ...distRed };
        });
      } },
      { ALT: () => {
        const usedVars: TermVariable[] = [];
        const variables: (TermVariable | PatternBind)[] = [];
        AT_LEAST_ONE(() => OR3([
          { ALT: () => {
            const raw = SUBRULE1(var_);
            ACTION(() => {
              if (!C.skipValidation && usedVars.some(v => v.value === raw.value)) {
                throw new Error(`Variable ${raw.value} used more than once in SELECT clause`);
              }
              usedVars.push(raw);
              variables.push(raw);
              last = raw;
            });
          } },
          { ALT: () => {
            const open = CONSUME(l.symbols.LParen);
            const expr = SUBRULE1(expression);
            CONSUME(l.as);
            const variable = SUBRULE2(var_);
            const close = CONSUME(l.symbols.RParen);
            ACTION(() => {
              last = close;
              if (!C.skipValidation && usedVars.some(v => v.value === variable.value)) {
                throw new Error(`Variable ${variable.value} used more than once in SELECT clause`);
              }
              usedVars.push(variable);
              variables.push(C.astFactory.patternBind(expr, variable, C.astFactory.sourceLocation(open, last)));
            });
          } },
        ]));
        return { variables, ...distRed };
      } },
    ]);
    ACTION(() => !couldParseAgg && C.parseMode.delete('canParseAggregate'));
    return ACTION(() => C.astFactory.wrap(val, C.astFactory.sourceLocation(select, last)));
  },
  gImpl: generatorRules.selectClause.gImpl,

};

/**
 * [[10]](https://www.w3.org/TR/sparql11-query/#rConstructQuery)
 */
export const constructQuery: SparqlRule<'constructQuery', Omit<QueryConstruct, HandledByBase>> = <const> {
  name: 'constructQuery',
  impl: ({ ACTION, SUBRULE1, SUBRULE2, CONSUME, OR }) => (C) => {
    const construct = CONSUME(l.construct);
    return OR<Omit<QueryConstruct, HandledByBase>>([
      { ALT: () => {
        const template = SUBRULE1(constructTemplate);
        const from = SUBRULE1(datasetClauseStar);
        const where = SUBRULE1(whereClause);
        const modifiers = SUBRULE1(solutionModifier);
        return ACTION(() => ({
          subType: 'construct',
          template: template.val,
          datasets: from,
          where: where.val,
          solutionModifiers: modifiers,
          loc: C.astFactory.sourceLocation(
            construct,
            where,
            modifiers.group,
            modifiers.having,
            modifiers.order,
            modifiers.limitOffset,
          ),
        } satisfies Omit<QueryConstruct, HandledByBase>));
      } },
      { ALT: () => {
        const from = SUBRULE2(datasetClauseStar);
        CONSUME(l.where);
        // ConstructTemplate is same as '{' TriplesTemplate? '}'
        const template = SUBRULE2(constructTemplate);
        const modifiers = SUBRULE2(solutionModifier);

        return ACTION(() => ({
          subType: 'construct',
          template: template.val,
          datasets: from,
          where: C.astFactory.patternGroup([ template.val ], C.astFactory.sourceLocation()),
          solutionModifiers: modifiers,
          loc: C.astFactory.sourceLocation(
            construct,
            template,
            modifiers.group,
            modifiers.having,
            modifiers.order,
            modifiers.limitOffset,
          ),
        }));
      } },
    ]);
  },
  gImpl: generatorRules.constructQuery.gImpl,
};

/**
 * [[11]](https://www.w3.org/TR/sparql11-query/#rDescribeQuery)
 */
export const describeQuery: SparqlRule<'describeQuery', Omit<QueryDescribe, HandledByBase>> = <const> {
  name: 'describeQuery',
  impl: ({ ACTION, AT_LEAST_ONE, SUBRULE1, CONSUME, OPTION, OR }) => (C) => {
    const describe = CONSUME(l.describe);
    const variables = OR<QueryDescribe['variables']>([
      { ALT: () => {
        const variables: (TermVariable | TermIri)[] = [];
        AT_LEAST_ONE(() => {
          variables.push(SUBRULE1(varOrIri));
        });
        return variables;
      } },
      { ALT: () => {
        const star = CONSUME(l.symbols.star);
        return [ ACTION(() => C.astFactory.wildcard(C.astFactory.sourceLocation(star))) ];
      } },
    ]);
    const from = SUBRULE1(datasetClauseStar);
    const where = OPTION(() => SUBRULE1(whereClause));
    const modifiers = SUBRULE1(solutionModifier);
    return ACTION(() => ({
      subType: 'describe',
      variables,
      datasets: from,
      ...(where && { where: where.val }),
      solutionModifiers: modifiers,
      loc: C.astFactory.sourceLocation(
        describe,
        ...variables,
        from,
        where,
        modifiers.group,
        modifiers.having,
        modifiers.order,
        modifiers.limitOffset,
      ),
    }));
  },
  gImpl: generatorRules.describeQuery.gImpl,
};

/**
 * [[12]](https://www.w3.org/TR/sparql11-query/#rAskQuery)
 */
export const askQuery: SparqlRule<'askQuery', Omit<QueryAsk, HandledByBase>> = <const> {
  name: 'askQuery',
  impl: ({ ACTION, SUBRULE, CONSUME }) => (C) => {
    const ask = CONSUME(l.ask);
    const from = SUBRULE(datasetClauseStar);
    const where = SUBRULE(whereClause);
    const modifiers = SUBRULE(solutionModifier);

    return ACTION(() => ({
      subType: 'ask',
      datasets: from,
      where: where.val,
      solutionModifiers: modifiers,
      loc: C.astFactory.sourceLocation(
        ask,
        from,
        where,
        modifiers.group,
        modifiers.having,
        modifiers.order,
        modifiers.limitOffset,
      ),
    } satisfies RuleDefReturn<typeof askQuery>));
  },
  gImpl: generatorRules.askQuery.gImpl,
};

/**
 * [[28]](https://www.w3.org/TR/sparql11-query/#rValuesClause)
 */
export const valuesClause: SparqlGrammarRule<'valuesClause', PatternValues | undefined> = <const> {
  name: 'valuesClause',
  impl: ({ OPTION, SUBRULE }) => () => OPTION(() => SUBRULE(inlineData)),
};

/**
 * [[73]](https://www.w3.org/TR/sparql11-query/#ConstructTemplate)
 */
export const constructTemplate: SparqlGrammarRule<'constructTemplate', Wrap<PatternBgp>> = <const> {
  name: 'constructTemplate',
  impl: ({ ACTION, SUBRULE1, CONSUME, OPTION }) => (C) => {
    const open = CONSUME(l.symbols.LCurly);
    const triples = OPTION(() => SUBRULE1(constructTriples));
    const close = CONSUME(l.symbols.RCurly);

    return ACTION(() => C.astFactory.wrap(
      triples ?? C.astFactory.patternBgp([], C.astFactory.sourceLocation()),
      C.astFactory.sourceLocation(open, close),
    ));
  },
};

/**
 * [[12]](https://www.w3.org/TR/sparql11-query/#rConstructTriples)
 */
export const constructTriples: SparqlGrammarRule<'constructTriples', PatternBgp> = <const> {
  name: 'constructTriples',
  impl: triplesTemplate.impl,
};

import type { SparqlGrammarRule } from '../sparql11HelperTypes.js';
import type {
  ExpressionFunctionCall,
  Pattern,
  Query,
  QueryDescribe,
  QuerySelect,
  SubSelect,
  Update,
} from '../Sparql11types.js';
import {
  checkBlankNodeBGPScope,
  checkNote13,
  describeProjectionIsGood,
  functionCallIsGood,
  namedAggregatorTest,
  queryProjectionIsGood,
  updateNoReuseBlankNodeLabels,
} from '../validation/validators.js';

/**
 * Validation rules wrap the validator functions so a parser builder can patch them.
 * They do not consume any tokens and only validate when `skipValidation` is false,
 * either themselves or through the validation rules they invoke.
 */

/**
 * Validates the projection of a SELECT query, including its trailing VALUES clause, see {@link queryProjectionIsGood}.
 * Invoked by {@link validateQuery} once the trailing VALUES clause is parsed.
 */
export const validateSelectQuery: SparqlGrammarRule<'validateSelectQuery', void, [
  Pick<QuerySelect, 'variables' | 'solutionModifiers' | 'where' | 'values'>,
]> = {
  name: 'validateSelectQuery',
  impl: ({ ACTION }) => (C, query) => {
    ACTION(() => !C.skipValidation && queryProjectionIsGood(query, C));
  },
};

/**
 * Validates the projection of a sub-SELECT, including its VALUES clause, see {@link queryProjectionIsGood}.
 */
export const validateSubSelect: SparqlGrammarRule<'validateSubSelect', void, [SubSelect]> = {
  name: 'validateSubSelect',
  impl: ({ ACTION }) => (C, query) => {
    ACTION(() => !C.skipValidation && queryProjectionIsGood(query, C));
  },
};

/**
 * Validates the variables of a DESCRIBE query, including its trailing VALUES clause,
 * see {@link describeProjectionIsGood}.
 * Invoked by {@link validateQuery} once the trailing VALUES clause is parsed.
 */
export const validateDescribeQuery: SparqlGrammarRule<'validateDescribeQuery', void, [QueryDescribe]> = {
  name: 'validateDescribeQuery',
  impl: ({ ACTION }) => (C, query) => {
    ACTION(() => !C.skipValidation && describeProjectionIsGood(query, C));
  },
};

/**
 * Validates a query, including its trailing VALUES clause,
 * see {@link validateSelectQuery} and {@link validateDescribeQuery}.
 * The trailing VALUES clause is joined before the projection (18.2.4.3),
 * so the projection can only be validated once it is parsed.
 */
export const validateQuery: SparqlGrammarRule<'validateQuery', void, [Query]> = {
  name: 'validateQuery',
  impl: ({ OPTION1, OPTION2, SUBRULE }) => (C, query) => {
    // Validation rules consume no tokens, and chevrotain only allows the last alternative of an OR to be empty,
    // so gated OPTIONs pick the validation of the query type.
    OPTION1({
      GATE: () => C.astFactory.isQuerySelect(query),
      DEF: () => SUBRULE(validateSelectQuery, <QuerySelect> query),
    });
    OPTION2({
      GATE: () => C.astFactory.isQueryDescribe(query),
      DEF: () => SUBRULE(validateDescribeQuery, <QueryDescribe> query),
    });
  },
};

/**
 * Validates an update request, see {@link updateNoReuseBlankNodeLabels}.
 */
export const validateUpdate: SparqlGrammarRule<'validateUpdate', void, [Update]> = {
  name: 'validateUpdate',
  impl: ({ ACTION }) => (C, update) => {
    ACTION(() => !C.skipValidation && updateNoReuseBlankNodeLabels(update, C.astTransformer));
  },
};

/**
 * Per parse context, the blank node labels of the group graph patterns {@link validateGroupGraphPattern} checked.
 */
const checkedPatternLabelsPerParse = new WeakMap<object, WeakMap<Pattern[], Set<string>>>();

/**
 * Validates the patterns of a group graph pattern, see {@link checkBlankNodeBGPScope}.
 * The nested group graph patterns were validated before, so their labels are reused instead of visiting them again.
 * Those labels are found by the patterns array, so it should be the array the AST holds and not change afterward.
 */
export const validateGroupGraphPattern: SparqlGrammarRule<'validateGroupGraphPattern', void, [Pattern[]]> = {
  name: 'validateGroupGraphPattern',
  impl: ({ ACTION }) => (C, patterns) => {
    ACTION(() => {
      if (C.skipValidation) {
        return;
      }
      let checkedPatternLabels = checkedPatternLabelsPerParse.get(C);
      if (checkedPatternLabels === undefined) {
        checkedPatternLabels = new WeakMap();
        checkedPatternLabelsPerParse.set(C, checkedPatternLabels);
      }
      checkBlankNodeBGPScope(patterns, C.astTransformer, checkedPatternLabels);
    });
  },
};

/**
 * Validates the BINDs in the patterns of a group graph pattern, see {@link checkNote13}.
 */
export const validateGroupGraphPatternSub: SparqlGrammarRule<'validateGroupGraphPatternSub', void, [Pattern[]]> = {
  name: 'validateGroupGraphPatternSub',
  impl: ({ ACTION }) => (C, patterns) => {
    ACTION(() => !C.skipValidation && checkNote13(patterns));
  },
};

/**
 * Validates a function call against the `namedAggregatorCallback` of the context, if any.
 */
export const validateFunctionCall: SparqlGrammarRule<'validateFunctionCall', void, [ExpressionFunctionCall]> = {
  name: 'validateFunctionCall',
  impl: ({ ACTION }) => (C, functionCall) => {
    ACTION(() => {
      const isAggregateFunction = C.skipValidation ? undefined : namedAggregatorTest(C);
      if (isAggregateFunction) {
        functionCallIsGood(functionCall, isAggregateFunction, C.parseMode, C.astTransformer);
      }
    });
  },
};

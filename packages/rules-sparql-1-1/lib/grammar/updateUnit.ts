import type {
  GraphQuads,
  GraphRef,
  GraphRefDefault,
  GraphRefSpecific,
  Quads,
  SparqlGeneratorRule,
  Update,
  UpdateOperation,
  UpdateOperationAdd,
  UpdateOperationClear,
  UpdateOperationCopy,
  UpdateOperationCreate,
  UpdateOperationDeleteData,
  UpdateOperationDeleteWhere,
  UpdateOperationDrop,
  UpdateOperationInsertData,
  UpdateOperationLoad,
  UpdateOperationModify,
  UpdateOperationMove,
} from '@traqula/ast-sparql-1-1';
import type { IToken, TokenType } from '@traqula/chevrotain';
import type { Localized, RuleDefReturn, Wrap } from '@traqula/core';
import { unCapitalize } from '@traqula/core';
import { gram as generatorRules } from '@traqula/generator-rules-sparql-1-1';
import * as l from '../lexer/index.js';
import type { SparqlGrammarRule, SparqlRule } from '../sparql11HelperTypes.js';
import { usingClauseStar } from './dataSetClause.js';
import { prologue, varOrIri } from './general.js';
import { iri } from './literals.js';
import { triplesTemplate } from './tripleBlock.js';
import { validateUpdate } from './validation.js';
import { groupGraphPattern } from './whereClause.js';

/**
 * [[3]](https://www.w3.org/TR/sparql11-query/#rUpdateUnit)
 */
export const updateUnit: SparqlGrammarRule<'updateUnit', Update> = <const> {
  name: 'updateUnit',
  impl: ({ SUBRULE }) => () => SUBRULE(update),
};

/**
 * [[29]](https://www.w3.org/TR/sparql11-query/#rUpdate)
 */
export const update: SparqlRule<'update', Update> = <const> {
  name: 'update',
  impl: ({ ACTION, SUBRULE, SUBRULE1, SUBRULE2, CONSUME, OPTION1, MANY }) => (C) => {
    // Override prologueValues on new reads of prologue and sink them into updates later
    const updates: Update['updates'] = [];
    const prologueValues = SUBRULE1(prologue);
    updates.push({ context: prologueValues });

    let parsedSemi = true;
    MANY({
      GATE: () => parsedSemi,
      DEF: () => {
        parsedSemi = false;
        updates.at(-1)!.operation = SUBRULE(update1);

        OPTION1(() => {
          CONSUME(l.symbols.semi);

          parsedSemi = true;
          const innerPrologue = SUBRULE2(prologue);
          updates.push({ context: innerPrologue });
        });
      },
    });
    const result = ACTION(() => ({
      type: 'update',
      updates,
      loc: C.astFactory.sourceLocation(
        ...updates.flatMap(x => [ ...x.context, x.operation ]),
      ),
    } satisfies Update));
    SUBRULE(validateUpdate, result);
    return result;
  },
  gImpl: generatorRules.update.gImpl,
};

/**
 * [[30]](https://www.w3.org/TR/sparql11-query/#rUpdate1)
 */
export const update1: SparqlRule<'update1', UpdateOperation> = <const> {
  name: 'update1',
  impl: ({ SUBRULE, OR }) => () => OR<UpdateOperation>([
    { ALT: () => SUBRULE(load) },
    { ALT: () => SUBRULE(clear) },
    { ALT: () => SUBRULE(drop) },
    { ALT: () => SUBRULE(add) },
    { ALT: () => SUBRULE(move) },
    { ALT: () => SUBRULE(copy) },
    { ALT: () => SUBRULE(create) },
    { ALT: () => SUBRULE(insertData) },
    { ALT: () => SUBRULE(deleteData) },
    { ALT: () => SUBRULE(deleteWhere) },
    { ALT: () => SUBRULE(modify) },
  ]),
  gImpl: generatorRules.update1.gImpl,
};

/**
 * [[31]](https://www.w3.org/TR/sparql11-query/#rLoad)
 */
export const load: SparqlRule<'load', UpdateOperationLoad> = <const> {
  name: 'load',
  impl: ({ ACTION, SUBRULE1, CONSUME, OPTION1, OPTION2 }) => (C) => {
    const loadToken = CONSUME(l.load);
    const silent = OPTION1(() => CONSUME(l.silent));
    const source = SUBRULE1(iri);
    const destination = OPTION2(() => {
      CONSUME(l.loadInto);
      return SUBRULE1(graphRef);
    });
    return ACTION(() => C.astFactory.updateOperationLoad(
      C.astFactory.sourceLocation(loadToken, source, destination),
      source,
      Boolean(silent),
      destination,
    ));
  },
  gImpl: generatorRules.load.gImpl,
};

function clearOrDrop<T extends 'Clear' | 'Drop'>(
  operation: TokenType & { name: T },
  generatorRule: SparqlGeneratorRule<Uncapitalize<T>, UpdateOperationClear | UpdateOperationDrop>,
): SparqlRule<Uncapitalize<T>, UpdateOperationClear | UpdateOperationDrop> {
  return {
    name: unCapitalize(operation.name),
    impl: ({ ACTION, SUBRULE1, CONSUME, OPTION }) => (C) => {
      const opToken = CONSUME(operation);
      const silent = OPTION(() => CONSUME(l.silent));
      const destination = SUBRULE1(graphRefAll);
      return ACTION(() => C.astFactory.updateOperationClearDrop(
        unCapitalize(operation.name),
        Boolean(silent),
        destination,
        C.astFactory.sourceLocation(opToken, destination),
      ));
    },
    gImpl: generatorRule.gImpl,
  };
}

/**
 * [[32]](https://www.w3.org/TR/sparql11-query/#rClear)
 */
export const clear = clearOrDrop(l.clear, generatorRules.clear);

/**
 * [[33]](https://www.w3.org/TR/sparql11-query/#rDrop)
 */
export const drop = clearOrDrop(l.drop, generatorRules.drop);

/**
 * [[34]](https://www.w3.org/TR/sparql11-query/#rCreate)
 */
export const create: SparqlRule<'create', UpdateOperationCreate> = <const> {
  name: 'create',
  impl: ({ ACTION, SUBRULE1, CONSUME, OPTION }) => (C) => {
    const createToken = CONSUME(l.create);
    const silent = OPTION(() => CONSUME(l.silent));
    const destination = SUBRULE1(graphRef);

    return ACTION(() => C.astFactory.updateOperationCreate(
      destination,
      Boolean(silent),
      C.astFactory.sourceLocation(createToken, destination),
    ));
  },
  gImpl: generatorRules.create.gImpl,
};

function copyMoveAddOperation<T extends 'Copy' | 'Move' | 'Add'>(
  operation: TokenType & { name: T },
  generatorRule: SparqlGeneratorRule<Uncapitalize<T>, UpdateOperationAdd | UpdateOperationMove | UpdateOperationCopy>,
): SparqlRule<Uncapitalize<T>, UpdateOperationAdd | UpdateOperationMove | UpdateOperationCopy> {
  return {
    name: unCapitalize(operation.name),
    impl: ({ ACTION, CONSUME, SUBRULE1, SUBRULE2, OPTION }) => (C) => {
      const op = CONSUME(operation);
      const silent = OPTION(() => CONSUME(l.silent));
      const source = SUBRULE1(graphOrDefault);
      CONSUME(l.to);
      const destination = SUBRULE2(graphOrDefault);

      return ACTION(() => C.astFactory.updateOperationAddMoveCopy(
        unCapitalize(operation.name),
        source,
        destination,
        Boolean(silent),
        C.astFactory.sourceLocation(op, destination),
      ));
    },
    gImpl: generatorRule.gImpl,
  };
}

/**
 * [[35]](https://www.w3.org/TR/sparql11-query/#rAdd)
 */
export const add = copyMoveAddOperation(l.add, generatorRules.add);

/**
 * [[36]](https://www.w3.org/TR/sparql11-query/#rMove)
 */
export const move = copyMoveAddOperation(l.move, generatorRules.move);

/**
 * [[37]](https://www.w3.org/TR/sparql11-query/#rCopy)
 */
export const copy = copyMoveAddOperation(l.copy, generatorRules.copy);

/**
 * [[48]](https://www.w3.org/TR/sparql11-query/#rQuadPattern)
 */
export const quadPattern: SparqlGrammarRule<'quadPattern', Wrap<Quads[]>> = <const> {
  name: 'quadPattern',
  impl: ({ ACTION, SUBRULE1, CONSUME }) => (C) => {
    const open = CONSUME(l.symbols.LCurly);
    const val = SUBRULE1(quads);
    const close = CONSUME(l.symbols.RCurly);
    return ACTION(() => C.astFactory.wrap(val.val, C.astFactory.sourceLocation(open, close)));
  },
};

/**
 * [[49]](https://www.w3.org/TR/sparql11-query/#rQuadData)
 */
export const quadData: SparqlGrammarRule<'quadData', Wrap<Quads[]>> = <const> {
  name: 'quadData',
  impl: ({ ACTION, SUBRULE1, CONSUME }) => (C) => {
    const open = CONSUME(l.symbols.LCurly);

    const couldParseVars = ACTION(() => C.parseMode.delete('canParseVars'));
    const val = SUBRULE1(quads);
    ACTION(() => couldParseVars && C.parseMode.add('canParseVars'));

    const close = CONSUME(l.symbols.RCurly);
    return ACTION(() => C.astFactory.wrap(val.val, C.astFactory.sourceLocation(open, close)));
  },
};

type UpdateOperationInsertDelete = UpdateOperationInsertData | UpdateOperationDeleteData | UpdateOperationDeleteWhere;

function insertDeleteDelWhere<T extends string>(
  name: T,
  subType: 'insertdata' | 'deletedata' | 'deletewhere',
  cons1: TokenType,
  dataRule: SparqlGrammarRule<any, Wrap<Quads[]>>,
  generatorRule: SparqlGeneratorRule<T, UpdateOperationInsertDelete>,
): SparqlRule<T, UpdateOperationInsertDelete> {
  return {
    name,
    impl: ({ ACTION, SUBRULE1, CONSUME }) => (C) => {
      const insDelToken = CONSUME(cons1);

      let couldCreateBlankNodes = true;
      if (name !== 'insertData') {
        couldCreateBlankNodes = ACTION(() => C.parseMode.delete('canCreateBlankNodes'));
      }
      const data = SUBRULE1(dataRule);
      if (name !== 'insertData') {
        ACTION(() => couldCreateBlankNodes && C.parseMode.add('canCreateBlankNodes'));
      }

      return ACTION(() =>
        C.astFactory.updateOperationInsDelDataWhere(subType, data.val, C.astFactory.sourceLocation(insDelToken, data)));
    },
    gImpl: generatorRule.gImpl,
  };
}

/**
 * [[38]](https://www.w3.org/TR/sparql11-query/#rInsertData)
 */
export const insertData = insertDeleteDelWhere(
  'insertData',
  'insertdata',
  l.insertDataClause,
  quadData,
  generatorRules.insertData,
);

/**
 * [[39]](https://www.w3.org/TR/sparql11-query/#rDeleteData)
 */
export const deleteData = insertDeleteDelWhere(
  'deleteData',
  'deletedata',
  l.deleteDataClause,
  quadData,
  generatorRules.deleteData,
);

/**
 * [[40]](https://www.w3.org/TR/sparql11-query/#rDeleteWhere)
 */
export const deleteWhere = insertDeleteDelWhere(
  'deleteWhere',
  'deletewhere',
  l.deleteWhereClause,
  quadPattern,
  generatorRules.deleteWhere,
);

/**
 * [[41]](https://www.w3.org/TR/sparql11-query/#rModify)
 */
export const modify: SparqlRule<'modify', UpdateOperationModify> = <const> {
  name: 'modify',
  impl: ({ ACTION, CONSUME, SUBRULE1, SUBRULE2, OPTION1, OPTION2, OR }) => (C) => {
    const graph = OPTION1(() => {
      const withToken = CONSUME(l.modifyWith);
      const graph = SUBRULE1(iri);
      return { withToken, graph };
    });
    const { insert, del } = OR<{
      del: RuleDefReturn<typeof deleteClause> | undefined;
      insert: RuleDefReturn<typeof insertClause> | undefined;
    }>([
      { ALT: () => {
        const del = SUBRULE1(deleteClause);
        const insert = OPTION2(() => SUBRULE1(insertClause));
        return { del, insert };
      } },
      { ALT: () => {
        const insert = SUBRULE2(insertClause);
        return { insert, del: undefined };
      } },
    ]);
    const using = SUBRULE1(usingClauseStar);
    CONSUME(l.where);
    const where = SUBRULE1(groupGraphPattern);

    return ACTION(() => C.astFactory.updateOperationModify(
      C.astFactory.sourceLocation(graph?.withToken, del, insert, where),
      insert?.val ?? [],
      del?.val ?? [],
      where,
      using,
      graph?.graph,
    ));
  },
  gImpl: generatorRules.modify.gImpl,
};

/**
 * [[42]](https://www.w3.org/TR/sparql11-query/#rDeleteClause)
 */
export const deleteClause: SparqlGrammarRule<'deleteClause', Wrap<Quads[]>> = <const> {
  name: 'deleteClause',
  impl: ({ ACTION, SUBRULE, CONSUME }) => (C) => {
    const delToken = CONSUME(l.deleteClause);
    const couldCreateBlankNodes = ACTION(() => C.parseMode.delete('canCreateBlankNodes'));
    const del = SUBRULE(quadPattern);
    ACTION(() => couldCreateBlankNodes && C.parseMode.add('canCreateBlankNodes'));

    return ACTION(() => C.astFactory.wrap(del.val, C.astFactory.sourceLocation(delToken, del)));
  },
};

/**
 * [[43]](https://www.w3.org/TR/sparql11-query/#rInsertClause)
 */
export const insertClause: SparqlGrammarRule<'insertClause', Wrap<Quads[]>> = <const> {
  name: 'insertClause',
  impl: ({ ACTION, SUBRULE, CONSUME }) => (C) => {
    const insertToken = CONSUME(l.insertClause);
    const insert = SUBRULE(quadPattern);

    return ACTION(() => C.astFactory.wrap(insert.val, C.astFactory.sourceLocation(insertToken, insert)));
  },
};

/**
 * [[45]](https://www.w3.org/TR/sparql11-query/#rGraphOrDefault)
 */
export const graphOrDefault: SparqlGrammarRule<'graphOrDefault', GraphRefDefault | GraphRefSpecific> = <const> {
  name: 'graphOrDefault',
  impl: ({ ACTION, SUBRULE1, CONSUME, OPTION, OR }) => C => OR<GraphRefDefault | GraphRefSpecific>([
    { ALT: () => {
      const def = CONSUME(l.graph.default_);
      return ACTION(() => C.astFactory.graphRefDefault(C.astFactory.sourceLocation(def)));
    } },
    { ALT: () => {
      const graph = OPTION(() => CONSUME(l.graph.graph));
      const name = SUBRULE1(iri);
      return ACTION(() =>
        C.astFactory.graphRefSpecific(name, C.astFactory.sourceLocation(graph, name)));
    } },
  ]),
};

/**
 * [[46]](https://www.w3.org/TR/sparql11-query/#rGraphRef)
 */
export const graphRef: SparqlRule<'graphRef', GraphRefSpecific> = <const> {
  name: 'graphRef',
  impl: ({ ACTION, SUBRULE, CONSUME }) => (C) => {
    const graph = CONSUME(l.graph.graph);
    const val = SUBRULE(iri);
    return ACTION(() => C.astFactory.graphRefSpecific(val, C.astFactory.sourceLocation(graph, val)));
  },
  gImpl: generatorRules.graphRef.gImpl,
};

/**
 * [[47]](https://www.w3.org/TR/sparql11-query/#rGraphRefAll)
 */
export const graphRefAll: SparqlRule<'graphRefAll', GraphRef> = <const> {
  name: 'graphRefAll',
  impl: ({ ACTION, SUBRULE, CONSUME, OR }) => C => OR<GraphRef>([
    { ALT: () => SUBRULE(graphRef) },
    { ALT: () => {
      const def = CONSUME(l.graph.default_);
      return ACTION(() => C.astFactory.graphRefDefault(C.astFactory.sourceLocation(def)));
    } },
    { ALT: () => {
      const named = CONSUME(l.graph.named);
      return ACTION(() => C.astFactory.graphRefNamed(C.astFactory.sourceLocation(named)));
    } },
    { ALT: () => {
      const graphAll = CONSUME(l.graph.graphAll);
      return ACTION(() => C.astFactory.graphRefAll(C.astFactory.sourceLocation(graphAll)));
    } },
  ]),
  gImpl: generatorRules.graphRefAll.gImpl,
};

/**
 * [[50]](https://www.w3.org/TR/sparql11-query/#rQuads)
 */
export const quads: SparqlRule<'quads', Wrap<Quads[]>> = <const> {
  name: 'quads',
  impl: ({ ACTION, SUBRULE, CONSUME, MANY, SUBRULE1, SUBRULE2, OPTION1, OPTION2, OPTION3 }) => (C) => {
    const quads: Quads[] = [];
    let last: IToken | Localized | undefined;

    OPTION1(() => {
      const triples = SUBRULE1(triplesTemplate);
      last = triples;
      ACTION(() => quads.push(triples));
    });

    MANY(() => {
      const notTriples = SUBRULE(quadsNotTriples);
      last = notTriples;
      quads.push(notTriples);
      OPTION2(() => {
        const dotToken = CONSUME(l.symbols.dot);
        last = dotToken;
        return dotToken;
      });
      OPTION3(() => {
        const triples = SUBRULE2(triplesTemplate);
        last = triples;
        ACTION(() => quads.push(triples));
      });
    });

    return ACTION(() => C.astFactory.wrap(quads, C.astFactory.sourceLocation(quads.at(0), last)));
  },
  gImpl: generatorRules.quads.gImpl,
};

/**
 * [[51]](https://www.w3.org/TR/sparql11-query/#rQuadsNotTriples)
 */
export const quadsNotTriples: SparqlRule<'quadsNotTriples', GraphQuads> = <const> {
  name: 'quadsNotTriples',
  impl: ({ ACTION, SUBRULE1, CONSUME, OPTION }) => (C) => {
    const graph = CONSUME(l.graph.graph);
    const name = SUBRULE1(varOrIri);
    CONSUME(l.symbols.LCurly);
    const triples = OPTION(() => SUBRULE1(triplesTemplate));
    const close = CONSUME(l.symbols.RCurly);

    return ACTION(() => C.astFactory.graphQuads(
      name,
      triples ?? C.astFactory.patternBgp([], C.astFactory.sourceLocation()),
      C.astFactory.sourceLocation(graph, close),
    ));
  },
  gImpl: generatorRules.quadsNotTriples.gImpl,
};

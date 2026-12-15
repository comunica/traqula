import type {
  GraphQuads,
  GraphRef,
  GraphRefSpecific,
  Quads,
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
  SparqlGeneratorRule,
} from '@traqula/ast-sparql-1-1';
import type { Wrap } from '@traqula/core-ast';
import { traqulaIndentation, unCapitalize } from '@traqula/core-ast';
import { usingClauseStar } from './dataSetClause.js';
import { prologue, varOrTerm } from './general.js';
import { iri } from './literals.js';
import { triplesBlock } from './tripleBlock.js';
import { groupGraphPattern } from './whereClause.js';

/**
 * [[29]](https://www.w3.org/TR/sparql11-query/#rUpdate)
 */
export const update: SparqlGeneratorRule<'update', Update> = <const> {
  name: 'update',
  gImpl: ({ SUBRULE, PRINT, NEW_LINE }) => (ast, { astFactory: F }) => {
    const [ head, ...tail ] = ast.updates;
    if (head) {
      SUBRULE(prologue, head.context);
      if (head.operation) {
        SUBRULE(update1, head.operation);
      }
    }
    for (const update of tail) {
      F.printFilter(ast, () => {
        PRINT(';');
        NEW_LINE();
      });
      SUBRULE(prologue, update.context);
      if (update.operation) {
        SUBRULE(update1, update.operation);
      }
    }
  },
};

/**
 * [[30]](https://www.w3.org/TR/sparql11-query/#rUpdate1)
 */
export const update1: SparqlGeneratorRule<'update1', UpdateOperation> = <const> {
  name: 'update1',
  gImpl: ({ SUBRULE }) => (ast) => {
    switch (ast.subType) {
      case ('load'):
        SUBRULE(load, ast);
        break;
      case ('clear'):
        SUBRULE(clear, ast);
        break;
      case ('drop'):
        SUBRULE(drop, ast);
        break;
      case ('add'):
        SUBRULE(add, ast);
        break;
      case ('move'):
        SUBRULE(move, ast);
        break;
      case ('copy'):
        SUBRULE(copy, ast);
        break;
      case ('create'):
        SUBRULE(create, ast);
        break;
      case ('insertdata'):
        SUBRULE(insertData, ast);
        break;
      case ('deletedata'):
        SUBRULE(deleteData, ast);
        break;
      case ('deletewhere'):
        SUBRULE(deleteWhere, ast);
        break;
      case ('modify'):
        SUBRULE(modify, ast);
        break;
    }
  },
};

/**
 * [[31]](https://www.w3.org/TR/sparql11-query/#rLoad)
 */
export const load: SparqlGeneratorRule<'load', UpdateOperationLoad> = <const> {
  name: 'load',
  gImpl: ({ SUBRULE, PRINT_WORD, PRINT_ON_EMPTY }) => (ast, { astFactory: F }) => {
    F.printFilter(ast, () => {
      PRINT_ON_EMPTY('LOAD ');
      if (ast.silent) {
        PRINT_WORD('SILENT');
      }
    });
    SUBRULE(iri, ast.source);
    if (ast.destination) {
      F.printFilter(ast, () => PRINT_WORD('INTO'));
      SUBRULE(graphRefAll, ast.destination);
    }
  },
};

/**
 * [[34]](https://www.w3.org/TR/sparql11-query/#rCreate)
 */
export const create: SparqlGeneratorRule<'create', UpdateOperationCreate> = <const> {
  name: 'create',
  gImpl: ({ SUBRULE, PRINT_WORD, PRINT_ON_EMPTY }) => (ast, { astFactory: F }) => {
    F.printFilter(ast, () => {
      PRINT_ON_EMPTY('CREATE ');
      if (ast.silent) {
        PRINT_WORD('SILENT');
      }
    });
    SUBRULE(graphRefAll, ast.destination);
  },
};

/**
 * [[41]](https://www.w3.org/TR/sparql11-query/#rModify)
 */
export const modify: SparqlGeneratorRule<'modify', UpdateOperationModify> = <const> {
  name: 'modify',
  gImpl: ({ SUBRULE, PRINT_WORDS, PRINT_ON_EMPTY, NEW_LINE }) => (ast, C) => {
    const { astFactory: F, indentInc } = C;
    if (ast.graph) {
      F.printFilter(ast, () => PRINT_WORDS('WITH'));
      SUBRULE(iri, ast.graph);
    }
    // Modify needs at least one template: print an empty DELETE template when both are empty.
    if (ast.delete.length > 0 || ast.insert.length === 0) {
      F.printFilter(ast, () => {
        C[traqulaIndentation] += indentInc;
        PRINT_WORDS('DELETE', '{');
        NEW_LINE();
      });
      SUBRULE(quads, F.wrap(ast.delete, ast.loc));
      F.printFilter(ast, () => {
        C[traqulaIndentation] -= indentInc;
        PRINT_ON_EMPTY('}');
        NEW_LINE();
      });
    }
    if (ast.insert.length > 0) {
      F.printFilter(ast, () => {
        C[traqulaIndentation] += indentInc;
        PRINT_WORDS('INSERT', '{');
        NEW_LINE();
      });
      SUBRULE(quads, F.wrap(ast.insert, ast.loc));
      F.printFilter(ast, () => {
        C[traqulaIndentation] -= indentInc;
        PRINT_ON_EMPTY('} ');
        NEW_LINE();
      });
    }
    SUBRULE(usingClauseStar, ast.from);
    F.printFilter(ast, () => PRINT_WORDS('WHERE'));
    SUBRULE(groupGraphPattern, ast.where);
  },
};

/**
 * [[46]](https://www.w3.org/TR/sparql11-query/#rGraphRef)
 */
export const graphRef: SparqlGeneratorRule<'graphRef', GraphRefSpecific> = <const> {
  name: 'graphRef',
  gImpl: ({ SUBRULE, PRINT_WORD }) => (ast, { astFactory: F }) => {
    F.printFilter(ast, () => PRINT_WORD('GRAPH'));
    SUBRULE(iri, ast.graph);
  },
};

/**
 * [[47]](https://www.w3.org/TR/sparql11-query/#rGraphRefAll)
 */
export const graphRefAll: SparqlGeneratorRule<'graphRefAll', GraphRef> = <const> {
  name: 'graphRefAll',
  gImpl: ({ SUBRULE, PRINT_WORD }) => (ast, { astFactory: F }) => {
    if (F.isGraphRefSpecific(ast)) {
      SUBRULE(graphRef, ast);
    } else if (F.isGraphRefDefault(ast)) {
      F.printFilter(ast, () => PRINT_WORD('DEFAULT'));
    } else if (F.isGraphRefNamed(ast)) {
      F.printFilter(ast, () => PRINT_WORD('NAMED'));
    } else {
      F.printFilter(ast, () => PRINT_WORD('ALL'));
    }
  },
};

/**
 * [[50]](https://www.w3.org/TR/sparql11-query/#rQuads)
 */
export const quads: SparqlGeneratorRule<'quads', Wrap<Quads[]>> = <const> {
  name: 'quads',
  gImpl: ({ SUBRULE }) => (ast, { astFactory: F }) => {
    for (const quad of ast.val) {
      if (F.isPattern(quad)) {
        SUBRULE(triplesBlock, quad);
      } else {
        SUBRULE(quadsNotTriples, quad);
      }
    }
  },
};

/**
 * [[51]](https://www.w3.org/TR/sparql11-query/#rQuadsNotTriples)
 */
export const quadsNotTriples: SparqlGeneratorRule<'quadsNotTriples', GraphQuads> = <const> {
  name: 'quadsNotTriples',
  gImpl: ({ SUBRULE, PRINT_WORD, NEW_LINE, PRINT_ON_OWN_LINE }) => (ast, C) => {
    const { astFactory: F, indentInc } = C;
    F.printFilter(ast, () => PRINT_WORD('GRAPH'));
    SUBRULE(varOrTerm, ast.graph);
    F.printFilter(ast, () => {
      C[traqulaIndentation] += indentInc;
      PRINT_WORD('{');
      NEW_LINE();
    });
    SUBRULE(triplesBlock, ast.triples);
    F.printFilter(ast, () => {
      C[traqulaIndentation] -= indentInc;
      PRINT_ON_OWN_LINE('}');
    });
  },
};

export function clearOrDrop<T extends 'Clear' | 'Drop'>(operationName: T):
SparqlGeneratorRule<Uncapitalize<T>, UpdateOperationClear | UpdateOperationDrop> {
  const operation = { name: operationName };
  return {
    name: unCapitalize(operation.name),
    gImpl: ({ SUBRULE, PRINT_WORD, PRINT_ON_EMPTY }) => (ast, { astFactory: F }) => {
      F.printFilter(ast, () => {
        PRINT_ON_EMPTY(operation.name.toUpperCase(), ' ');
        if (ast.silent) {
          PRINT_WORD('SILENT');
        }
      });
      SUBRULE(graphRefAll, ast.destination);
    },
  };
}

/**
 * [[32]](https://www.w3.org/TR/sparql11-query/#rClear)
 */
export const clear = clearOrDrop('Clear');

/**
 * [[33]](https://www.w3.org/TR/sparql11-query/#rDrop)
 */
export const drop = clearOrDrop('Drop');

export function copyMoveAddOperation<T extends 'Copy' | 'Move' | 'Add'>(operationName: T):
SparqlGeneratorRule<Uncapitalize<T>, UpdateOperationAdd | UpdateOperationMove | UpdateOperationCopy> {
  const operation = { name: operationName };
  return {
    name: unCapitalize(operation.name),
    gImpl: ({ SUBRULE, PRINT_WORD, PRINT_ON_EMPTY }) => (ast, { astFactory: F }) => {
      F.printFilter(ast, () => {
        PRINT_ON_EMPTY(operation.name.toUpperCase(), ' ');
        if (ast.silent) {
          PRINT_WORD('SILENT');
        }
      });
      SUBRULE(graphRefAll, ast.source);
      F.printFilter(ast, () => PRINT_WORD('TO'));
      SUBRULE(graphRefAll, ast.destination);
    },
  };
}

/**
 * [[35]](https://www.w3.org/TR/sparql11-query/#rAdd)
 */
export const add = copyMoveAddOperation('Add');

/**
 * [[36]](https://www.w3.org/TR/sparql11-query/#rMove)
 */
export const move = copyMoveAddOperation('Move');

/**
 * [[37]](https://www.w3.org/TR/sparql11-query/#rCopy)
 */
export const copy = copyMoveAddOperation('Copy');

export function insertDeleteDelWhere<T extends string>(
  name: T,
  subType: 'insertdata' | 'deletedata' | 'deletewhere',
): SparqlGeneratorRule<T, UpdateOperationInsertData | UpdateOperationDeleteData | UpdateOperationDeleteWhere> {
  return {
    name,
    gImpl: ({ SUBRULE, PRINT_WORD, PRINT_ON_EMPTY, PRINT_ON_OWN_LINE, NEW_LINE }) => (ast, C) => {
      const { astFactory: F, indentInc } = C;
      F.printFilter(ast, () => {
        if (subType === 'insertdata') {
          PRINT_ON_EMPTY('INSERT DATA ');
        } else if (subType === 'deletedata') {
          PRINT_ON_EMPTY('DELETE DATA ');
        } else {
          PRINT_ON_EMPTY('DELETE WHERE ');
        }
        C[traqulaIndentation] += indentInc;
        PRINT_WORD('{');
        NEW_LINE();
      });
      SUBRULE(quads, F.wrap(ast.data, ast.loc));
      F.printFilter(ast, () => {
        C[traqulaIndentation] -= indentInc;
        PRINT_ON_OWN_LINE('}');
      });
    },
  };
}

/**
 * [[38]](https://www.w3.org/TR/sparql11-query/#rInsertData)
 */
export const insertData = insertDeleteDelWhere('insertData', 'insertdata');

/**
 * [[39]](https://www.w3.org/TR/sparql11-query/#rDeleteData)
 */
export const deleteData = insertDeleteDelWhere('deleteData', 'deletedata');

/**
 * [[40]](https://www.w3.org/TR/sparql11-query/#rDeleteWhere)
 */
export const deleteWhere = insertDeleteDelWhere('deleteWhere', 'deletewhere');

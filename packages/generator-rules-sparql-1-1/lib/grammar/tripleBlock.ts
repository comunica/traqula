import type {
  PatternBgp,
  Term,
  TripleCollection,
  TripleCollectionBlankNodeProperties,
  TripleCollectionList,
  SparqlGeneratorRule,
} from '@traqula/ast-sparql-1-1';
import { traqulaIndentation } from '@traqula/core-ast';
import { varOrTerm } from './general.js';
import { pathGenerator } from './propertyPaths.js';

/**
 * [[55]](https://www.w3.org/TR/sparql11-query/#rTriplesBlock)
 */
export const triplesBlock: SparqlGeneratorRule<'triplesBlock', PatternBgp> = <const> {
  name: 'triplesBlock',
  gImpl: ({ SUBRULE, PRINT_WORD, HANDLE_LOC, NEW_LINE }) => (ast, { astFactory: F }) => {
    for (const [ index, triple ] of ast.triples.entries()) {
      HANDLE_LOC(triple, () => {
        const nextTriple = ast.triples.at(index + 1);
        if (F.isTripleCollection(triple)) {
          SUBRULE(graphNodePath, triple);
          // A top level tripleCollection block means that it is not used as the subject of another triple
          // (if it were, the grammar would have set it as the subject of the next triple instead of a standalone item).
          F.printFilter(triple, () => {
            PRINT_WORD('.');
            NEW_LINE();
          });
        } else {
          // Subject
          SUBRULE(graphNodePath, triple.subject);
          F.printFilter(triple, () => PRINT_WORD(''));
          // Predicate
          if (F.isTerm(triple.predicate) && F.isTermVariable(triple.predicate)) {
            SUBRULE(varOrTerm, triple.predicate);
          } else {
            SUBRULE(pathGenerator, triple.predicate, undefined);
          }
          F.printFilter(triple, () => PRINT_WORD(''));
          // Object
          SUBRULE(graphNodePath, triple.object);

          // If no more things, or a top level collection (only possible if new block was part), or new subject: add DOT
          if (nextTriple === undefined || F.isTripleCollection(nextTriple) ||
            !F.isSourceLocationNoMaterialize(nextTriple.subject.loc)) {
            F.printFilter(ast, () => {
              PRINT_WORD('.');
              NEW_LINE();
            });
          } else if (F.isSourceLocationNoMaterialize(nextTriple.predicate.loc)) {
            F.printFilter(ast, () => PRINT_WORD(','));
          } else {
            F.printFilter(ast, () => {
              PRINT_WORD(';');
              NEW_LINE();
            });
          }
        }
      });
    }
  },
};

/**
 * [[102]](https://www.w3.org/TR/sparql11-query/#rCollection)
 * [[103]](https://www.w3.org/TR/sparql11-query/#rCollectionPath)
 */
function collectionImpl<T extends string>(name: T): SparqlGeneratorRule<T, TripleCollectionList> {
  return {
    name,
    gImpl: ({ SUBRULE, PRINT_WORD }) => (ast, { astFactory: F }) => {
      F.printFilter(ast, () => PRINT_WORD('('));
      // Only every 2 triple is relevant. The odd triples are linking triples.
      for (const [ idx, triple ] of ast.triples.entries()) {
        if (idx % 2 === 0) {
          // Separate the items, otherwise `( ?a ex:b )` would be generated as `( ?aex:b )`
          F.printFilter(ast, () => PRINT_WORD(''));
          SUBRULE(graphNodePath, triple.object);
        }
      }
      F.printFilter(ast, () => PRINT_WORD(')'));
    },
  };
}
export const collection = collectionImpl('collection');
export const collectionPath = collectionImpl('collectionPath');

/**
 * [[98]](https://www.w3.org/TR/sparql11-query/#rTriplesNode)
 * [[100]](https://www.w3.org/TR/sparql11-query/#rTriplesNodePath)
 */
function triplesNodeImpl<T extends string>(name: T): SparqlGeneratorRule<T, TripleCollection> {
  return <const>{
    name,
    gImpl: ({ SUBRULE }) => ast => ast.subType === 'list' ?
      SUBRULE(collectionPath, ast) :
      SUBRULE(blankNodePropertyListPath, ast),
  };
}
export const triplesNode = triplesNodeImpl('triplesNode');
export const triplesNodePath = triplesNodeImpl('triplesNodePath');

/**
 * [[99]](https://www.w3.org/TR/sparql11-query/#rBlankNodePropertyList)
 * [[101]](https://www.w3.org/TR/sparql11-query/#rBlankNodePropertyListPath)
 */
function blankNodePropertyListImpl<T extends string>(name: T):
SparqlGeneratorRule<T, TripleCollectionBlankNodeProperties> {
  return {
    name,
    gImpl: ({ SUBRULE, PRINT, PRINT_WORD, HANDLE_LOC, PRINT_ON_EMPTY, NEW_LINE }) => (ast, c) => {
      const { astFactory: F, indentInc } = c;
      F.printFilter(ast, () => {
        c[traqulaIndentation] += indentInc;
        PRINT('[');
        NEW_LINE();
      });
      for (const triple of ast.triples) {
        HANDLE_LOC(triple, () => {
          // Predicate
          if (F.isTerm(triple.predicate) && F.isTermVariable(triple.predicate)) {
            SUBRULE(varOrTerm, triple.predicate);
          } else {
            SUBRULE(pathGenerator, triple.predicate, undefined);
          }
          F.printFilter(triple, () => PRINT_WORD(''));
          // Object
          SUBRULE(graphNodePath, triple.object);

          F.printFilter(ast, () => {
            PRINT_WORD(';');
            NEW_LINE();
          });
        });
      }
      F.printFilter(ast, () => {
        c[traqulaIndentation] -= indentInc;
        PRINT_ON_EMPTY(']');
      });
    },
  };
}
export const blankNodePropertyList = blankNodePropertyListImpl('blankNodePropertyList');
export const blankNodePropertyListPath = blankNodePropertyListImpl('blankNodePropertyListPath');

/**
 * [[103]](https://www.w3.org/TR/sparql11-query/#rGraphNode)
 * [[105]](https://www.w3.org/TR/sparql11-query/#rGraphNodePath)
 */
function graphNodeImpl<T extends string>(name: T, allowPaths: boolean):
SparqlGeneratorRule<T, Term | TripleCollection> {
  const triplesNodeRule = allowPaths ? triplesNodePath : triplesNode;
  return {
    name,
    gImpl: ({ SUBRULE }) => (ast, { astFactory: F }) => {
      if (F.isTerm(ast)) {
        SUBRULE(varOrTerm, ast);
      } else {
        SUBRULE(triplesNodeRule, ast);
      }
    },
  };
}
export const graphNode = graphNodeImpl('graphNode', false);
export const graphNodePath = graphNodeImpl('graphNodePath', true);

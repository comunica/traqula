import type * as T11 from '@traqula/ast-sparql-1-1';

import type {
  Annotation,
  ContextDefinition,
  ContextDefinitionVersion,
  GraphNode,
  GraphTerm,
  PatternBgp,
  TermTriple,
  TripleCollectionBlankNodeProperties,
  TripleCollectionReifiedTriple,
  TripleNesting,
  SparqlGeneratorRule,
} from '@traqula/ast-sparql-1-2';
import { traqulaIndentation } from '@traqula/core-ast';
import { gram as generatorRules11 } from '@traqula/generator-rules-sparql-1-1';

/**
 *[[7]](https://www.w3.org/TR/sparql12-query/#rVersionDecl)
 */
export const versionDecl: SparqlGeneratorRule<'versionDecl', ContextDefinitionVersion> = <const> {
  name: 'versionDecl',
  gImpl: ({ PRINT_ON_OWN_LINE }) => (ast, { astFactory: F }) => {
    F.printFilter(ast, () => {
      PRINT_ON_OWN_LINE('VERSION ', `${generatorRules11.stringEscapedLexical(ast.version)}`);
    });
  },
};

/**
 * OVERRIDING RULE {@link generatorRules11.prologue}
 * [[4]](https://www.w3.org/TR/sparql12-query/#rPrologue)
 */
export const prologue: SparqlGeneratorRule<'prologue', ContextDefinition[]> = <const> {
  name: 'prologue',
  gImpl: ({ SUBRULE }) => (ast, { astFactory: F }) => {
    for (const context of ast) {
      if (F.isContextDefinitionBase(context)) {
        SUBRULE(generatorRules11.baseDecl, context);
      } else if (F.isContextDefinitionPrefix(context)) {
        SUBRULE(generatorRules11.prefixDecl, context);
      } else {
        SUBRULE(versionDecl, context);
      }
    }
  },
};

/**
 * OVERRIDING RULE: {@link generatorRules11.graphNodePath}.
 * [[114]](https://www.w3.org/TR/sparql12-query/#rGraphNodePath)
 */
export const graphNodePath: SparqlGeneratorRule<'graphNodePath', GraphNode> = <const> {
  name: 'graphNodePath',
  gImpl: ($) => {
    const graphNodePath11 = generatorRules11.graphNodePath.gImpl($);
    return (ast, C) => {
      if (C.astFactory.isTripleCollectionReifiedTriple(ast)) {
        $.SUBRULE(reifiedTriple, ast);
      } else {
        graphNodePath11(<T11.Term | T11.TripleCollection> ast, C);
      }
    };
  },
};

/**
 * [[116]](https://www.w3.org/TR/sparql12-query/#rReifiedTriple)
 */
export const reifiedTriple: SparqlGeneratorRule<'reifiedTriple', TripleCollectionReifiedTriple> = <const> {
  name: 'reifiedTriple',
  gImpl: ({ SUBRULE, PRINT_WORD }) => (ast, { astFactory: F }) => {
    F.printFilter(ast, () => PRINT_WORD('<<'));
    const triple = ast.triples[0];
    SUBRULE(graphNodePath, triple.subject);

    F.printFilter(ast, () => PRINT_WORD(''));
    if (F.isPathPure(triple.predicate)) {
      SUBRULE(generatorRules11.pathGenerator, triple.predicate, undefined);
    } else {
      SUBRULE(graphNodePath, triple.predicate);
    }

    F.printFilter(ast, () => PRINT_WORD(''));
    SUBRULE(graphNodePath, triple.object);

    SUBRULE(annotationPath, [ F.wrap(ast.identifier, ast.identifier.loc) ]);
    F.printFilter(ast, () => PRINT_WORD('>>'));
  },
};

/**
 * [[119]](https://www.w3.org/TR/sparql12-query/#rTripleTerm)
 */
export const tripleTerm: SparqlGeneratorRule<'tripleTerm', TermTriple> = <const> {
  name: 'tripleTerm',
  gImpl: ({ SUBRULE, PRINT_WORD }) => (ast, { astFactory: F }) => {
    F.printFilter(ast, () => PRINT_WORD('<<('));
    SUBRULE(graphNodePath, ast.subject);
    F.printFilter(ast, () => PRINT_WORD(''));
    SUBRULE(graphNodePath, ast.predicate);
    F.printFilter(ast, () => PRINT_WORD(''));
    SUBRULE(graphNodePath, ast.object);
    F.printFilter(ast, () => PRINT_WORD(')>>'));
  },
};

/**
 * OVERRIDING RULE: {@link generatorRules11.triplesBlock}.
 */
export const generateTriplesBlock: SparqlGeneratorRule<'triplesBlock', PatternBgp> = {
  name: 'triplesBlock',
  gImpl: ({ SUBRULE, PRINT_WORD, NEW_LINE, HANDLE_LOC }) => (ast, { astFactory: F }) => {
    for (const [ index, triple ] of ast.triples.entries()) {
      HANDLE_LOC(triple, () => {
        const nextTriple = ast.triples.at(index + 1);
        if (F.isTripleCollection(triple)) {
          SUBRULE(graphNodePath, triple);
          // A top level tripleCollection block means that it is either not used in a triple
          //   - or is the subject of a triple. In case it is the subject,
          //   the identifier of the block will be the subject of the next triple and that subject is not materialized.
          const isSubjectOfTriple = nextTriple?.type === 'triple' &&
            F.isSourceLocationNoMaterialize(nextTriple.subject.loc);
          if (!isSubjectOfTriple) {
            F.printFilter(triple, () => {
              PRINT_WORD('.');
              NEW_LINE();
            });
          }
        } else {
          // Subject
          SUBRULE(graphNodePath, triple.subject);
          F.printFilter(ast, () => PRINT_WORD(''));
          // Predicate
          if (F.isPathPure(triple.predicate)) {
            SUBRULE(generatorRules11.pathGenerator, triple.predicate, undefined);
          } else {
            SUBRULE(graphNodePath, triple.predicate);
          }
          F.printFilter(ast, () => PRINT_WORD(''));
          // Object
          SUBRULE(graphNodePath, triple.object);
          SUBRULE(annotationPath, triple.annotations ?? []);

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
 * OVERRIDING RULE: {@link generatorRules11.graphTerm}.
 * No retyping is needed since the return type is the same
 * [[149]](https://www.w3.org/TR/sparql12-query/#rRDFLiteral)
 */
export const generateGraphTerm: SparqlGeneratorRule<'graphTerm', GraphTerm> = {
  name: 'graphTerm',
  gImpl: ($) => {
    const graphTerm11 = generatorRules11.graphTerm.gImpl($);
    return (ast, C) => {
      if (C.astFactory.isTermTriple(ast)) {
        $.SUBRULE(tripleTerm, ast);
      } else {
        graphTerm11(ast, C);
      }
    };
  },
};

function annotationImpl<T extends string>(name: T): SparqlGeneratorRule<T, Annotation[]> {
  return <const> {
    name,
    gImpl: ({ SUBRULE, PRINT_WORD }) => (ast, { astFactory: F }) => {
      for (const annotation of ast) {
        if (F.isTripleCollectionBlankNodeProperties(annotation)) {
          SUBRULE(annotationBlockPath, annotation);
        } else {
          F.printFilter(annotation, () => PRINT_WORD('~'));
          SUBRULE(graphNodePath, annotation.val);
        }
      }
    },
  };
}
/**
 * [[109]](https://www.w3.org/TR/sparql12-query/#rAnnotationPath)
 */
export const annotationPath = annotationImpl('annotationPath');
/**
 * [[111]](https://www.w3.org/TR/sparql12-query/#rAnnotation)
 */
export const annotation = annotationImpl('annotation');

function annotationBlockImpl<T extends string>(name: T): SparqlGeneratorRule<T, TripleCollectionBlankNodeProperties> {
  return <const> {
    name,
    gImpl: ({ SUBRULE, PRINT_WORD, HANDLE_LOC, NEW_LINE, PRINT_ON_OWN_LINE }) => (ast, C) => {
      const { astFactory: F, indentInc } = C;
      F.printFilter(ast, () => {
        PRINT_WORD('{|');
        if (ast.triples.length > 1) {
          C[traqulaIndentation] += indentInc;
          NEW_LINE();
        }
      });

      function printTriple(triple: TripleNesting): void {
        HANDLE_LOC(triple, () => {
          if (F.isTerm(triple.predicate)) {
            SUBRULE(graphNodePath, triple.predicate);
          } else {
            SUBRULE(generatorRules11.pathGenerator, triple.predicate, undefined);
          }
          F.printFilter(triple, () => PRINT_WORD(''));
          SUBRULE(graphNodePath, triple.object);
        });
      }

      const [ head, ...tail ] = ast.triples;
      printTriple(head);
      for (const triple of tail) {
        F.printFilter(ast, () => {
          PRINT_WORD(';');
          NEW_LINE();
        });
        printTriple(triple);
      }

      F.printFilter(ast, () => {
        if (ast.triples.length > 1) {
          PRINT_ON_OWN_LINE('|}');
        } else {
          PRINT_WORD('|}');
        }
      });
    },
  };
}
/**
 * [[110]](https://www.w3.org/TR/sparql12-query/#rAnnotationBlockPath)
 */
export const annotationBlockPath = annotationBlockImpl('annotationBlockPath');
/**
 * [[112]](https://www.w3.org/TR/sparql12-query/#rAnnotationBlock)
 */
export const annotationBlock = annotationBlockImpl('annotationBlock');

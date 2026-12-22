import type * as RDF from '@rdfjs/types';
import type * as Algebra from '@traqula/algebra-types-sparql/sparql-1-1';
import type { BasicGraphPattern, PathPure, TripleCollection, TripleNesting } from '@traqula/ast-sparql-1-1';
import { isNode } from '@traqula/core-ast';
import type { AlgebraContext, AlgebraIndir, FlattenedTriple } from './core.js';
import { isVariable, types } from './core.js';
import { generateFreshVar, translateTerm } from './general.js';

export const translateTripleCollection:
AlgebraIndir<'translateTripleCollection', void, [TripleCollection, FlattenedTriple[]]> = {
  name: 'translateTripleCollection',
  fun: ({ SUBRULE }) => (_, collection, result) => {
    SUBRULE(translateBasicGraphPattern, collection.triples, result);
  },
};

/**
 * When flattening, nested subject triples first, followed by nested object triples, lastly the current tripple.
 */
export const translateBasicGraphPattern:
AlgebraIndir<'translateBasicGraphPattern', void, [BasicGraphPattern, FlattenedTriple[]]> = {
  name: 'translateBasicGraphPattern',
  fun: ({ SUBRULE }) => ({ astFactory: F }, triples, result) => {
    for (const triple of triples) {
      if (F.isTripleCollection(triple)) {
        SUBRULE(translateTripleCollection, triple, result);
      } else {
        SUBRULE(translateTripleNesting, triple, result);
      }
    }
  },
};

/**
 * Generates: everything for the subject collection + everything for the object collection + itself
 */
export const translateTripleNesting:
AlgebraIndir<'translateTripleNesting', void, [TripleNesting, FlattenedTriple[]]> = {
  name: 'translateTripleNesting',
  fun: ({ SUBRULE }) => ({ astFactory: F }, triple, result) => {
    let subject: RDF.Term;
    let predicate: RDF.Term | PathPure;
    let object: RDF.Term;
    if (F.isTripleCollection(triple.subject)) {
      SUBRULE(translateTripleCollection, triple.subject, result);
      subject = SUBRULE(translateTerm, triple.subject.identifier);
    } else {
      subject = SUBRULE(translateTerm, triple.subject);
    }

    if (F.isPathPure(triple.predicate)) {
      predicate = triple.predicate;
    } else {
      predicate = SUBRULE(translateTerm, triple.predicate);
    }

    if (F.isTripleCollection(triple.object)) {
      SUBRULE(translateTripleCollection, triple.object, result);
      object = SUBRULE(translateTerm, triple.object.identifier);
    } else {
      object = SUBRULE(translateTerm, triple.object);
    }

    result.push({
      subject,
      predicate,
      object,
    });
  },
};

/**
 * Per context, the positions of each variable name in the variable lists of projections and groups that
 * {@link variablePositions} copied. Nested GRAPH patterns each check, rename and add a variable in all projections and
 * groups below them, which took time linear in the number of variables each time, so quadratic time overall.
 * As toAlgebra creates a context per call, a list changed after a translation is not read with outdated positions;
 * when calling recurseGraph with a context of your own, do not change the variables of its result in between.
 */
const copiedVariablePositions = new WeakMap<AlgebraContext, WeakMap<RDF.Variable[], Map<string, number[]>>>();

/**
 * Returns the positions of each variable name in the variables of a projection or group.
 * The first time, the variables are copied, so they can be changed in place without changing a list shared elsewhere.
 */
function variablePositions(c: AlgebraContext, algOp: Algebra.Project | Algebra.Group): Map<string, number[]> {
  let lists = copiedVariablePositions.get(c);
  if (lists === undefined) {
    lists = new WeakMap();
    copiedVariablePositions.set(c, lists);
  }
  let positions = lists.get(algOp.variables);
  if (positions === undefined) {
    algOp.variables = [ ...algOp.variables ];
    positions = new Map();
    for (const [ index, variable ] of algOp.variables.entries()) {
      const variablePositions = positions.get(variable.value);
      if (variablePositions === undefined) {
        positions.set(variable.value, [ index ]);
      } else {
        variablePositions.push(index);
      }
    }
    lists.set(algOp.variables, positions);
  }
  return positions;
}

/**
 * Returns the positions of a term in the variables of a projection or group, if it is a variable in them.
 */
function positionsOf(c: AlgebraContext, algOp: Algebra.Project | Algebra.Group, term: RDF.Term): number[] | undefined {
  return isVariable(term) ? variablePositions(c, algOp).get(term.value) : undefined;
}

/**
 * GRAPH joins the result of a subquery with the graph name (18.5),
 * so the subquery has to project, and group by, the graph variable.
 */
function addGraphVariable(c: AlgebraContext, algOp: Algebra.Project | Algebra.Group, graph: RDF.Term): void {
  if (isVariable(graph) && positionsOf(c, algOp, graph) === undefined) {
    variablePositions(c, algOp).set(graph.value, [ algOp.variables.length ]);
    algOp.variables.push(graph);
  }
}

/**
 * Replaces the graph variable in the variables of a projection or group, keeping their order.
 */
function replaceGraphVariable(
  c: AlgebraContext,
  algOp: Algebra.Project | Algebra.Group,
  graph: RDF.Term,
  replacement: RDF.Variable,
): void {
  const graphPositions = positionsOf(c, algOp, graph);
  if (graphPositions !== undefined) {
    for (const index of graphPositions) {
      algOp.variables[index] = replacement;
    }
    const positions = variablePositions(c, algOp);
    positions.delete(graph.value);
    positions.set(replacement.value, graphPositions);
  }
}

/**
 * Translate terms to be of some graph
 * @param c algebraContext
 * @param algOp algebra operation to translate
 * @param graph that should be assigned to the triples in algOp
 * @param replacement used for replacing shadowed variables.
 */
export const recurseGraph:
AlgebraIndir<'recurseGraph', Algebra.Operation, [Algebra.Operation, RDF.Term, RDF.Variable | undefined]> = {
  name: 'recurseGraph',
  fun: ({ SUBRULE }) => (c, algOp, graph, replacement) => {
    const { algebraFactory: AF } = c;
    if (algOp.type === types.GRAPH) {
      if (replacement) {
        // At this point we would lose track of the replacement which would result in incorrect results
        // This would indicate the library is not being used as intended though
        throw new Error('Recursing through nested GRAPH statements with a replacement is impossible.');
      }
      // In case there were nested GRAPH statements that were not recursed yet for some reason
      algOp = SUBRULE(recurseGraph, algOp.input, algOp.name, undefined);
    } else if (algOp.type === types.SERVICE) {
      // Service blocks are not affected by enclosing GRAPH statements, so nothing is modified in this block.
      // See https://github.com/joachimvh/SPARQLAlgebra.js/pull/104#issuecomment-1838016303
    } else if (algOp.type === types.BGP) {
      algOp.patterns = algOp.patterns.map((quad) => {
        if (replacement) {
          if (quad.subject.equals(graph)) {
            quad.subject = replacement;
          }
          if (quad.predicate.equals(graph)) {
            quad.predicate = replacement;
          }
          if (quad.object.equals(graph)) {
            quad.object = replacement;
          }
        }
        if (quad.graph.termType === 'DefaultGraph') {
          quad.graph = graph;
        }
        return quad;
      });
    } else if (algOp.type === types.PATH) {
      if (replacement) {
        if (algOp.subject.equals(graph)) {
          algOp.subject = replacement;
        }
        if (algOp.object.equals(graph)) {
          algOp.object = replacement;
        }
      }
      if (algOp.graph.termType === 'DefaultGraph') {
        algOp.graph = graph;
      }
    } else if (algOp.type === types.PROJECT && !replacement) {
      // Need to replace variables in subqueries should the graph also be a variable of the same name
      // unless the subquery projects that variable
      if (positionsOf(c, algOp, graph) === undefined) {
        replacement = SUBRULE(generateFreshVar);
      }
      algOp.input = SUBRULE(recurseGraph, algOp.input, graph, replacement);
      addGraphVariable(c, algOp, graph);
    } else if (algOp.type === types.EXTEND && !replacement) {
      // This can happen if the query extends an expression to the name of the graph
      // since the extend happens here there should be no further occurrences of this name
      // if there are it's the same situation as above
      if (algOp.variable.equals(graph)) {
        replacement = SUBRULE(generateFreshVar);
        // The quads already bind the graph variable, so filter instead of extending it (18.5).
        // COALESCE keeps solutions where the expression errors, as those left the variable unbound.
        const graphExpression = AF.createTermExpression(algOp.variable);
        return AF.createFilter(
          SUBRULE(recurseGraph, algOp.input, graph, replacement),
          AF.createOperatorExpression('=', [
            AF.createOperatorExpression('coalesce', [ algOp.expression, graphExpression ]),
            graphExpression,
          ]),
        );
      }
      algOp.input = SUBRULE(recurseGraph, algOp.input, graph, replacement);
    } else if (algOp.type === types.MINUS && graph.termType === 'Variable') {
      algOp.graphScopeVar = graph;
      algOp.input = [
        SUBRULE(recurseGraph, algOp.input[0], graph, replacement),
        SUBRULE(recurseGraph, algOp.input[1], graph, replacement),
      ];
    } else {
      const hasVariableList = algOp.type === types.PROJECT || algOp.type === types.GROUP;
      for (const [ key, value ] of Object.entries(algOp)) {
        const castedKey = <keyof typeof algOp> key;
        if (hasVariableList && key === 'variables') {
          // Handled below, without visiting each variable, which leaves a variable unchanged
        } else if (Array.isArray(value)) {
          algOp[castedKey] = <any> value.map((x: any) => replacement && isVariable(x) && x.equals(graph) ?
            replacement :
            SUBRULE(recurseGraph, x, graph, replacement));
        } else if (isNode(value)) {
          // Also the operations of extensions, whose types are not known up front
          algOp[castedKey] = <any> SUBRULE(recurseGraph, <Algebra.Operation> value, graph, replacement);
        } else if (replacement && isVariable(value) && value.equals(graph)) {
          algOp[castedKey] = <any> replacement;
        }
      }
      if (algOp.type === types.PROJECT || algOp.type === types.GROUP) {
        if (replacement) {
          replaceGraphVariable(c, algOp, graph, replacement);
        }
        addGraphVariable(c, algOp, graph);
      }
      if (algOp.type === types.VALUES && replacement) {
        algOp.bindings = algOp.bindings.map(binding => Object.fromEntries(Object.entries(binding)
          .map(([ name, term ]) => [ name === graph.value ? replacement!.value : name, term ])));
      }
    }

    return algOp;
  },
};

export const translateQuad: AlgebraIndir<'translateQuad', Algebra.Pattern, [FlattenedTriple]> = {
  name: 'translateQuad',
  fun: () => ({ astFactory: F, algebraFactory: AF }, quad) => {
    if (F.isPathPure(quad.predicate)) {
      throw new Error('Trying to translate property path to quad.');
    }
    // Graphs are needed here
    return AF.createPattern(quad.subject, quad.predicate, quad.object, (<any>quad).graph);
  },
};

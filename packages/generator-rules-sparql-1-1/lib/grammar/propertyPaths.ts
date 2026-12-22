import type { Path, SparqlGeneratorRule } from '@traqula/ast-sparql-1-1';
import { iri } from './literals.js';

export const pathGenerator: SparqlGeneratorRule<'path', Path, [boolean | undefined]> = {
  name: 'path',
  gImpl: ({ PRINT, SUBRULE }) => (ast, { astFactory: F }, braces = true) => {
    if (F.isTerm(ast) && F.isTermNamed(ast)) {
      SUBRULE(iri, ast);
    } else {
      F.printFilter(ast, () => braces && PRINT('('));
      switch (ast.subType) {
        case '|':
        case '/': {
          const [ head, ...tail ] = ast.items;
          SUBRULE(pathGenerator, head, braces);
          for (const val of tail) {
            F.printFilter(ast, () => PRINT(ast.subType));
            SUBRULE(pathGenerator, val, braces);
          }
          break;
        }
        case '^':
          F.printFilter(ast, () => PRINT('^'));
          SUBRULE(pathGenerator, ast.items[0], braces);
          break;
        case '?':
        case '*':
        case '+':
          SUBRULE(pathGenerator, ast.items[0], braces);
          F.printFilter(ast, () => PRINT(ast.subType));
          break;
        case '!':
          F.printFilter(ast, () => PRINT('!'));
          F.printFilter(ast, () => PRINT('('));
          SUBRULE(pathGenerator, ast.items[0], false);
          F.printFilter(ast, () => PRINT(')'));
          break;
      }
      F.printFilter(ast, () => braces && PRINT(')'));
    }
  },
};

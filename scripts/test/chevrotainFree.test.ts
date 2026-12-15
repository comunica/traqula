import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { describe, it } from 'vitest';

/**
 * Packages that must work without chevrotain,
 * so that users of the AST, the transformers, the algebra or the generators do not need to load it.
 */
const chevrotainFreePackages = [
  '@traqula/core-ast',
  '@traqula/ast-sparql-1-1',
  '@traqula/ast-sparql-1-2',
  '@traqula/generator-rules-sparql-1-1',
  '@traqula/generator-rules-sparql-1-2',
  '@traqula/algebra-transformations-1-1',
  '@traqula/algebra-transformations-1-2',
  '@traqula/algebra-sparql-1-1',
  '@traqula/algebra-sparql-1-2',
  '@traqula/generator-sparql-1-1',
  '@traqula/generator-sparql-1-2',
];
const forbidden = new Set([ 'chevrotain', '@traqula/chevrotain' ]);

const root = resolve(import.meta.dirname, '../..');
const packageDirs = new Map<string, string>();
for (const group of [ 'packages', 'engines' ]) {
  for (const dir of readdirSync(join(root, group))) {
    const packageJson = join(root, group, dir, 'package.json');
    if (existsSync(packageJson)) {
      const { name }: { name: string } = JSON.parse(readFileSync(packageJson, 'utf8'));
      packageDirs.set(name, join(root, group, dir));
    }
  }
}

function dependenciesOf(name: string): string[] {
  const { dependencies = {}}: { dependencies?: Record<string, string> } =
    JSON.parse(readFileSync(join(packageDirs.get(name)!, 'package.json'), 'utf8'));
  return Object.keys(dependencies);
}

/**
 * Follow the runtime dependencies of a package, and return the path to every dependency.
 */
function dependencyPaths(name: string): Map<string, string[]> {
  const paths = new Map<string, string[]>([[ name, [ name ]]]);
  const todo = [ name ];
  for (let current = todo.pop(); current !== undefined; current = todo.pop()) {
    for (const dependency of dependenciesOf(current)) {
      if (!paths.has(dependency)) {
        paths.set(dependency, [ ...paths.get(current)!, dependency ]);
        if (packageDirs.has(dependency)) {
          todo.push(dependency);
        }
      }
    }
  }
  return paths;
}

const importPattern = /(?:^|\n)\s*(?:import|export)\s[^'";]*?from\s+'([^']+)'/gu;

/**
 * Follow every import, type imports included, from the entry point of a package's source,
 * and return the path to every module specifier that leaves the workspace or is forbidden.
 */
function importPaths(name: string): Map<string, string[]> {
  const entry = join(packageDirs.get(name)!, 'lib', 'index.ts');
  const paths = new Map<string, string[]>([[ entry, [ entry ]]]);
  const external = new Map<string, string[]>();
  const todo = [ entry ];
  for (let file = todo.pop(); file !== undefined; file = todo.pop()) {
    for (const [ , specifier ] of readFileSync(file, 'utf8').matchAll(importPattern)) {
      let target: string | undefined;
      if (specifier.startsWith('.')) {
        target = resolve(dirname(file), specifier.replace(/\.js$/u, '.ts'));
      } else if (packageDirs.has(specifier) && !forbidden.has(specifier)) {
        target = join(packageDirs.get(specifier)!, 'lib', 'index.ts');
      } else if (!external.has(specifier)) {
        external.set(specifier, [ ...paths.get(file)!, specifier ]);
      }
      if (target && !paths.has(target)) {
        paths.set(target, [ ...paths.get(file)!, target ]);
        todo.push(target);
      }
    }
  }
  return external;
}

describe('chevrotain-free packages', () => {
  for (const name of chevrotainFreePackages) {
    it(`${name} does not depend on chevrotain`, ({ expect }) => {
      const reached = [ ...dependencyPaths(name).entries() ]
        .filter(([ dependency ]) => forbidden.has(dependency))
        .map(([ , path ]) => path.join(' -> '));
      expect(reached).toEqual([]);
    });

    it(`${name} does not import chevrotain`, ({ expect }) => {
      const reached = [ ...importPaths(name).entries() ]
        .filter(([ specifier ]) => forbidden.has(specifier))
        .map(([ , path ]) => path.map(file => file.replace(`${root}/`, '')).join(' -> '));
      expect(reached).toEqual([]);
    });
  }

  it('detects packages that do depend on and import chevrotain', ({ expect }) => {
    expect(dependencyPaths('@traqula/parser-sparql-1-1').get('@traqula/chevrotain')).toBeDefined();
    expect(importPaths('@traqula/parser-sparql-1-1').get('@traqula/chevrotain')).toBeDefined();
  });
});

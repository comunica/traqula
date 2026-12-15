import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { describe, it } from 'vitest';

/**
 * The only workspace packages that may load chevrotain: the parser side of traqula.
 * Every other package must work without it, so users of the AST, transformers, algebra or generators need not load it.
 */
const packagesUsingChevrotain = new Set([
  '@traqula/chevrotain',
  '@traqula/core',
  '@traqula/rules-sparql-1-1',
  '@traqula/rules-sparql-1-1-adjust',
  '@traqula/rules-sparql-1-2',
  '@traqula/parser-sparql-1-1',
  '@traqula/parser-sparql-1-1-adjust',
  '@traqula/parser-sparql-1-2',
]);
const chevrotainPackages = new Set([ 'chevrotain', '@traqula/chevrotain' ]);

interface WorkspacePackage {
  directory: string;
  dependencies: string[];
}

const rootDirectory = resolve(import.meta.dirname, '../..');
const { workspaces }: { workspaces: string[] } = JSON.parse(readFileSync(join(rootDirectory, 'package.json'), 'utf8'));
const workspacePackages = new Map<string, WorkspacePackage>();
for (const workspaceGlob of workspaces) {
  const groupDirectory = join(rootDirectory, workspaceGlob.replace(/\/\*$/u, ''));
  for (const directoryName of readdirSync(groupDirectory)) {
    const directory = join(groupDirectory, directoryName);
    const manifestPath = join(directory, 'package.json');
    if (existsSync(manifestPath)) {
      const { name, dependencies = {}}: { name: string; dependencies?: Record<string, string> } =
        JSON.parse(readFileSync(manifestPath, 'utf8'));
      workspacePackages.set(name, { directory, dependencies: Object.keys(dependencies) });
    }
  }
}

/**
 * Walk a graph breadth-first and record how each reachable node was reached.
 * @param start the node to start from.
 * @param neighboursOf the nodes directly reachable from a node.
 * @return for every reachable node, the path from the start to it.
 */
function reachablePaths(start: string, neighboursOf: (node: string) => Iterable<string>): Map<string, string[]> {
  const paths = new Map<string, string[]>([[ start, [ start ]]]);
  const queue = [ start ];
  for (let node = queue.shift(); node !== undefined; node = queue.shift()) {
    for (const neighbour of neighboursOf(node)) {
      if (!paths.has(neighbour)) {
        paths.set(neighbour, [ ...paths.get(node)!, neighbour ]);
        queue.push(neighbour);
      }
    }
  }
  return paths;
}

/**
 * Follow the runtime dependencies of a workspace package.
 * @param packageName the package to start from.
 * @return for every reachable dependency, the path of package names to it.
 */
function dependencyPaths(packageName: string): Map<string, string[]> {
  return reachablePaths(packageName, name => workspacePackages.get(name)?.dependencies ?? []);
}

/**
 * Matches `import ... from '...'` and `export ... from '...'`, side-effect imports like `import '...'`,
 * and dynamic `import('...')` and `require('...')` calls.
 * Each match holds the module specifier in exactly one of its capture groups.
 */
const importPattern = new RegExp([
  /(?:^|\n)\s*(?:import|export)\s[^'";]*?from\s+'([^']+)'/u.source,
  /(?:^|\n)\s*import\s+'([^']+)'/u.source,
  /\b(?:import|require)\(\s*'([^']+)'\s*\)/u.source,
].join('|'), 'gu');

/**
 * Follow every import, type imports included, from the source entry point of a workspace package.
 * Complements {@link dependencyPaths} by also catching imports of packages that are only devDependencies.
 * @param packageName the package to start from.
 * @return for every reachable source file and external module specifier, the path of files to it.
 */
function importPaths(packageName: string): Map<string, string[]> {
  const entryOf = (name: string): string => join(workspacePackages.get(name)!.directory, 'lib', 'index.ts');
  return reachablePaths(entryOf(packageName), (file) => {
    if (!file.endsWith('.ts')) {
      return [];
    }
    const matches = [ ...readFileSync(file, 'utf8').matchAll(importPattern) ];
    return matches.map(([ , fromSpecifier, bareSpecifier, callSpecifier ]) => {
      const specifier = fromSpecifier ?? bareSpecifier ?? callSpecifier;
      if (specifier.startsWith('.')) {
        return resolve(dirname(file), specifier.replace(/\.js$/u, '.ts'));
      }
      // A subpath import like `chevrotain/lib/x` loads chevrotain too
      const chevrotainPackage = [ ...chevrotainPackages ].find(name => specifier.startsWith(`${name}/`));
      if (chevrotainPackage) {
        return chevrotainPackage;
      }
      return workspacePackages.has(specifier) && !chevrotainPackages.has(specifier) ? entryOf(specifier) : specifier;
    });
  });
}

/**
 * Format the paths leading to chevrotain.
 * @param paths the paths of a walk.
 * @return every path that ends in chevrotain, relative to the repository root.
 */
function pathsToChevrotain(paths: Map<string, string[]>): string[] {
  return [ ...paths.entries() ]
    .filter(([ node ]) => chevrotainPackages.has(node))
    .map(([ , path ]) => path.map(node => node.replace(`${rootDirectory}/`, '')).join(' -> '));
}

describe('chevrotain-free packages', () => {
  for (const packageName of workspacePackages.keys()) {
    if (packagesUsingChevrotain.has(packageName)) {
      continue;
    }
    it(`${packageName} does not depend on chevrotain`, ({ expect }) => {
      expect(pathsToChevrotain(dependencyPaths(packageName))).toEqual([]);
    });

    it(`${packageName} does not import chevrotain`, ({ expect }) => {
      expect(pathsToChevrotain(importPaths(packageName))).toEqual([]);
    });
  }

  it('detects packages that do depend on and import chevrotain', ({ expect }) => {
    expect(pathsToChevrotain(dependencyPaths('@traqula/parser-sparql-1-1'))).not.toEqual([]);
    expect(pathsToChevrotain(importPaths('@traqula/parser-sparql-1-1'))).not.toEqual([]);
  });
});

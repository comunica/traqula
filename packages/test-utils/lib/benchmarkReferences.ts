/* eslint-disable import/no-nodejs-modules */
import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, sep } from 'node:path';
import { bench } from 'vitest';
import { regressionBenchmarkOptions } from './benchmarks.js';

/**
 * The environment variable that, set to `true`, also measures every regression benchmark on its reference release,
 * as CI does on the main branch.
 */
export const BENCHMARK_REFERENCES_VARIABLE = 'TRAQULA_BENCHMARK_REFERENCES';

/**
 * Only Traqula's own releases can be a reference, so a reference never installs an arbitrary npm package.
 * Versions must be written as npm stores them, as npm also accepts variants such as `01.5.0` for `1.5.0`.
 */
const TRAQULA_PACKAGE_NAME = /^@traqula\/[\da-z][\da-z-]*$/u;
const RELEASE_VERSION = /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-[\da-z]+(?:\.[\da-z]+)*)?$/u;

/**
 * The registry that Traqula is published to, which references are installed from whatever npm is configured with.
 */
const REGISTRY = 'https://registry.npmjs.org/';

/**
 * The modules that regression benchmarks run on: those of the current sources,
 * and those of a reference release if references are measured.
 */
export interface BenchmarkImplementations<T> {
  head: T;
  reference?: { version: string; modules: T };
}

/**
 * Pair the modules of the current sources with those of a released version of the same packages,
 * which the history of the main branch measures each regression benchmark against on the same machine,
 * as machines differ too much in speed to compare durations measured on different ones.
 * The release is only installed and loaded if the environment variable `TRAQULA_BENCHMARK_REFERENCES` is `true`.
 * @param head - The modules of the current sources, keyed by a name of choice.
 * @param referenceVersion - The released version to measure against, such as `1.5.0`.
 * @param packageNames - The package of each module in `head`.
 * @returns The modules of the current sources and, if references are measured, of the release.
 */
export function benchmarkImplementations<T extends Record<string, object>>(
  head: T,
  referenceVersion: string,
  packageNames: Record<keyof T, string>,
): BenchmarkImplementations<T> {
  const names = Object.values<string>(packageNames);
  if (!RELEASE_VERSION.test(referenceVersion)) {
    throw new Error(`The benchmark reference '${referenceVersion}' is not a released version, such as 1.5.0`);
  }
  if (names.length === 0) {
    throw new Error('A benchmark reference needs at least one package');
  }
  for (const name of names) {
    if (!TRAQULA_PACKAGE_NAME.test(name)) {
      throw new Error(`The benchmark reference package '${name}' is not a Traqula package`);
    }
  }
  if (process.env[BENCHMARK_REFERENCES_VARIABLE] !== 'true') {
    return { head };
  }
  // Loaded with Node's own require, so vitest's aliases, which redirect the imports of Traqula packages to their
  // sources, cannot replace the release, or any of its dependencies, by the code under test.
  // Real path, as Node identifies loaded modules by their real path
  const directory = realpathSync(installReference(referenceVersion, names));
  const requireReference = createRequire(join(directory, 'package.json'));
  const modules = <T> Object.fromEntries(Object.entries<string>(packageNames)
    .map(([ key, name ]) => [ key, requireReference(name) ]));
  // Node looks for a module that is missing in the installation in the node_modules directories above it,
  // which hold the packages of the workspace, so every module that the release requires must be in its installation.
  // The modules it requires are followed, rather than the newly loaded ones, as the current sources may have loaded
  // the same module before.
  const pendingModules = names.map(name => <NodeJS.Module> requireReference.cache[requireReference.resolve(name)]);
  const visitedModules = new Set<NodeJS.Module>();
  for (let module = pendingModules.pop(); module !== undefined; module = pendingModules.pop()) {
    if (!visitedModules.has(module)) {
      visitedModules.add(module);
      if (!module.filename.startsWith(`${directory}${sep}`)) {
        throw new Error(`The benchmark reference ${referenceVersion} loaded ${module.filename}, outside its installation`);
      }
      pendingModules.push(...module.children);
    }
  }
  return { head, reference: { version: referenceVersion, modules }};
}

/**
 * Register a regression benchmark of the current sources, followed by the same benchmark of the reference release
 * if that is measured, with the suffix ` [reference <version>]` by which the history pairs them.
 * @param name - The name of the benchmark.
 * @param implementations - The modules of the current sources and of the reference release.
 * @param createBenchmark - Create the function to benchmark with the modules of one implementation,
 *   after doing the preparation that should not be measured.
 * @param register - The function that registers a benchmark, vitest's `bench` unless tested.
 */
export function regressionBench<T>(
  name: string,
  implementations: BenchmarkImplementations<T>,
  createBenchmark: (modules: T) => () => void,
  register: (name: string, benchmark: () => void, options: typeof regressionBenchmarkOptions) => void = bench,
): void {
  register(name, createBenchmark(implementations.head), regressionBenchmarkOptions);
  if (implementations.reference) {
    const { version, modules } = implementations.reference;
    register(`${name} [reference ${version}]`, createBenchmark(modules), regressionBenchmarkOptions);
  }
}

/**
 * Install packages of a release outside the workspace, with their dependencies as they were at the end of that release,
 * so the release stays the same when newer versions of its dependencies are published.
 * Lifecycle scripts are not run.
 * @param version - The released version.
 * @param packageNames - The Traqula packages to install.
 * @returns The directory of the installation, reused once complete.
 */
function installReference(version: string, packageNames: string[]): string {
  const sortedNames = [ ...new Set(packageNames) ].sort();
  const directory = join(
    process.cwd(),
    'node_modules',
    '.cache',
    'traqula-benchmark-references',
    `${version}-${createHash('sha256').update(sortedNames.join('\n')).digest('hex').slice(0, 16)}`,
  );
  if (!existsSync(directory)) {
    // Installed elsewhere and moved into place when complete, so an interrupted installation is never used
    const temporaryDirectory = `${directory}-${randomUUID()}.tmp`;
    mkdirSync(temporaryDirectory, { recursive: true });
    try {
      writeFileSync(join(temporaryDirectory, 'package.json'), '{ "private": true }\n');
      const releaseTime = getReleaseTime(temporaryDirectory, version, sortedNames);
      runNpm(temporaryDirectory, [
        'install',
        '--ignore-scripts',
        '--no-audit',
        '--no-fund',
        '--no-package-lock',
        `--before=${releaseTime}`,
        ...sortedNames.map(name => `${name}@${version}`),
      ]);
      for (const name of sortedNames) {
        const installedVersion = (<{ version?: unknown }> JSON.parse(
          readFileSync(join(temporaryDirectory, 'node_modules', ...name.split('/'), 'package.json'), 'utf8'),
        )).version;
        if (installedVersion !== version) {
          throw new Error(`npm installed ${name}@${String(installedVersion)} as benchmark reference ${version}`);
        }
      }
      renameSync(temporaryDirectory, directory);
    } finally {
      rmSync(temporaryDirectory, { recursive: true, force: true });
    }
  }
  return directory;
}

/**
 * Determine when a release ended: the last publication in that release of the given packages and of their Traqula
 * dependencies, as its packages are published one after the other, and not in the order of their dependencies.
 * Lerna publishes every changed package of a release with the version of that release,
 * so a Traqula package with that version is part of it.
 * @param directory - The directory to run npm in.
 * @param version - The released version.
 * @param packageNames - The Traqula packages of the release.
 * @returns The time of the last publication, in ISO 8601 format.
 */
function getReleaseTime(directory: string, version: string, packageNames: string[]): string {
  const publicationTimes: string[] = [];
  const pendingNames = [ ...packageNames ];
  const visitedNames = new Set<string>();
  for (let name = pendingNames.pop(); name !== undefined; name = pendingNames.pop()) {
    if (visitedNames.has(name)) {
      continue;
    }
    visitedNames.add(name);
    const release = viewRelease(directory, name, version);
    if (release) {
      // Without a valid time, npm would ignore --before, and install the newest dependencies without notice
      const publicationTime = release.version === version ? release.time?.[version] : undefined;
      if (publicationTime === undefined || Number.isNaN(Date.parse(publicationTime))) {
        throw new Error(`The npm registry has no publication time of ${name}@${version}`);
      }
      publicationTimes.push(publicationTime);
      pendingNames.push(...Object.keys(release.dependencies ?? {}).filter(dependency =>
        TRAQULA_PACKAGE_NAME.test(dependency)));
    } else if (packageNames.includes(name)) {
      throw new Error(`The benchmark reference package ${name} has no release ${version}`);
    }
    // Otherwise a dependency that was unchanged in the release, which npm resolves as it was at the end of the release
  }
  // Times in UTC of the same format, which sort chronologically
  return publicationTimes.sort()[publicationTimes.length - 1];
}

/**
 * Look up a release of a package in the npm registry.
 * @param directory - The directory to run npm in.
 * @param name - The package.
 * @param version - The released version.
 * @returns The publication times of the package and the dependencies of the release, if the package has that release.
 */
function viewRelease(
  directory: string,
  name: string,
  version: string,
): { version?: string; time?: Record<string, string>; dependencies?: Record<string, string> } | undefined {
  try {
    // With the version, which every release has, npm returns an object of the fields,
    // rather than only the value of the one field that a release without dependencies has
    return JSON.parse(runNpm(directory, [ 'view', `${name}@${version}`, 'version', 'time', 'dependencies', '--json' ]));
  } catch (error: unknown) {
    // A package or version that is not in the registry fails with this code in the JSON output
    const output = (<{ stdout?: unknown }> error).stdout;
    if (typeof output === 'string' && /"code": "E404"/u.test(output)) {
      return undefined;
    }
    throw error;
  }
}

function runNpm(directory: string, args: string[]): string {
  // Without a shell, so the arguments are passed to npm as they are
  // The scoped registry too, as configuration of it would take precedence over the registry
  return execFileSync('npm', [ ...args, `--registry=${REGISTRY}`, `--@traqula:registry=${REGISTRY}` ], {
    cwd: directory,
    encoding: 'utf8',
    stdio: [ 'ignore', 'pipe', 'pipe' ],
  });
}

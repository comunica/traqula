/* eslint-disable import/no-nodejs-modules */
import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, sep } from 'node:path';
import { bench } from 'vitest';
import { regressionBenchmarkOptions } from './benchmarks.js';
import { readFileSync } from './fileUtils.js';

/**
 * The environment variable that, set to `true`, also measures every regression benchmark on its reference release.
 */
export const BENCHMARK_REFERENCES_VARIABLE = 'TRAQULA_BENCHMARK_REFERENCES';

/**
 * The packages a reference may install: Traqula's own, so a reference never installs an arbitrary npm package.
 */
const TRAQULA_PACKAGE_NAME = /^@traqula\/[\da-z][\da-z-]*$/u;

/**
 * A SemVer prerelease identifier, which has no leading zeros if numeric.
 */
const PRERELEASE_IDENTIFIER = String.raw`(?:0|[1-9]\d*|\d*[a-zA-Z-][\da-zA-Z-]*)`;

/**
 * A release version as npm stores it, as npm also accepts variants such as `01.5.0` for `1.5.0`.
 */
const RELEASE_VERSION = new RegExp(
  String.raw`^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-${PRERELEASE_IDENTIFIER}(?:\.${PRERELEASE_IDENTIFIER})*)?$`,
  'u',
);

/**
 * The registry Traqula is published to, used whatever registry npm is configured with.
 */
const NPM_REGISTRY_URL = 'https://registry.npmjs.org/';

/**
 * The modules of the current sources, and those of a reference release if references are measured.
 */
export interface BenchmarkImplementations<T> {
  head: T;
  reference?: { version: string; modules: T };
}

/**
 * Pair the modules of the current sources with those of a release of the same packages,
 * which is only installed if `TRAQULA_BENCHMARK_REFERENCES` is `true`.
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
  const referencePackageNames = Object.values<string>(packageNames);
  if (!RELEASE_VERSION.test(referenceVersion)) {
    throw new Error(`The benchmark reference '${referenceVersion}' is not a released version, such as 1.5.0`);
  }
  if (referencePackageNames.length === 0) {
    throw new Error('A benchmark reference needs at least one package');
  }
  for (const name of referencePackageNames) {
    if (!TRAQULA_PACKAGE_NAME.test(name)) {
      throw new Error(`The benchmark reference package '${name}' is not a Traqula package`);
    }
  }
  if (process.env[BENCHMARK_REFERENCES_VARIABLE] !== 'true') {
    return { head };
  }
  // Node's own require, unlike imports, is not redirected to the current sources by the aliases of vitest.config.ts.
  // Node identifies loaded modules by their real path.
  const directory = realpathSync(installReference(referenceVersion, referencePackageNames));
  const requireReference = createRequire(join(directory, 'package.json'));
  const modules = <T> Object.fromEntries(Object.entries<string>(packageNames)
    .map(([ key, name ]) => [ key, requireReference(name) ]));
  assertLoadedFromInstallation(
    directory,
    referencePackageNames.map(name => <NodeJS.Module> requireReference.cache[requireReference.resolve(name)]),
    referenceVersion,
  );
  return { head, reference: { version: referenceVersion, modules }};
}

/**
 * Prepare the modules of each implementation for benchmarking, such as by parsing a workload.
 * @param implementations - The implementations to prepare.
 * @param prepare - Prepare the modules of one implementation, outside of the measurements.
 * @returns The prepared implementations, with the same reference version.
 */
export function prepareImplementations<T, U>(
  implementations: BenchmarkImplementations<T>,
  prepare: (modules: T) => U,
): BenchmarkImplementations<U> {
  const { head, reference } = implementations;
  return {
    head: prepare(head),
    ...reference && { reference: { version: reference.version, modules: prepare(reference.modules) }},
  };
}

/**
 * Register a regression benchmark of the current sources, followed by that of the reference release if measured,
 * with the suffix ` [reference <version>]` by which the history pairs them.
 * @param name - The name of the benchmark.
 * @param implementations - The implementations to benchmark.
 * @param createBenchmark - Create the function to measure for one implementation.
 * @param register - Register a benchmark, vitest's `bench` unless tested.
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
 * Ensure that the modules of a release, and every module they require, are in its installation,
 * as Node falls back to the node_modules above it, which hold the current sources, for a module missing from it.
 * @param directory - The real path of the installation.
 * @param packageModules - The modules of the installed packages.
 * @param version - The version of the release.
 */
function assertLoadedFromInstallation(directory: string, packageModules: NodeJS.Module[], version: string): void {
  // The required modules are followed, rather than the newly loaded ones, as the current sources may have loaded them
  const requiredModules = new Set(packageModules);
  for (const module of requiredModules) {
    if (!module.filename.startsWith(`${directory}${sep}`)) {
      throw new Error(`The benchmark reference ${version} loaded ${module.filename}, outside its installation`);
    }
    for (const child of module.children) {
      requiredModules.add(child);
    }
  }
}

/**
 * Install packages of a release in the cache of the node_modules directory, without lifecycle scripts,
 * and with their dependencies as they were at the end of that release.
 * @param version - The released version.
 * @param packageNames - The Traqula packages to install.
 * @returns The directory of the installation, reused once complete.
 */
function installReference(version: string, packageNames: string[]): string {
  const sortedNames = [ ...new Set(packageNames) ].sort();
  const packageNamesHash = createHash('sha256').update(sortedNames.join('\n')).digest('hex').slice(0, 16);
  const directory = join(
    process.cwd(),
    'node_modules',
    '.cache',
    'traqula-benchmark-references',
    `${version}-${packageNamesHash}`,
  );
  if (!existsSync(directory)) {
    // Moved into place once complete, so an interrupted installation is never used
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
          readFileSync(join(temporaryDirectory, 'node_modules', name, 'package.json')),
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
 * Determine when a release ended: the last publication in it of the given packages and their Traqula dependencies,
 * as Lerna publishes every changed package of a release with its version, but not in dependency order.
 * @param directory - The directory to run npm in.
 * @param version - The released version.
 * @param packageNames - The Traqula packages of the release.
 * @returns The time of the last publication, in ISO 8601 format.
 */
function getReleaseTime(directory: string, version: string, packageNames: string[]): string {
  const publicationTimes: string[] = [];
  const releaseNames = new Set(packageNames);
  for (const name of releaseNames) {
    const release = viewRelease(directory, name, version);
    if (release) {
      // Without a valid time, npm would ignore --before, and install the newest dependencies without notice
      const publicationTime = release.version === version ? release.time?.[version] : undefined;
      if (publicationTime === undefined || Number.isNaN(Date.parse(publicationTime))) {
        throw new Error(`The npm registry has no publication time of ${name}@${version}`);
      }
      publicationTimes.push(publicationTime);
      for (const dependency of Object.keys(release.dependencies ?? {})) {
        if (TRAQULA_PACKAGE_NAME.test(dependency)) {
          releaseNames.add(dependency);
        }
      }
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
 * @returns The version, publication times and dependencies of the release, or undefined if there is no such release.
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

/**
 * Run npm on the registry Traqula is published to, also for the scope, whose configuration would take precedence.
 * @param directory - The directory to run npm in.
 * @param npmArguments - The arguments, passed as they are, without a shell.
 * @returns The standard output.
 */
function runNpm(directory: string, npmArguments: string[]): string {
  const registryArguments = [ `--registry=${NPM_REGISTRY_URL}`, `--@traqula:registry=${NPM_REGISTRY_URL}` ];
  return execFileSync('npm', [ ...npmArguments, ...registryArguments ], {
    cwd: directory,
    encoding: 'utf8',
    stdio: [ 'ignore', 'pipe', 'pipe' ],
  });
}

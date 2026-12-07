import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, it, vi } from 'vitest';
import {
  BENCHMARK_REFERENCES_VARIABLE,
  benchmarkImplementations,
  prepareImplementations,
  regressionBench,
  regressionBenchmarkOptions,
} from '../lib/index.js';

vi.mock(import('node:child_process'), () => ({ execFileSync: vi.fn() }));

interface FakeRelease {
  version?: string;
  time?: string;
  dependencies?: Record<string, string>;
}

/**
 * Split a package specifier into its name and version.
 * @param specifier - The specifier, as `<package>@<version>`.
 * @returns The name and the version.
 */
function splitSpecifier(specifier: string): [string, string] {
  const separator = specifier.lastIndexOf('@');
  return [ specifier.slice(0, separator), specifier.slice(separator + 1) ];
}

/**
 * Let npm answer from a fake registry of releases, keyed by `<package>@<version>`,
 * and install each package as a module that exports its name and version.
 * @param releases - The fields of each release, its version being that of its key unless given.
 * @param installation - What npm installs instead of the requested version and of a module exporting its name.
 * @param installation.version - The version to install instead.
 * @param installation.code - The code of the module to install instead, by package.
 * @returns The arguments of every npm call, filled in as npm is called.
 */
function fakeNpm(
  releases: Record<string, FakeRelease>,
  installation: { version?: string; code?: Record<string, string> } = {},
): string[][] {
  const calls: string[][] = [];
  vi.mocked(execFileSync).mockImplementation(<typeof execFileSync> <unknown> ((
    command: string,
    args: string[],
    options: { cwd: string },
  ): string => {
    calls.push([ command, ...args ]);
    if (args[0] === 'view') {
      const release = releases[args[1]];
      if (!release) {
        throw Object.assign(new Error('Command failed'), { stdout: '{\n  "error": {\n    "code": "E404"\n  }\n}\n' });
      }
      const [ , version ] = splitSpecifier(args[1]);
      return JSON.stringify({
        version: release.version ?? version,
        time: release.time === undefined ? undefined : { [version]: release.time },
        dependencies: release.dependencies,
      });
    }
    for (const specifier of args.filter(arg => arg.startsWith('@'))) {
      const [ name, requestedVersion ] = splitSpecifier(specifier);
      const version = installation.version ?? requestedVersion;
      const packageDirectory = join(options.cwd, 'node_modules', name);
      mkdirSync(packageDirectory, { recursive: true });
      writeFileSync(join(packageDirectory, 'package.json'), JSON.stringify({ name, version, main: 'index.js' }));
      writeFileSync(
        join(packageDirectory, 'index.js'),
        installation.code?.[name] ?? `module.exports = ${JSON.stringify({ name, version })};`,
      );
    }
    return '';
  }));
  return calls;
}

describe('benchmarkReferences', () => {
  let workingDirectory: string;
  let installationsDirectory: string;

  beforeEach(() => {
    workingDirectory = mkdtempSync(join(tmpdir(), 'traqula-benchmark-references-'));
    installationsDirectory = join(workingDirectory, 'node_modules', '.cache', 'traqula-benchmark-references');
    vi.spyOn(process, 'cwd').mockReturnValue(workingDirectory);
    vi.stubEnv(BENCHMARK_REFERENCES_VARIABLE, 'true');
  });

  afterEach(() => {
    vi.mocked(execFileSync).mockReset();
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    rmSync(workingDirectory, { recursive: true, force: true });
  });

  describe('benchmarkImplementations', () => {
    const head = { a: { name: 'head' }, b: { name: 'head' }};
    const packageNames = { a: '@traqula/a', b: '@traqula/b' };

    it('only has the current sources unless references are measured', ({ expect }) => {
      vi.stubEnv(BENCHMARK_REFERENCES_VARIABLE, 'false');
      expect(benchmarkImplementations(head, '1.0.0', packageNames)).toEqual({ head });
      expect(execFileSync).not.toHaveBeenCalled();
    });

    it('accepts every form of a released version', ({ expect }) => {
      vi.stubEnv(BENCHMARK_REFERENCES_VARIABLE, 'false');
      for (const version of [ '0.0.0', '10.20.30', '1.0.0-alpha.1', '1.0.0-ALPHA.0', '2.0.0-rc-1', '1.0.0-0a.1' ]) {
        expect(benchmarkImplementations(head, version, packageNames)).toEqual({ head });
      }
    });

    it('rejects a reference that is not a released version', ({ expect }) => {
      for (const version of [
        'latest',
        '1.0',
        '^1.0.0',
        '1.0.0 || 2.0.0',
        '../1.0.0',
        '--registry=https://example.org',
        '01.0.0',
        '1.0.00',
        '1.0.0-alpha.01',
        '1.0.0+build.1',
      ]) {
        expect(() => benchmarkImplementations(head, version, packageNames)).toThrow('is not a released version');
      }
      expect(execFileSync).not.toHaveBeenCalled();
    });

    it('rejects a reference without packages', ({ expect }) => {
      expect(() => benchmarkImplementations({}, '1.0.0', {})).toThrow('needs at least one package');
    });

    it('rejects reference packages outside Traqula', ({ expect }) => {
      for (const name of [ 'left-pad', '@traqula-other/a', '@traqula/../../a', '@traqula/a@2.0.0', '--global' ]) {
        expect(() => benchmarkImplementations(head, '1.0.0', { a: name, b: '@traqula/b' }))
          .toThrow('is not a Traqula package');
      }
      expect(execFileSync).not.toHaveBeenCalled();
    });

    it('installs the release with its dependencies as they were at the end of the release', ({ expect }) => {
      const calls = fakeNpm({
        '@traqula/a@1.0.0': {
          time: '2026-01-01T10:00:00.000Z',
          dependencies: { '@traqula/b': '^1.0.0', '@traqula/unchanged': '^0.1.0', 'other-package': '^1.0.0' },
        },
        '@traqula/b@1.0.0': { time: '2026-01-01T10:05:00.000Z' },
      }, {
        code: { '@traqula/a': `require('@traqula/b');\nmodule.exports = { name: '@traqula/a', version: '1.0.0' };` },
      });
      expect(benchmarkImplementations(head, '1.0.0', packageNames)).toEqual({
        head,
        reference: {
          version: '1.0.0',
          modules: { a: { name: '@traqula/a', version: '1.0.0' }, b: { name: '@traqula/b', version: '1.0.0' }},
        },
      });
      expect(calls.filter(call => call[1] === 'view').map(call => call[2]).sort())
        .toEqual([ '@traqula/a@1.0.0', '@traqula/b@1.0.0', '@traqula/unchanged@1.0.0' ]);
      expect(calls.every(call => call.slice(-2).join(' ') ===
        '--registry=https://registry.npmjs.org/ --@traqula:registry=https://registry.npmjs.org/')).toBe(true);
      expect(calls.filter(call => call[1] === 'install')).toEqual([[
        'npm',
        'install',
        '--ignore-scripts',
        '--no-audit',
        '--no-fund',
        '--no-package-lock',
        '--before=2026-01-01T10:05:00.000Z',
        '@traqula/a@1.0.0',
        '@traqula/b@1.0.0',
        '--registry=https://registry.npmjs.org/',
        '--@traqula:registry=https://registry.npmjs.org/',
      ]]);
    });

    it('fails when npm reports no valid publication time of the release', ({ expect }) => {
      for (const release of [
        { version: '1.0.1', time: '2026-01-01T10:00:00.000Z' },
        { dependencies: { '@traqula/b': '^1.0.0' }},
        { time: 'undefined' },
      ]) {
        fakeNpm({ '@traqula/a@1.0.0': release });
        expect(() => benchmarkImplementations({ a: {}}, '1.0.0', { a: '@traqula/a' }))
          .toThrow('The npm registry has no publication time of @traqula/a@1.0.0');
      }
    });

    it('fails when npm installs another version than the release', ({ expect }) => {
      fakeNpm({ '@traqula/a@1.0.0': { time: '2026-01-01T10:00:00.000Z' }}, { version: '1.0.1' });
      expect(() => benchmarkImplementations({ a: {}}, '1.0.0', { a: '@traqula/a' }))
        .toThrow('npm installed @traqula/a@1.0.1 as benchmark reference 1.0.0');
      expect(readdirSync(installationsDirectory)).toEqual([]);
    });

    it('fails when the release requires a module from outside its installation', ({ expect }) => {
      const outsideFile = join(workingDirectory, 'outside.cjs');
      writeFileSync(outsideFile, 'module.exports = {};');
      // Also when the current sources loaded that module before
      createRequire(import.meta.url)(outsideFile);
      fakeNpm(
        { '@traqula/a@1.0.0': { time: '2026-01-01T10:00:00.000Z' }},
        { code: { '@traqula/a': `module.exports = require(${JSON.stringify(outsideFile)});` }},
      );
      expect(() => benchmarkImplementations({ a: {}}, '1.0.0', { a: '@traqula/a' }))
        .toThrow(/^The benchmark reference 1\.0\.0 loaded .*outside\.cjs, outside its installation$/u);
    });

    it('reuses a completed installation', ({ expect }) => {
      const calls = fakeNpm({ '@traqula/a@1.0.0': { time: '2026-01-01T10:00:00.000Z' }});
      const first = benchmarkImplementations({ a: {}}, '1.0.0', { a: '@traqula/a' });
      const callCount = calls.length;
      expect(benchmarkImplementations({ a: {}}, '1.0.0', { a: '@traqula/a' })).toEqual(first);
      expect(calls).toHaveLength(callCount);
    });

    it('fails without leaving an installation when a package has no such release', ({ expect }) => {
      const calls = fakeNpm({ '@traqula/a@1.0.0': { time: '2026-01-01T10:00:00.000Z' }});
      expect(() => benchmarkImplementations(head, '1.0.0', packageNames)).toThrow('@traqula/b has no release 1.0.0');
      expect(calls.some(call => call[1] === 'install')).toBe(false);
      expect(readdirSync(installationsDirectory)).toEqual([]);
    });

    it('fails when npm fails for another reason', ({ expect }) => {
      vi.mocked(execFileSync).mockImplementation(() => {
        throw new Error('getaddrinfo ENOTFOUND registry.npmjs.org');
      });
      expect(() => benchmarkImplementations(head, '1.0.0', packageNames)).toThrow('ENOTFOUND');
      vi.mocked(execFileSync).mockImplementation(() => {
        throw Object.assign(new Error('Command failed'), { stdout: '{ "error": { "code": "E500" } }' });
      });
      expect(() => benchmarkImplementations(head, '1.0.0', packageNames)).toThrow('Command failed');
    });
  });

  describe('prepareImplementations', () => {
    it('prepares the current sources and the reference, keeping its version', ({ expect }) => {
      const prepare = (modules: { a: string }): string => `prepared ${modules.a}`;
      expect(prepareImplementations({ head: { a: 'head' }}, prepare)).toEqual({ head: 'prepared head' });
      expect(prepareImplementations(
        { head: { a: 'head' }, reference: { version: '1.0.0', modules: { a: 'reference' }}},
        prepare,
      )).toEqual({ head: 'prepared head', reference: { version: '1.0.0', modules: 'prepared reference' }});
    });
  });

  describe('regressionBench', () => {
    it('registers the benchmark of the current sources', ({ expect }) => {
      const register = vi.fn();
      const benchmark = (): void => {};
      const createBenchmark = vi.fn(() => benchmark);
      regressionBench('name', { head: { a: 'head' }}, createBenchmark, register);
      expect(createBenchmark).toHaveBeenCalledWith({ a: 'head' });
      expect(register.mock.calls).toEqual([[ 'name', benchmark, regressionBenchmarkOptions ]]);
    });

    it('registers the benchmark of the reference after that of the current sources', ({ expect }) => {
      const register = vi.fn();
      const createBenchmark = vi.fn((modules: { a: string }) => (): string => modules.a);
      regressionBench(
        'name',
        { head: { a: 'head' }, reference: { version: '1.0.0', modules: { a: 'reference' }}},
        createBenchmark,
        register,
      );
      expect(register.mock.calls.map(([ name, benchmark, options ]) => [ name, benchmark(), options ])).toEqual([
        [ 'name', 'head', regressionBenchmarkOptions ],
        [ 'name [reference 1.0.0]', 'reference', regressionBenchmarkOptions ],
      ]);
    });
  });
});

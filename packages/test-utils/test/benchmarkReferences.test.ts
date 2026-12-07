import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, it, vi } from 'vitest';
import { benchmarkImplementations, regressionBench, regressionBenchmarkOptions } from '../lib/index.js';

vi.mock(import('node:child_process'), () => ({ execFileSync: vi.fn() }));

/**
 * Let npm answer from a fake registry of releases, keyed by `<package>@<version>`,
 * and install each package as a module that exports its name and version.
 * @param releases - The publication time and dependencies of each release.
 * @returns The arguments of every npm call, filled in as npm is called.
 */
function fakeNpm(releases: Record<string, { time: string; dependencies?: Record<string, string> }>): string[][] {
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
      const version = args[1].slice(args[1].lastIndexOf('@') + 1);
      return JSON.stringify({ time: { [version]: release.time }, dependencies: release.dependencies });
    }
    for (const specifier of args.filter(arg => arg.startsWith('@'))) {
      const separator = specifier.lastIndexOf('@');
      const packageDirectory = join(options.cwd, 'node_modules', specifier.slice(0, separator));
      mkdirSync(packageDirectory, { recursive: true });
      writeFileSync(join(packageDirectory, 'package.json'), JSON.stringify({ main: 'index.js' }));
      writeFileSync(join(packageDirectory, 'index.js'), `module.exports = ${JSON.stringify({
        name: specifier.slice(0, separator),
        version: specifier.slice(separator + 1),
      })};`);
    }
    return '';
  }));
  return calls;
}

describe('benchmarkReferences', () => {
  let workingDirectory: string;

  beforeEach(() => {
    workingDirectory = mkdtempSync(join(tmpdir(), 'traqula-benchmark-references-'));
    vi.spyOn(process, 'cwd').mockReturnValue(workingDirectory);
    vi.stubEnv('TRAQULA_BENCHMARK_REFERENCES', 'true');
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
      vi.stubEnv('TRAQULA_BENCHMARK_REFERENCES', 'false');
      expect(benchmarkImplementations(head, '1.0.0', packageNames)).toEqual({ head });
      expect(execFileSync).not.toHaveBeenCalled();
    });

    it('rejects a reference that is not a released version', ({ expect }) => {
      for (const version of [ 'latest', '1.0', '^1.0.0', '1.0.0 || 2.0.0', '../1.0.0', '--registry=https://example.org' ]) {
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
      ]]);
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
      expect(readdirSync(join(workingDirectory, 'node_modules', '.cache', 'traqula-benchmark-references'))).toEqual([]);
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

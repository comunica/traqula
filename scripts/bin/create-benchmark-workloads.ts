import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import {
  instantiateLdbcQueries,
  selectSibExampleQueries,
  selectWikidataLogQueries,
  sha256,
} from '../lib/benchmarkWorkloads.ts';

// Usage: create-benchmark-workloads <output directory>
// Recreates the benchmark workloads from their pinned sources. A changed workload needs a new version directory.
const [ outputDirectory ] = process.argv.slice(2);
if (!outputDirectory) {
  throw new Error('Usage: create-benchmark-workloads <output directory>');
}
const wikidataLogUrl = 'https://analytics.wikimedia.org/published/datasets/one-off/wikidata/sparql_query_logs/' +
  '2017-06-12_2017-07-09/2017-06-12_2017-07-09_organic.tsv.gz';
const wikidataLogHash = '1cf943c70530264d599d66a1fe15ea8eb670c548112e65bfa0702fc2db1cc5cf';
const sibExamplesCommit = '6f58c059d1451da52e6e89e64fcf98927d89bf0a';
const ldbcImplementationsCommit = '11db98cc2ba14c33492f6c0c34e68c8be7e22e5f';

/**
 * Write a workload version, refusing to change an existing one.
 * @param workload - The `<language>/<name>/<version>` directory of the workload.
 * @param queryByFileName - The queries, keyed by file name.
 */
function writeWorkload(workload: string, queryByFileName: Map<string, string>): void {
  const directory = join(outputDirectory, workload);
  if (existsSync(directory)) {
    throw new Error(`${directory} already exists, while workload versions never change`);
  }
  mkdirSync(directory, { recursive: true });
  for (const [ fileName, query ] of queryByFileName) {
    writeFileSync(join(directory, fileName), query);
  }
  process.stdout.write(`${workload}: ${queryByFileName.size} queries\n`);
}

/**
 * Read a directory of a GitHub repository at a commit, from a temporary checkout that is removed afterwards.
 * @param repository - The `<owner>/<name>` of the repository.
 * @param commit - The commit to check out.
 * @param directory - The directory to check out.
 * @param read - The function that reads the checked out directory.
 * @returns What `read` returns.
 */
function readGithubDirectory<T>(repository: string, commit: string, directory: string, read: (path: string) => T): T {
  const checkout = mkdtempSync(join(tmpdir(), 'benchmark-workload-'));
  try {
    execFileSync('git', [ 'init', '-q', checkout ]);
    execFileSync('git', [ '-C', checkout, 'fetch', '-q', '--depth', '1', `https://github.com/${repository}.git`, commit ]);
    execFileSync('git', [ '-C', checkout, 'checkout', '-q', 'FETCH_HEAD', '--', directory ]);
    return read(join(checkout, directory));
  } finally {
    rmSync(checkout, { recursive: true });
  }
}

/**
 * List the files below a directory, sorting the entries of each directory by name.
 * @param directory - The directory to list.
 * @returns The file paths, relative to the directory and separated by `/`.
 */
function listFiles(directory: string): string[] {
  return readdirSync(directory).sort().flatMap((name) => {
    const path = join(directory, name);
    return statSync(path).isDirectory() ? listFiles(path).map(file => `${name}/${file}`) : [ name ];
  });
}

const wikidataLogResponse = await fetch(wikidataLogUrl);
if (!wikidataLogResponse.ok) {
  throw new Error(`Downloading ${wikidataLogUrl} failed with status ${wikidataLogResponse.status}`);
}
const wikidataLog = Buffer.from(await wikidataLogResponse.arrayBuffer());
if (sha256(wikidataLog) !== wikidataLogHash) {
  throw new Error(`The Wikidata query log at ${wikidataLogUrl} changed`);
}
writeWorkload('sparql/wikidata-logs/v1', selectWikidataLogQueries(gunzipSync(wikidataLog).toString(), 600));

writeWorkload('sparql/sib-examples/v1', readGithubDirectory(
  'sib-swiss/sparql-examples',
  sibExamplesCommit,
  'examples',
  examples => selectSibExampleQueries(new Map(listFiles(examples)
    .filter(path => path.endsWith('.ttl') && !/(?:prefixes|sparql-examples-ontology)\.ttl$/u.test(path))
    .map(path => [ path, readFileSync(join(examples, path), 'utf8') ])), 40),
));

writeWorkload('sparql/ldbc-snb-interactive/v1', readGithubDirectory(
  'ldbc/ldbc_snb_interactive_v1_impls',
  ldbcImplementationsCommit,
  'graphdb/queries',
  queries => instantiateLdbcQueries(new Map(listFiles(queries)
    .filter(fileName => fileName.endsWith('.rq'))
    .map(fileName => [ fileName, readFileSync(join(queries, fileName), 'utf8') ]))),
));

import { cpus } from 'node:os';
import { readFastestBenchmarkResults, toGithubActionBenchmark } from '../lib/benchmarkResults.ts';

// Usage: benchmark-history <directory of vitest bench JSON reports>
// Run on the machine that measured the results, which it describes in the history.
const [ reportsDirectory ] = process.argv.slice(2);
const machine = cpus()[0]?.model ?? 'unknown CPU';
process.stdout.write(JSON.stringify(
  toGithubActionBenchmark(readFastestBenchmarkResults(reportsDirectory), machine),
  null,
  2,
));

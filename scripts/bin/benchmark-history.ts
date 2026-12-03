import { readFastestBenchmarkResults, toGithubActionBenchmark } from '../lib/benchmarkResults.ts';

// Usage: benchmark-history <directory of vitest bench JSON reports>
const [ reportsDirectory ] = process.argv.slice(2);
process.stdout.write(JSON.stringify(toGithubActionBenchmark(readFastestBenchmarkResults(reportsDirectory)), null, 2));

import { readBenchmarkResults, toGithubActionBenchmark } from '../lib/benchmarkResults.ts';

// Usage: benchmark-history <vitest bench JSON report>
const [ reportPath ] = process.argv.slice(2);
process.stdout.write(JSON.stringify(toGithubActionBenchmark(readBenchmarkResults(reportPath)), null, 2));

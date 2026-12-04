import { readFastestBenchmarkResults, renderComparisonComment } from '../lib/benchmarkResults.ts';

// Usage: benchmark-comparison <head reports directory> <base reports directory> <head sha> <base sha> <CI run URL>
//   <history URL>
// The base reports directory is absent or empty when the base commit has no regression benchmarks.
const [ headReportsDirectory, baseReportsDirectory, headSha, baseSha, runUrl, historyUrl ] = process.argv.slice(2);
process.stdout.write(renderComparisonComment(
  readFastestBenchmarkResults(headReportsDirectory),
  // The pull request may fix a benchmark that fails on its base commit
  readFastestBenchmarkResults(baseReportsDirectory, { skipFailedBenchmarks: true }),
  { headSha, baseSha, runUrl, historyUrl },
));

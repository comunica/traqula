import { existsSync } from 'node:fs';
import { readBenchmarkResults, renderComparisonComment } from '../lib/benchmarkResults.ts';

// Usage: benchmark-comparison <head report> <base report> <head sha> <base sha> <CI run URL> <history URL>
// The base report is absent when the base commit has no regression benchmarks.
const [ headReportPath, baseReportPath, headSha, baseSha, runUrl, historyUrl ] = process.argv.slice(2);
process.stdout.write(renderComparisonComment(
  readBenchmarkResults(headReportPath),
  existsSync(baseReportPath) ? readBenchmarkResults(baseReportPath) : [],
  { headSha, baseSha, runUrl, historyUrl },
));

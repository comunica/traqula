# Benchmark workloads

Fixed query workloads for the benchmarks in `engines/*/test/*.bench.ts`, as `<language>/<name>/<version>` directories
that hold one query per file, listed per language in `benchmarkWorkloads`.
A version never changes, so its results stay comparable over time: to change a workload, add a new version.
A test in `packages/test-utils/test/benchmarks.test.ts` pins the content of every version.
`node scripts/bin/create-benchmark-workloads.ts <directory>` recreates those with an external source, as a base for new versions.
Like the other scripts, it runs TypeScript directly, which requires Node.js 22.18 or later.

## SPARQL

| Workload | Queries | Origin | License |
|-|-|-|-|
| [`wikidata-logs`](sparql/wikidata-logs) | 600 | Real-world queries sent to the Wikidata query service | CC0 1.0 |
| [`sib-examples`](sparql/sib-examples) | 298 | Hand-written examples for SIB's life-science endpoints | MIT |
| [`ldbc-snb-interactive`](sparql/ldbc-snb-interactive) | 37 | The LDBC Social Network Benchmark's Interactive workload | Apache 2.0 |
| [`traqula-problematic`](sparql/traqula-problematic) | 1 | Queries that were slow in Traqula, such as long object lists | MIT |

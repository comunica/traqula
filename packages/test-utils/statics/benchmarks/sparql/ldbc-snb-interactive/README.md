# LDBC SNB Interactive

The SPARQL queries of the [LDBC Social Network Benchmark](https://ldbcouncil.org/benchmarks/snb/) Interactive workload,
as implemented for GraphDB in [`ldbc_snb_interactive_v1_impls`](https://github.com/ldbc/ldbc_snb_interactive_v1_impls),
used under the [Apache License 2.0](LICENSE.txt) with its [notice](NOTICE.txt).

**v1**: all 37 queries of [`graphdb/queries`](https://github.com/ldbc/ldbc_snb_interactive_v1_impls/tree/11db98cc2ba14c33492f6c0c34e68c8be7e22e5f/graphdb/queries) at commit `11db98cc`.
Their `%parameter%` placeholders are filled with fixed values, such as ID `00000004398046511333` and date `2010-06-01T00:00:00.000+00:00`.
The `*-tags` updates are modified to declare the `rdfs` prefix they use.

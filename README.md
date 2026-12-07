<p align="center">
    <img alt="Traqula logo" width="70%" style="border-radius: 20px" src="assets/white-on-red/logo-white-on-red-lettered-social.png">
</p>

<p align="center">
  <strong>A query language transpiler framework for JavaScript</strong>
</p>

<p align="center">
<a href="https://github.com/comunica/traqula/actions?query=workflow%3ACI+branch%3Amain"><img src="https://github.com/comunica/traqula/actions/workflows/ci.yml/badge.svg" alt="Build Status"></a>
<a href='https://coveralls.io/github/comunica/traqula?branch=main'><img src='https://coveralls.io/repos/github/comunica/traqula/badge.svg?branch=main' alt='Coverage Status' /></a>
<a href="https://comunica.github.io/traqula/"><img src="https://img.shields.io/badge/doc-code_documentation-blueviolet"/></a>
<a href="https://comunica.github.io/comunica-performance-results/traqula/main/benchmark-ratios/"><img src="https://img.shields.io/badge/performance-benchmarks-orange" alt="Performance Benchmarks"></a>
</p>

This repository is a [monorepo](https://monorepo.tools/) containing multiple packages.
Traqula is a highly flexible framework for parsing, transforming and generating structured languages, with an initial focus on the [SPARQL](https://www.w3.org/TR/sparql11-query/) query language.
Traqula achieves this by shipping default configurations as [engines](engines) which can easily be modified by [builders](https://refactoring.guru/design-patterns/builder) found in the [core package of Traqula](packages/core).

Traqula maintains a few engines (default parser, transformer, and generator configurations) built on top of its own [code packages](packages):
* For [SPARQL 1.1](https://www.w3.org/TR/sparql11-query/): a [parser](engines/parser-sparql-1-1), [generator](engines/generator-sparql-1-1), and [algebra transformer](engines/algebra-sparql-1-1).
* For [SPARQL 1.2](https://www.w3.org/TR/sparql12-query/): a [parser](engines/parser-sparql-1-2), [generator](engines/generator-sparql-1-2), and [algebra transformer](engines/algebra-sparql-1-2).
* For [SPARQL 1.1](https://www.w3.org/TR/sparql11-query/#grammar) + [ADJUST](https://github.com/w3c/sparql-dev/blob/main/SEP/SEP-0002/sep-0002.md) function: a [parser](engines/parser-sparql-1-1-adjust), the generator and transformers of SPARQL1.1 also work here.

## Documentation

To use Traqula's engines, learn more in their respective READMEs as linked to above.
In order to create or modify the parsers, transformers and generators to your desire, we provide [**dedicated documentation pages**](docs/index.md).
If you are building a project that depends on Traqula, see the [**guidelines for dependent projects**](docs/guidelines.md).
Additionally, a documentation website is generated based on the source code's documentation: [https://comunica.github.io/traqula/](https://comunica.github.io/traqula/).
The source code itself is available on [GitHub](https://github.com/comunica/traqula/).

## Benchmarks

The SPARQL engines have [Vitest benchmarks](https://vitest.dev/guide/features.html#benchmarking) in their `test` directory:
`regression.bench.ts` tracks Traqula's own performance, and the parsers and algebra transformers have a `comparison.bench.ts` that compares Traqula to SPARQL.js and SPARQLAlgebra.js.
Both run the [fixed benchmark workloads](packages/test-utils/statics/benchmarks) of their language, which never change so results stay comparable over time.
These SPARQL workloads only use SPARQL 1.1 syntax, so the SPARQL 1.2 engines are not yet benchmarked on SPARQL 1.2 features.
An engine for another language, such as ShEx, adds workloads for that language and its own `regression.bench.ts`, which CI picks up automatically.
Run all benchmarks with `yarn bench`, or only the regression benchmarks with `yarn bench:regression`.
To compare with another commit, run `yarn bench:regression --outputJson base.json` there, and `yarn bench:regression --compare base.json` on your changes.

CI comments on each pull request how its regression benchmarks compare to its base commit, using the fastest of two alternating runs.

As CI machines can differ more than twice in speed, the [benchmark history](https://comunica.github.io/comunica-performance-results/traqula/main/benchmark-ratios/) of the main branch does not store durations,
but the ratio of each regression benchmark's duration to that of a reference: the same benchmark on a release, measured right after it on the same machine.
Each `regression.bench.ts` declares its reference release with `benchmarkImplementations`, and a benchmark can declare another with its own.
CI installs that release with its dependencies as they were at the end of the release, so the reference stays the same over time.
Moving a benchmark to a newer reference starts a new series in the history, as the reference is part of its name there.
An engine without a release, such as a new ShEx engine, passes only `{ head }` as implementations to `regressionBench`:
it is compared on pull requests, and enters the history once it has a release to reference.
Pull requests also run the reference benchmarks, apart from the comparison, so an invalid reference fails before it is merged.
As ratios compare the sources as Vitest runs them with the release as published, an upgrade of Vitest can shift them all at once.
To measure the references locally, set the environment variable `TRAQULA_BENCHMARK_REFERENCES=true`, which runs npm to install them, so not on Windows.

## Versioning

Traqula follows [semantic versioning](https://semver.org/).
Traqula's builders use dependency injection: every rule, generator rule, and indirection is registered under a name and calls other rules by that name.
The contract of a rule is its name, its parameters and return type, and its behavior (the AST it parses, the string it generates, the algebra it creates).
How a rule fulfills that contract, including which other rules it calls, is an implementation detail.
Because projects that build on Traqula patch and compose these rules, we distinguish between small and big breaking changes:

* **Patch** versions fix bugs and never require changes in dependent projects.
* **Minor** versions keep every contract: exported functions, classes, types, and the name, signature and behavior of existing rules, tokens, and indirections.
  Minor versions can make **small breaking changes**: they can add rules, tokens and indirections,
  and change how an existing rule is implemented, for example by having it call a new rule.
* **Major** versions can make **big breaking changes**: renaming or removing rules, or changing their signature or behavior.

Using a shipped engine, or calling existing rules, is never affected by small breaking changes.
They only affect projects that change the rule dictionary of a builder:

* A builder that registers rules one by one, instead of starting from a shipped builder, must also register the new rules. Building it fails otherwise.
* A patched rule might no longer be called when its callers change, and a deleted rule might be called again.
* A patched rule that copies an upstream implementation keeps the old implementation and misses its changes.
* A rule or token you add might clash with a new upstream name, or your grammar alternatives might conflict with new upstream alternatives.

Projects that only use the engines or call existing rules can depend on a caret range (`^x.y.z`).
Projects that patch, delete or individually register rules should depend on a tilde range (`~x.y.z`) and test their extension when moving to a new minor version.
See the [guidelines for dependent projects](docs/guidelines.md#versioning) on how to limit the impact of these changes.

## Cite

If you are using or extending Traqula as part of a scientific publication,
we would appreciate a citation of our [article](https://traqula-resource.jitsedesmet.be/).

```bibtex
@inproceedings{De_Smet_Traqula_Providing_a_2026,
    address = {Dubrovnik, HR},
    author = {De Smet, Jitse and Taelman, Ruben},
    booktitle = {The Semantic Web},
    doi = {10.1007/978-3-032-25159-6\_13},
    month = may,
    pages = {232--252},
    publisher = {Springer Nature Switzerland},
    series = {23rd European Semantic Web Conference (ESWC 2026)},
    title = {{Traqula: Providing a Foundation for The Evolving SPARQL Ecosystem Through Modular Query Parsing, Transformation, and Generation}},
    url = {https://traqula-resource.jitsedesmet.be/},
    year = {2026}
}
```

## License

This software is written by [Jitse De Smet](https://jitsedesmet.be/).

This code is released under the [MIT license](https://opensource.org/license/MIT).

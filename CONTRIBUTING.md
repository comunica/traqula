# Contributing to Traqula

Bug reports, fixes and documentation improvements are welcome.
For new features or larger changes, please open an issue first, so we can agree on the approach before you write the code.

## Reporting a bug

Open an [issue](https://github.com/comunica/traqula/issues) with the query (or AST or algebra) that shows the problem,
what you expected, what happened instead, and the package versions you used.
Report vulnerabilities privately, as described in the [security policy](SECURITY.md).

## Setup

You need Node.js 20.19 or later (for Node.js 22: 22.12 or later) and Yarn 1.
Run this in the root of the repository only:

```bash
yarn install
```

This installs all packages, builds them, and sets up a pre-commit hook.
The [architecture overview](docs/index.md#architecture-overview) explains which package contains what.

## Checks

| Command | What it checks |
|---------|----------------|
| `yarn build` | Type checks and builds all packages |
| `yarn lint` | Code style, use `yarn eslint . --fix` to fix what can be fixed automatically |
| `yarn test` | Unit tests, which must cover 100% of the code |
| `yarn spec:all` | W3C test suites, which are downloaded on the first run |
| `yarn depcheck` | Missing and unused dependencies |

The pre-commit hook runs all of them, which takes several minutes. CI runs them on each pull request.

* The unit tests run on the TypeScript sources, but the W3C test suites run on the build, so run `yarn build` before `yarn spec:all`.
* To run a single test file, disable coverage, as the run otherwise fails on the coverage threshold:
  `yarn vitest run --coverage=false engines/parser-sparql-1-1/test/statics.test.ts`
* If your change can affect performance, see [benchmarks](README.md#benchmarks) on how to compare it with another commit.

## Changing the code

* **Keep the contract of existing rules.** Projects patch and compose our rules, so their name, signature and behavior can only change in a major version.
  See [versioning](README.md#versioning).
* **Make a change in the lowest version it applies to.** The SPARQL 1.2 packages extend those of SPARQL 1.1, so they inherit its fixes.
* **Type your rules explicitly** and follow the naming conventions, as described in the [guidelines](docs/guidelines.md). Avoid `any`.
* **Refer to the specification.** When the SPARQL specification requires a behavior that is not obvious from the code, link to the section in a comment.

## Adding tests

A bug fix needs a test that fails without the fix.
Most tests are queries in [`packages/test-utils/statics`](packages/test-utils/statics), which the tests of multiple engines share.

**Algebra**: follow the [README of the algebra fixtures](packages/test-utils/statics/algebra/README.md).

**Parser and generator**: the fixtures are in `packages/test-utils/statics/ast`.
A query that must be rejected only needs a `.sparql` file in `sparql/sparql-1-1-invalid` or `sparql/sparql-1-2-invalid`.
For a query that must be accepted, with `<suite>` being `sparql-1-1` or `sparql-1-2`:

1. Write the query in `sparql/<suite>/<name>.sparql`, and `{}` in `ast-source-tracked/<suite>/<name>.json`.
2. Uncomment the `_sinkAst` call for the suite in `test/statics.test.ts` of the parser engine of that version, and run only your test,
   since the call rewrites the fixture of every test that runs. This writes the AST, although the test still fails:
   ```bash
   yarn vitest run --coverage=false engines/parser-sparql-1-<X>/test/statics.test.ts -t <name>
   ```
3. Do the same with the two `_sinkGenerated` calls for the suite in `test/statics.test.ts` of the generator engine.
   Run it twice, as the first run fails before it writes the second file.
4. Restore the comments, check that the generated files are what you expect, and run `yarn test`.

## Pull requests

* Create a branch from `main`, and open the pull request against `main`.
* Give it a title that describes the change in the imperative, such as "Accept a byte order mark at the start of a query".
  Commit titles end up in the changelog, which is generated on release, so do not edit `CHANGELOG.md` or version numbers yourself.
* Mention the issue it solves, such as "Fixes #133".
* Sign the [Contributor License Agreement](https://cla-assistant.io/comunica/traqula) when the CLA assistant asks for it on your first pull request.

# Security policy

## Supported versions

Security fixes are released for the latest version only.

## Reporting a vulnerability

Please do not open a public issue.
Use **Report a vulnerability** on the "Security and quality" tab of [this repository](https://github.com/comunica/traqula),
and include a query that shows the problem and the versions you used.

## Scope

Parsing untrusted queries should be safe: turning query text into an AST, including its validation,
should take time roughly proportional to the length of the query.
Please report queries for which it does not.

Later steps, such as translating to algebra with `toAlgebra`, can need time and memory that grow faster than the query,
because the SPARQL semantics demand it.
For example, a property path is unfolded separately for every object of an object list.
This is not a vulnerability in itself.

Applications that accept untrusted queries should limit the query size,
and translate and evaluate queries with a time and memory limit, for example in a worker thread.

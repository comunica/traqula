import { createHash } from 'node:crypto';
import { Parser } from 'n3';

// The SIB examples hold their DESCRIBE queries in `spex:describe`, which the v1 workload does not include
const sibQueryPredicates = new Set([ 'ask', 'construct', 'select', 'update' ]
  .map(name => `http://www.w3.org/ns/shacl#${name}`));

const ldbcParameterValues: Record<string, string> = {
  birthday: '1989-01-01',
  browserUsed: 'Firefox',
  content: 'hello world',
  countryName: 'Sweden',
  countryXName: 'Sweden',
  countryYName: 'Kazakhstan',
  creationDate: '2010-06-01T00:00:00.000+00:00',
  durationDays: '28',
  email: 'jose@example.org',
  firstName: 'Jose',
  forumTitle: 'Wall of Jose',
  gender: 'male',
  imageFile: '',
  joinDate: '2010-06-01T00:00:00.000+00:00',
  language: 'en',
  length: '42',
  locationIP: '1.2.3.4',
  maxDate: '2010-06-01T00:00:00.000+00:00',
  minDate: '2010-06-01T00:00:00.000+00:00',
  month: '5',
  personFirstName: 'Jose',
  personLastName: 'Garcia',
  startDate: '2010-06-01T00:00:00.000+00:00',
  studiesFromYear: '2005',
  tagClassName: 'MusicalArtist',
  tagName: 'Mozart',
  workFromYear: '2010',
  worksFromYear: '2010',
};
const ldbcIdValue = '00000004398046511333';
const rdfsPrefixDeclaration = 'PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>\n';
const utf8Decoder = new TextDecoder();

/**
 * Hash content with SHA-256.
 * @param content - The content to hash.
 * @returns The hexadecimal hash.
 */
export function sha256(content: string | Uint8Array): string {
  return createHash('sha256').update(content).digest('hex');
}

/**
 * Select the unique queries with the lowest SHA-256, a sample that does not depend on the order of its source.
 * @param queries - The queries to select from.
 * @param count - The number of queries to select.
 * @returns The selected queries, ordered by hash.
 */
function selectLowestHashQueries(queries: Iterable<string>, count: number): string[] {
  return [ ...new Set(queries) ]
    .map(query => ({ query, hash: sha256(query) }))
    .sort((left, right) => left.hash < right.hash ? -1 : 1)
    .slice(0, count)
    .map(({ query }) => query);
}

/**
 * Decode a URL-encoded form value, replacing invalid UTF-8 with U+FFFD.
 * @param value - The encoded value.
 * @returns The decoded value.
 */
function decodeFormValue(value: string): string {
  return value.replaceAll('+', ' ').replaceAll(
    /(?:%[\dA-Fa-f]{2})+/gu,
    encoded => utf8Decoder.decode(Buffer.from(encoded.replaceAll('%', ''), 'hex')),
  );
}

/**
 * Select the Wikidata workload: the unique queries of a query log with the lowest SHA-256, named after that hash.
 * @param log - The tab-separated query log, with a header row and URL-encoded queries in its first column.
 * @param count - The number of queries to select.
 * @returns The selected queries, keyed by file name.
 */
export function selectWikidataLogQueries(log: string, count: number): Map<string, string> {
  const queries = log.split(/\r\n?|\n/u).slice(1).filter(line => line.length > 0)
    .map(line => decodeFormValue(line.split('\t', 1)[0]));
  return new Map(selectLowestHashQueries(queries, count).map(query => [ `${sha256(query).slice(0, 12)}.sparql`, query ]));
}

/**
 * Select the SIB workload: per endpoint, the unique example queries with the lowest SHA-256, named after their file.
 * @param turtleByPath - The Turtle example files, keyed by their `<endpoint>/...` path, in the order to search them.
 * @param countPerEndpoint - The number of queries to select per endpoint.
 * @returns The selected queries, keyed by file name.
 */
export function selectSibExampleQueries(
  turtleByPath: Map<string, string>,
  countPerEndpoint: number,
): Map<string, string> {
  const pathByQueryPerEndpoint = new Map<string, Map<string, string>>();
  for (const [ path, turtle ] of turtleByPath) {
    const endpoint = path.split('/')[0];
    const pathByQuery = pathByQueryPerEndpoint.get(endpoint) ?? new Map<string, string>();
    pathByQueryPerEndpoint.set(endpoint, pathByQuery);
    for (const quad of new Parser().parse(turtle)) {
      if (sibQueryPredicates.has(quad.predicate.value) && !pathByQuery.has(quad.object.value)) {
        pathByQuery.set(quad.object.value, path);
      }
    }
  }
  const selected = new Map<string, string>();
  for (const pathByQuery of pathByQueryPerEndpoint.values()) {
    for (const query of selectLowestHashQueries(pathByQuery.keys(), countPerEndpoint)) {
      selected.set(`${pathByQuery.get(query)!.replace(/\.ttl$/u, '').replaceAll('/', '-')}.sparql`, query);
    }
  }
  return selected;
}

/**
 * Create the LDBC workload: fill the `%parameter%` placeholders of the query templates with fixed values,
 * and declare the `rdfs` prefix that some templates use without declaring it.
 * @param templateByFileName - The `.rq` query templates, keyed by file name.
 * @returns The queries, keyed by file name.
 */
export function instantiateLdbcQueries(templateByFileName: Map<string, string>): Map<string, string> {
  return new Map([ ...templateByFileName ].map(([ fileName, template ]) => {
    const query = template.replaceAll(/%(\w+)%/gu, (_, parameter: string) => {
      const value = ldbcParameterValues[parameter] ?? (parameter.endsWith('Id') ? ldbcIdValue : undefined);
      if (value === undefined) {
        throw new Error(`No value for LDBC parameter '${parameter}' in ${fileName}`);
      }
      return value;
    });
    const declaredQuery = query.includes('rdfs:') && !query.includes('PREFIX rdfs:') ?
      `${rdfsPrefixDeclaration}${query}` :
      query;
    return [ fileName.replace(/\.rq$/u, '.sparql'), declaredQuery ];
  }));
}

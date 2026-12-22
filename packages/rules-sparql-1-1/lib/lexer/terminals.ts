/* eslint-disable require-unicode-regexp */
import type { CustomPatternMatcherFunc } from '@traqula/chevrotain';
import { Lexer } from '@traqula/chevrotain';
import { LexerBuilder, createToken } from '@traqula/core';
import {
  anonPattern,
  blankNodeLabelPattern,
  commentPattern,
  decimalNegativePattern,
  decimalPattern,
  decimalPositivePattern,
  doubleNegativePattern,
  doublePattern,
  doublePositivePattern,
  integerNegativePattern,
  integerPattern,
  integerPositivePattern,
  iriRefPattern,
  langTagPattern,
  nilPattern,
  pNameLnPattern,
  pNameNsPattern,
  pnPrefixRunPattern,
  stringLiteral1Pattern,
  stringLiteral2Pattern,
  stringLiteralLong1Pattern,
  stringLiteralLong2Pattern,
  var1Pattern,
  var2Pattern,
  wsPattern,
} from './lexerPatterns.js';

/**
 * [[139]](https://www.w3.org/TR/sparql11-query/#rIRIREF)
 */
export const iriRef = createToken({ name: 'IriRef', pattern: iriRefPattern });

const prefixRunSticky = new RegExp(pnPrefixRunPattern.source, 'y');
/**
 * The offsets [start, end) at which PNAME_NS is known not to match in the last tokenize call that recorded a failure.
 * The call is identified by the groups object Chevrotain creates for it and returns with its tokens:
 * this lexer has no token groups, so the object stays empty and holding it keeps no tokens alive.
 */
const prefixFailure: { groups?: object; start: number; end: number } = { start: 0, end: 0 };

/**
 * Wraps a pattern that starts with PNAME_NS, so a lexer does not scan a run of name characters again
 * at each offset in it: that took quadratic time on a long run without colon, such as `aaaa…`,
 * as the lexer matches a short keyword like `a` after each failed attempt.
 *
 * When PNAME_NS fails at an offset where a PN_PREFIX can start, it fails at every later offset in that run:
 * the run holds no ':', so a prefix starting later can only be followed by the ':' right after the run,
 * and it then ends in the same character as the prefix from the first offset.
 * Only the PNAME_NS token records such a failure, as it is tried before PNAME_LN at each offset.
 */
function prefixedNameMatcher(pattern: RegExp, recordFailure: boolean): CustomPatternMatcherFunc {
  const sticky = new RegExp(pattern.source, 'y');
  return (text, offset, _tokens, groups) => {
    if (prefixFailure.start <= offset && offset < prefixFailure.end && prefixFailure.groups === groups) {
      return null;
    }
    sticky.lastIndex = offset;
    const match = sticky.exec(text);
    // Without the groups of a tokenize call, as when the pattern is called directly, no failure can be remembered
    if (match === null && recordFailure && groups !== undefined) {
      prefixRunSticky.lastIndex = offset;
      if (prefixRunSticky.test(text)) {
        prefixFailure.groups = groups;
        prefixFailure.start = offset;
        prefixFailure.end = prefixRunSticky.lastIndex;
      }
    }
    return match;
  };
}

/**
 * The code units a prefixed name can start with: ':' and those of PN_CHARS_BASE, including high surrogates.
 * Chevrotain needs them to optimize the lexer, as it cannot analyze a custom pattern.
 * Listed as ranges, as testing each code unit against {@link pnCharsBasePattern} is slow when loading.
 */
const prefixedNameStartChars = [
  [ 0x3A, 0x3A ],
  [ 0x41, 0x5A ],
  [ 0x61, 0x7A ],
  [ 0xC0, 0xD6 ],
  [ 0xD8, 0xF6 ],
  [ 0xF8, 0x2FF ],
  [ 0x370, 0x37D ],
  [ 0x37F, 0x1FFF ],
  [ 0x200C, 0x200D ],
  [ 0x2070, 0x218F ],
  [ 0x2C00, 0x2FEF ],
  [ 0x3001, 0xD7FF ],
  [ 0xD800, 0xDB7F ],
  [ 0xF900, 0xFDCF ],
  [ 0xFDF0, 0xFFFD ],
].flatMap(([ from, to ]) => Array.from({ length: to - from + 1 }, (_, index) => from + index));

/**
 * [[141]](https://www.w3.org/TR/sparql11-query/#rPNAME_LN)
 */
export const pNameLn = createToken({
  name: 'PNameLn',
  pattern: prefixedNameMatcher(pNameLnPattern, false),
  start_chars_hint: prefixedNameStartChars,
  line_breaks: false,
});
/**
 * [[140]](https://www.w3.org/TR/sparql11-query/#rPNAME_NS)
 */
export const pNameNs = createToken({
  name: 'PNameNs',
  pattern: prefixedNameMatcher(pNameNsPattern, true),
  start_chars_hint: prefixedNameStartChars,
  line_breaks: false,
  longer_alt: [ pNameLn ],
});
/**
 * [[142]](https://www.w3.org/TR/sparql11-query/#rBLANK_NODE_LABEL)
 */
export const blankNodeLabel = createToken({ name: 'BlankNodeLabel', pattern: blankNodeLabelPattern });
/**
 * [[143]](https://www.w3.org/TR/sparql11-query/#rVAR1)
 */
export const var1 = createToken({ name: 'Var1', pattern: var1Pattern });
/**
 * [[144]](https://www.w3.org/TR/sparql11-query/#rVAR1)
 */
export const var2 = createToken({ name: 'Var2', pattern: var2Pattern });
/**
 * [[145]](https://www.w3.org/TR/sparql11-query/#rLANGTAG)
 */
export const langTag = createToken({ name: 'LangTag', pattern: langTagPattern });
/**
 * [[146]](https://www.w3.org/TR/sparql11-query/#rINTEGER)
 */
export const integer = createToken({ name: 'Integer', pattern: integerPattern });
/**
 * [[148]](https://www.w3.org/TR/sparql11-query/#rDOUBLE)
 */
export const decimal = createToken({ name: 'Decimal', pattern: decimalPattern });
/**
 * [[148]](https://www.w3.org/TR/sparql11-query/#rDOUBLE)
 */
export const double = createToken({ name: 'Double', pattern: doublePattern });
/**
 * [[149]](https://www.w3.org/TR/sparql11-query/#rINTEGER_POSITIVE)
 */
export const integerPositive = createToken({ name: 'IntegerPositive', pattern: integerPositivePattern });
/**
 * [[150]](https://www.w3.org/TR/sparql11-query/#rDECIMAL_POSITIVE)
 */
export const decimalPositive = createToken({ name: 'DecimalPositive', pattern: decimalPositivePattern });
/**
 * [[151]](https://www.w3.org/TR/sparql11-query/#rDOUBLE_POSITIVE)
 */
export const doublePositive = createToken({ name: 'DoublePositive', pattern: doublePositivePattern });
/**
 * [[152]](https://www.w3.org/TR/sparql11-query/#rINTEGER_NEGATIVE)
 */
export const integerNegative = createToken({ name: 'IntegerNegative', pattern: integerNegativePattern });
/**
 * [[153]](https://www.w3.org/TR/sparql11-query/#rDECIMAL_NEGATIVE)
 */
export const decimalNegative = createToken({ name: 'DecimalNegative', pattern: decimalNegativePattern });
/**
 * [[154]](https://www.w3.org/TR/sparql11-query/#rDOUBLE_NEGATIVE)
 */
export const doubleNegative = createToken({ name: 'DoubleNegative', pattern: doubleNegativePattern });
/**
 * [[156]](https://www.w3.org/TR/sparql11-query/#rSTRING_LITERAL1)
 */
export const stringLiteral1 = createToken({ name: 'StringLiteral1', pattern: stringLiteral1Pattern });
/**
 * [[157]](https://www.w3.org/TR/sparql11-query/#rSTRING_LITERAL1)
 */
export const stringLiteral2 = createToken({ name: 'StringLiteral2', pattern: stringLiteral2Pattern });
/**
 * [[158]](https://www.w3.org/TR/sparql11-query/#rSTRING_LITERAL_LONG1)
 */
export const stringLiteralLong1 = createToken({ name: 'StringLiteralLong1', pattern: stringLiteralLong1Pattern });
/**
 * [[159]]https://www.w3.org/TR/sparql11-query/#rSTRING_LITERAL_LONG2)
 */
export const stringLiteralLong2 = createToken({ name: 'StringLiteralLong2', pattern: stringLiteralLong2Pattern });
/**
 * https://www.w3.org/TR/sparql11-query/#rWS
 * Matches a run of white space at once, saving the lexer an iteration per character.
 */
export const ws = createToken({ name: 'Ws', pattern: new RegExp(`(?:${wsPattern.source})+`), group: Lexer.SKIPPED });
export const comment = createToken({ name: 'Comment', pattern: commentPattern, group: Lexer.SKIPPED });
/**
 * Skips a [byte order mark](https://www.unicode.org/faq/utf_bom.html#BOM) at the start of the input.
 * Lexing it, instead of stripping it, keeps source locations aligned with the original string.
 */
export const byteOrderMark = createToken({
  name: 'ByteOrderMark',
  // A custom matcher, as Chevrotain rejects `^` and older browsers lack regex lookbehind
  pattern: (text, offset) => offset === 0 && text.startsWith('\uFEFF') ? [ '\uFEFF' ] : null,
  start_chars_hint: [ '\uFEFF' ],
  line_breaks: false,
  group: Lexer.SKIPPED,
});
/**
 * [[161]](https://www.w3.org/TR/sparql11-query/#rNIL)
 */
export const nil = createToken({ name: 'Nil', pattern: nilPattern });
/**
 * [[163]](https://www.w3.org/TR/sparql11-query/#rANON)
 */
export const anon = createToken({ name: 'Anon', pattern: anonPattern });

export const allTerminals = LexerBuilder.create().add(
  // Before pNameNs and pNameLn, as U+FEFF is a valid PN_CHARS_BASE character
  byteOrderMark,
  iriRef,
  pNameNs,
  pNameLn,
  blankNodeLabel,
  var1,
  var2,
  langTag,
  double,
  decimal,
  integer,
  doublePositive,
  decimalPositive,
  integerPositive,
  doubleNegative,
  decimalNegative,
  integerNegative,
  stringLiteralLong1,
  stringLiteralLong2,
  stringLiteral1,
  stringLiteral2,
  ws,
  comment,
  nil,
  anon,
);

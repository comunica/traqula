/* eslint-disable require-unicode-regexp */
const escapedCharacterPattern = /\\./;
const characterClassPattern = /\[(?:\\.|[^\\\]])*]/;
const capturingGroupOpeningPattern = /\((?!\?)/;
/**
 * Escaped characters and character classes are matched as a whole, so a parenthesis within them is left untouched.
 */
const escapeOrCharacterClassOrCapturingGroupOpeningPattern = new RegExp(
  `${escapedCharacterPattern.source}|${characterClassPattern.source}|${capturingGroupOpeningPattern.source}`,
  'g',
);

/**
 * Creates a regular expression that matches the same strings, but does not record captures, making it faster.
 * @param regex - The regular expression to convert, without backreferences or the `v` flag.
 * @return The regular expression with each capturing group turned into a non-capturing group.
 */
export function withoutCapturingGroups(regex: RegExp): RegExp {
  const source = regex.source.replaceAll(
    escapeOrCharacterClassOrCapturingGroupOpeningPattern,
    sourcePart => sourcePart === '(' ? '(?:' : sourcePart,
  );
  return new RegExp(source, regex.flags);
}

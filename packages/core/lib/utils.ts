import type { ITokenConfig, TokenType } from '@traqula/chevrotain';
import { createToken as chevcT } from '@traqula/chevrotain';

export type NamedToken<Name extends string = string> = TokenType & { name: Name };

/**
 * Create a token in a typesafe way necessary by the traqula core builders.
 */
export function createToken<Name extends string>(config: ITokenConfig & { name: Name }): NamedToken<Name> {
  return <TokenType & { name: Name }> chevcT(config);
}

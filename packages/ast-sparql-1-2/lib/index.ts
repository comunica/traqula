import {
  validation as validation11,
} from '@traqula/ast-sparql-1-1';
import * as validation12 from './validation/validators.js';

export * from './sparql12Types.js';
export * from './sparql12HelperTypes.js';
export * from './astFactory.js';
export * from './contexts.js';
// TODO: deprecate this export
export * from './validation/validators.js';

type OverriddenKeys = keyof typeof validation11 & keyof typeof validation12;
export const validation = <Omit<typeof validation11, OverriddenKeys> & typeof validation12> {
  ...validation11,
  ...validation12,
};
export * from './utils.js';

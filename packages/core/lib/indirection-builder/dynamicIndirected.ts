import type { IndirDef, IndirDefArg, IndirectionMap } from './helpers.js';

export class DynamicIndirect<Context, Names extends string, RuleDefs extends IndirectionMap<Names>> {
  /**
   * The implementation of each rule, created once so that calling a rule does not create it again.
   */
  protected readonly implementations: Record<string, (context: Context, ...args: any[]) => unknown> =
    Object.create(null);

  public constructor(rules: RuleDefs) {
    // This object gets a property per rule, so V8 holds its properties in a slow dictionary.
    //  Calling a rule happens all the time, so it reads the implementations and the context from this closure instead.
    const implementations = this.implementations;
    let currentContext: Context | undefined;
    const subrule: IndirDefArg['SUBRULE'] = (rule, ...args) => {
      const implementation = implementations[rule.name];
      if (!implementation) {
        throw new Error(`Rule ${rule.name} not found`);
      }
      return <any> implementation(<Context> currentContext, ...args);
    };
    const helpers: IndirDefArg = { SUBRULE: subrule };
    for (const rule of Object.values(<Record<string, IndirDef<Context>>>rules)) {
      implementations[rule.name] = rule.fun(helpers);
      this[<keyof (typeof this)>rule.name] = <any> ((context: Context, ...args: any): any => {
        currentContext = context;
        return subrule(rule, ...args);
      });
    }
  }
}

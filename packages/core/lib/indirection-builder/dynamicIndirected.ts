import type { IndirDef, IndirDefArg, IndirectionMap } from './helpers.js';

export class DynamicIndirect<Context, Names extends string, RuleDefs extends IndirectionMap<Names>> {
  protected __context: Context | undefined = undefined;
  /**
   * The implementation of each rule, created once so that calling a rule does not create it again.
   */
  protected readonly implementations: Record<string, (context: Context, ...args: any[]) => unknown> =
    Object.create(null);

  /**
   * Calls a rule with the context of the current call.
   */
  protected readonly subrule: IndirDefArg['SUBRULE'];

  public constructor(rules: RuleDefs) {
    // This object gets a property per rule, so V8 holds its properties in a slow dictionary.
    //  A subrule call, which happens all the time, thus reads the implementations from this closure.
    const implementations = this.implementations;
    this.subrule = (rule, ...args) => {
      const implementation = implementations[rule.name];
      if (!implementation) {
        throw new Error(`Rule ${rule.name} not found`);
      }
      return <any> implementation(<Context> this.__context, ...args);
    };
    const helpers: IndirDefArg = { SUBRULE: this.subrule };
    for (const rule of Object.values(<Record<string, IndirDef<Context>>>rules)) {
      implementations[rule.name] = rule.fun(helpers);
      this[<keyof (typeof this)>rule.name] = <any> ((context: Context, ...args: any): any => {
        this.setContext(context);
        return this.subrule(rule, ...args);
      });
    }
  }

  public setContext(context: Context): void {
    this.__context = context;
  }
}

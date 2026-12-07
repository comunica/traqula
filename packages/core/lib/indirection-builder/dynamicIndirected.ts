import type { IndirDef, IndirDefArg, IndirectionMap } from './helpers.js';

export class DynamicIndirect<Context, Names extends string, RuleDefs extends IndirectionMap<Names>> {
  protected __context: Context | undefined = undefined;
  /**
   * The implementation of each rule, created once so that calling a rule does not create it again.
   */
  protected readonly implementations: Record<string, (context: Context, ...args: any[]) => unknown> =
    Object.create(null);

  public constructor(rules: RuleDefs) {
    const helpers: IndirDefArg = { SUBRULE: this.subrule };
    for (const rule of Object.values(<Record<string, IndirDef<Context>>>rules)) {
      this.implementations[rule.name] = rule.fun(helpers);
      this[<keyof (typeof this)>rule.name] = <any> ((context: Context, ...args: any): any => {
        // Restore the context of the caller, so a call nested in a rule does not change the context of that rule
        const callerContext = this.__context;
        this.setContext(context);
        try {
          return this.subrule(rule, ...args);
        } finally {
          this.__context = callerContext;
        }
      });
    }
  }

  public setContext(context: Context): void {
    this.__context = context;
  }

  protected getSafeContext(): Context {
    return <Context> this.__context;
  }

  protected readonly subrule: IndirDefArg['SUBRULE'] = (rule, ...args) => {
    const implementation = this.implementations[rule.name];
    if (!implementation) {
      throw new Error(`Rule ${rule.name} not found`);
    }
    return <any> implementation(this.getSafeContext(), ...args);
  };
}
